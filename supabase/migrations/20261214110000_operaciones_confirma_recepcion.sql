-- Operaciones confirma sola la recepción · 2026-12-14
-- Decisión de Alejandro (14 dic): Operaciones recibe y el stock entra de inmediato, firmado por quien recibe.
-- Gerencia es monitor: queda informada por activity_log (acción, rol, diferencia factura vs OC), sin aprobar.
-- Cambios respecto de 20261210022403:
--  1. reconcile_receipt_v2 y reconcile_receipt_installment_v1 aceptan el perfil Admin (Operaciones) además de
--     Admin Total, Gerencia y Finanzas. Siguen como SECURITY INVOKER: RLS vigente ya permite a Admin escribir
--     receipts, inventory_movements, materials (precio) y purchase_orders. Se mantienen OC cerrada, saldo por línea,
--     totales, doble carga y bloqueos. Bodega no se agrega (sus políticas no actualizan OC ni precio).
--  2. receipt_identity_v2 deja que Admin marque el documento como cargado solo dentro de esas funciones.
--  3. La bitácora marca module='Recepción', actor_role, informar_gerencia y diferencia_factura.
--  5. Sin OC, Operaciones no carga stock: un documento sin OC solo lo cotejan Admin Total, Gerencia o Finanzas,
--     igual que en producción hoy. Sin esto, register_receipt_v2 (que ya acepta Admin sin OC) + cotejo abriría esa vía.
--  4. Corrige Toma Física: «column reference "t.assigned_to" is ambiguous» al listar tareas (alias t vs variable t).
-- NO APLICADA. Requiere aprobación de Alejandro antes de ejecutarse en vxqxbjkttymgvyskzheu.
begin;
set local lock_timeout='5s';

create or replace function public.reconcile_receipt_installment_v1(p_receipt_id uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 v_user uuid:=auth.uid(); v_role text; r public.receipts%rowtype; l record; po public.purchase_orders%rowtype;
 v_diff boolean:=false; v_status text; v_order_status text; v_outstanding numeric:=0;
 v_stock numeric; v_old numeric; v_weighted numeric; v_count integer; v_order_id uuid; v_keep_open boolean:=false;
begin
 select role into v_role from public.user_profiles where id=v_user and active;
 if v_user is null or v_role is null or v_role not in ('Admin Total','Admin','Gerencia','Finanzas') then raise exception 'No autorizado para cotejar en una confirmación'; end if;
 select purchase_order_id into v_order_id from public.receipts where id=p_receipt_id;
 if not found then raise exception 'Documento no encontrado'; end if;
 if v_order_id is not null then perform pg_advisory_xact_lock(hashtextextended(v_order_id::text,0)); end if;
 select * into r from public.receipts where id=p_receipt_id for update;
 if not found then raise exception 'Documento no encontrado'; end if;
 if r.purchase_order_id is null and v_role not in ('Admin Total','Gerencia','Finanzas') then raise exception 'Recepción sin OC: Operaciones no carga stock sin OC'; end if;
 if v_role<>'Admin Total' and not coalesce(r.receipt_installment,false) then raise exception 'Usa el cotejo ordinario para este documento'; end if;
 if r.inventory_posted then
  select status into v_order_status from public.purchase_orders where id=r.purchase_order_id;
  return jsonb_build_object('ok',true,'status',r.reconciliation_status,'purchaseOrderId',r.purchase_order_id,'orderStatus',v_order_status,'alreadyPosted',true);
 end if;
 select count(*) into v_count from public.receipt_lines where receipt_id=r.id;
 if v_count=0 then raise exception 'Documento sin productos recibidos'; end if;
 if r.document_net<0 or r.vat_amount<0 or r.document_total<0 or r.document_net::text in ('NaN','Infinity','-Infinity') or
  r.vat_amount::text in ('NaN','Infinity','-Infinity') or r.document_total::text in ('NaN','Infinity','-Infinity') then raise exception 'Importes inválidos'; end if;
 if exists(select 1 from public.receipt_lines rl join public.inventory_movements im on im.receipt_line_id=rl.id where rl.receipt_id=r.id) then raise exception 'Movimientos previos: requiere regularización'; end if;
 if r.purchase_order_id is not null then
  select * into po from public.purchase_orders where id=r.purchase_order_id for update;
  if not found or po.status in ('Anulada','Cancelada','Cerrada','Cerrada incompleta','Finalizada','Recepcionada') then raise exception 'OC cerrada o inexistente'; end if;
  if exists(select 1 from public.receipts other where other.purchase_order_id=po.id and other.id<>r.id
     and (not other.inventory_posted or not other.receipt_installment or not r.receipt_installment)) then
   raise exception 'OC con documento previo incompatible: requiere revisión';
  end if;
  v_keep_open:=r.receipt_installment and coalesce(r.registration_payload->'document'->'keep_purchase_order_open'='true'::jsonb,false);
  if exists(select 1 from public.receipt_lines rl left join public.purchase_order_lines pol on pol.id=rl.purchase_order_line_id
    where rl.receipt_id=r.id and rl.purchase_order_line_id is not null and (pol.id is null or pol.purchase_order_id<>po.id or pol.material_id is distinct from rl.material_id)) then raise exception 'Material o cantidad ajena a OC'; end if;
  if exists(select 1 from public.receipt_lines where receipt_id=r.id and purchase_order_line_id is null) then v_diff:=true; end if;
  if exists (
   select 1 from public.receipt_lines here
    join public.purchase_order_lines pol on pol.id=here.purchase_order_line_id
    where here.receipt_id=r.id and here.received_qty+coalesce((
      select sum(prev.received_qty) from public.receipt_lines prev
       join public.receipts booked on booked.id=prev.receipt_id
       where prev.purchase_order_line_id=pol.id and booked.purchase_order_id=po.id
         and booked.id<>r.id and booked.inventory_posted
    ),0)>pol.ordered_qty
  ) then raise exception 'La cantidad recibida excede el saldo de la línea de la OC'; end if;

  with previous as (
   select x.purchase_order_line_id,sum(x.received_qty) as qty
   from public.receipt_lines x join public.receipts rr on rr.id=x.receipt_id
   where rr.purchase_order_id=po.id and rr.id<>r.id and rr.inventory_posted
   group by x.purchase_order_line_id
  ), comparison as (
   select pol.ordered_qty,pol.unit_net_price,coalesce(pr.qty,0) as before_qty,
    coalesce(rl.received_qty,0) as now_qty,rl.actual_unit_net as now_price
   from public.purchase_order_lines pol
   left join previous pr on pr.purchase_order_line_id=pol.id
   left join public.receipt_lines rl on rl.purchase_order_line_id=pol.id and rl.receipt_id=r.id
   where pol.purchase_order_id=po.id
  )
  select coalesce(sum(greatest(ordered_qty-before_qty-now_qty,0)),0),
   v_diff or coalesce(bool_or(before_qty+now_qty<>ordered_qty or (now_qty>0 and now_price<>unit_net_price)),false)
    or abs(coalesce(sum(greatest(ordered_qty-before_qty,0)*unit_net_price),0)-r.document_net)>1
   into v_outstanding,v_diff from comparison;
 elsif length(btrim(coalesce(r.no_oc_reason,'')))<8 then raise exception 'Justificación sin OC obligatoria'; end if;
 if exists(select 1 from public.receipt_lines where receipt_id=r.id and
  (received_qty<=0 or actual_unit_net<0 or received_qty::text in ('NaN','Infinity','-Infinity') or actual_unit_net::text in ('NaN','Infinity','-Infinity') or abs(line_net-received_qty*actual_unit_net)>1)) then raise exception 'Líneas inválidas'; end if;
 if abs(r.document_net+r.vat_amount-r.document_total)>1 then raise exception 'Totales no coinciden'; end if;
 if abs((select sum(received_qty*actual_unit_net) from public.receipt_lines where receipt_id=r.id)-r.document_net)>1 then
  raise exception 'Neto de líneas no coincide con factura';
 end if;
 -- Stable lock order serializes price updates between receipts of the same materials.
 perform m.id from public.materials m where m.id in (select material_id from public.receipt_lines where receipt_id=r.id) order by m.id for update;
 v_status:=case when r.purchase_order_id is null then 'Confirmada sin OC' when v_diff then 'Con diferencia' else 'Conforme' end;
 perform set_config('alemsi.receipt_confirm','on',true);
 update public.receipts set inventory_posted=true,reconciliation_status=v_status,status=v_status,reconciled_by=v_user,reconciled_at=now() where id=r.id;
 if not found then raise exception 'No se pudo confirmar el documento'; end if;
 for l in select * from public.receipt_lines where receipt_id=r.id order by material_id,id loop
  select current_net_price into v_old from public.materials where id=l.material_id;
  if not found then raise exception 'Material no encontrado'; end if;
  select greatest(coalesce(sum(signed_quantity),0),0) into v_stock from public.inventory_movements where material_id=l.material_id;
  v_weighted:=(v_stock*v_old+l.received_qty*l.actual_unit_net)/(v_stock+l.received_qty);
  insert into public.inventory_movements(material_id,receipt_line_id,movement_type,quantity,signed_quantity,created_by,observation)
   values(l.material_id,l.id,'receipt',l.received_qty,l.received_qty,v_user,'Documento '||coalesce(r.document_folio,'sin folio'));
  update public.materials set current_net_price=round(v_weighted,4),price_review_required=false,
   price_source_note='Promedio ponderado actualizado con documento '||coalesce(r.document_folio,'validado'),updated_at=now() where id=l.material_id;
  if not found then raise exception 'No se pudo actualizar el precio del material'; end if;
 end loop;
 if r.purchase_order_id is not null then
  v_order_status:=case when v_outstanding>0 and v_keep_open then po.status when v_outstanding>0 then 'Cerrada incompleta' else 'Cerrada' end;
  update public.purchase_orders set status=v_order_status where id=po.id;
  if not found then raise exception 'No se pudo cerrar la OC'; end if;
 end if;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data)
 select v_user,coalesce(full_name,email),'Recepción',case when v_role='Admin' then 'Recepción confirmada por Operaciones y stock cargado' else 'Cotejar documento y cargar inventario' end,'receipts',r.id,
  jsonb_build_object('status',v_status,'inventory_posted',true,'outstanding',v_outstanding,'actor_role',v_role,
   'informar_gerencia',true,'diferencia_factura',v_diff,'purchase_order_id',r.purchase_order_id,'document_folio',r.document_folio)
  from public.user_profiles where id=v_user;
 return jsonb_build_object('ok',true,'status',v_status,'purchaseOrderId',r.purchase_order_id,'orderStatus',v_order_status,'outstanding',v_outstanding,'keptOpen',v_keep_open and v_outstanding>0,'alreadyPosted',false);
end $$;

CREATE OR REPLACE FUNCTION public.reconcile_receipt_v2(p_receipt_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_user uuid:=auth.uid(); v_role text; r public.receipts%rowtype; l record; po public.purchase_orders%rowtype;
 v_diff boolean:=false; v_status text; v_order_status text; v_outstanding numeric:=0;
 v_stock numeric; v_old numeric; v_weighted numeric; v_count integer;
begin
 select role into v_role from public.user_profiles where id=v_user and active;
 if v_user is null or v_role is null or v_role not in ('Admin Total','Admin','Gerencia','Finanzas') then raise exception 'No autorizado para cotejar'; end if;
 if exists(select 1 from public.receipts where id=p_receipt_id and receipt_installment) then return public.reconcile_receipt_installment_v1(p_receipt_id); end if;
 select * into r from public.receipts where id=p_receipt_id for update;
 if not found then raise exception 'Documento no encontrado'; end if;
 if r.purchase_order_id is null and v_role not in ('Admin Total','Gerencia','Finanzas') then raise exception 'Recepción sin OC: Operaciones no carga stock sin OC'; end if;
 if r.inventory_posted then
  select status into v_order_status from public.purchase_orders where id=r.purchase_order_id;
  return jsonb_build_object('ok',true,'status',r.reconciliation_status,'purchaseOrderId',r.purchase_order_id,'orderStatus',v_order_status,'alreadyPosted',true);
 end if;
 select count(*) into v_count from public.receipt_lines where receipt_id=r.id;
 if v_count=0 then raise exception 'Documento sin productos recibidos'; end if;
 if r.document_net<0 or r.vat_amount<0 or r.document_total<0 or r.document_net::text in ('NaN','Infinity','-Infinity') or
  r.vat_amount::text in ('NaN','Infinity','-Infinity') or r.document_total::text in ('NaN','Infinity','-Infinity') then raise exception 'Importes inválidos'; end if;
 if exists(select 1 from public.receipt_lines rl join public.inventory_movements im on im.receipt_line_id=rl.id where rl.receipt_id=r.id) then raise exception 'Movimientos previos: requiere regularización'; end if;
 if r.purchase_order_id is not null then
  perform pg_advisory_xact_lock(hashtextextended(r.purchase_order_id::text,0));
  select * into po from public.purchase_orders where id=r.purchase_order_id for update;
  if not found or po.status in ('Anulada','Cancelada','Cerrada','Cerrada incompleta','Finalizada','Recepcionada') then raise exception 'OC cerrada o inexistente'; end if;
  if exists(select 1 from public.receipts other where other.purchase_order_id=po.id and other.id<>r.id) then raise exception 'OC con múltiples documentos: requiere revisión'; end if;
  if exists(select 1 from public.receipt_lines rl left join public.purchase_order_lines pol on pol.id=rl.purchase_order_line_id
    where rl.receipt_id=r.id and rl.purchase_order_line_id is not null and (pol.id is null or pol.purchase_order_id<>po.id or pol.material_id is distinct from rl.material_id)) then raise exception 'Material o cantidad ajena a OC'; end if;
  if exists(select 1 from public.receipt_lines where receipt_id=r.id and purchase_order_line_id is null) then v_diff:=true; end if;
  select v_diff or exists(select 1 from public.purchase_order_lines pol left join public.receipt_lines rl on rl.purchase_order_line_id=pol.id and rl.receipt_id=r.id
   where pol.purchase_order_id=po.id and (rl.id is null or rl.received_qty<>pol.ordered_qty or rl.actual_unit_net<>pol.unit_net_price)) or po.total_net<>r.document_net into v_diff;
  select coalesce(sum(greatest(pol.ordered_qty-coalesce(rl.received_qty,0),0)),0) into v_outstanding
   from public.purchase_order_lines pol left join public.receipt_lines rl on rl.purchase_order_line_id=pol.id and rl.receipt_id=r.id where pol.purchase_order_id=po.id;
 elsif length(btrim(coalesce(r.no_oc_reason,'')))<8 then raise exception 'Justificación sin OC obligatoria'; end if;
 if exists(select 1 from public.receipt_lines where receipt_id=r.id and
  (received_qty<=0 or actual_unit_net<0 or received_qty::text in ('NaN','Infinity','-Infinity') or actual_unit_net::text in ('NaN','Infinity','-Infinity') or abs(line_net-received_qty*actual_unit_net)>1)) then raise exception 'Líneas inválidas'; end if;
 if abs(r.document_net+r.vat_amount-r.document_total)>1 then raise exception 'Totales no coinciden'; end if;
 if abs((select sum(received_qty*actual_unit_net) from public.receipt_lines where receipt_id=r.id)-r.document_net)>1 then
  raise exception 'Neto de líneas no coincide con factura';
 end if;
 -- Stable lock order serializes price updates between receipts of the same materials.
 perform m.id from public.materials m where m.id in (select material_id from public.receipt_lines where receipt_id=r.id) order by m.id for update;
 v_status:=case when r.purchase_order_id is null then 'Confirmada sin OC' when v_diff then 'Con diferencia' else 'Conforme' end;
 perform set_config('alemsi.receipt_confirm','on',true);
 update public.receipts set inventory_posted=true,reconciliation_status=v_status,status=v_status,reconciled_by=v_user,reconciled_at=now() where id=r.id;
 if not found then raise exception 'No se pudo confirmar el documento'; end if;
 for l in select * from public.receipt_lines where receipt_id=r.id order by material_id,id loop
  select current_net_price into v_old from public.materials where id=l.material_id;
  if not found then raise exception 'Material no encontrado'; end if;
  select greatest(coalesce(sum(signed_quantity),0),0) into v_stock from public.inventory_movements where material_id=l.material_id;
  v_weighted:=(v_stock*v_old+l.received_qty*l.actual_unit_net)/(v_stock+l.received_qty);
  insert into public.inventory_movements(material_id,receipt_line_id,movement_type,quantity,signed_quantity,created_by,observation)
   values(l.material_id,l.id,'receipt',l.received_qty,l.received_qty,v_user,'Documento '||coalesce(r.document_folio,'sin folio'));
  update public.materials set current_net_price=round(v_weighted,4),price_review_required=false,
   price_source_note='Promedio ponderado actualizado con documento '||coalesce(r.document_folio,'validado'),updated_at=now() where id=l.material_id;
  if not found then raise exception 'No se pudo actualizar el precio del material'; end if;
 end loop;
 if r.purchase_order_id is not null then
  v_order_status:=case when v_outstanding>0 then 'Cerrada incompleta' else 'Cerrada' end;
  update public.purchase_orders set status=v_order_status where id=po.id;
  if not found then raise exception 'No se pudo cerrar la OC'; end if;
 end if;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data)
 select v_user,coalesce(full_name,email),'Recepción',case when v_role='Admin' then 'Recepción confirmada por Operaciones y stock cargado' else 'Cotejar documento y cargar inventario' end,'receipts',r.id,
  jsonb_build_object('status',v_status,'inventory_posted',true,'outstanding',v_outstanding,'actor_role',v_role,
   'informar_gerencia',true,'diferencia_factura',v_diff,'purchase_order_id',r.purchase_order_id,'document_folio',r.document_folio)
  from public.user_profiles where id=v_user;
 return jsonb_build_object('ok',true,'status',v_status,'purchaseOrderId',r.purchase_order_id,'orderStatus',v_order_status,'outstanding',v_outstanding,'alreadyPosted',false);
end $function$;

revoke all on function public.reconcile_receipt_v2(uuid) from public,anon;
grant execute on function public.reconcile_receipt_v2(uuid) to authenticated;
revoke all on function public.reconcile_receipt_installment_v1(uuid) from public,anon;
grant execute on function public.reconcile_receipt_installment_v1(uuid) to authenticated;

-- Disparador de identidad: Admin solo marca inventario cargado dentro de la confirmación (bandera local de la transacción),
-- nunca con un UPDATE directo a receipts.
create or replace function public.receipt_identity_v2() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='DELETE' then
  if old.inventory_posted then raise exception 'No se puede eliminar un documento confirmado'; end if;
  return old;
 end if;
 if tg_op='INSERT' or new.supplier_id is distinct from old.supplier_id then
  select upper(regexp_replace(s.rut,'[^0-9kK]','','g')) into new.issuer_rut
  from public.suppliers s where s.id=new.supplier_id;
  if new.issuer_rut is null or new.issuer_rut !~ '^[0-9]{7,8}[0-9K]$' then
   raise exception 'Proveedor sin RUT válido';
  end if;
 elsif new.issuer_rut is distinct from old.issuer_rut then
  raise exception 'No se puede alterar el RUT histórico del documento';
 end if;
 if tg_op='UPDATE' and old.inventory_posted then
  if new is distinct from old then raise exception 'Documento ya incorporado al inventario; requiere regularización'; end if;
 end if;
 if tg_op='UPDATE' and (new.supplier_id,new.document_type,new.document_folio,new.document_date,new.document_net,new.vat_amount,new.document_total,new.purchase_order_id,new.no_oc_reason)
  is distinct from (old.supplier_id,old.document_type,old.document_folio,old.document_date,old.document_net,old.vat_amount,old.document_total,old.purchase_order_id,old.no_oc_reason) then
  new.registration_payload:=null; -- edited draft must never be accepted as an identical retry
 end if;
 if new.inventory_posted and (tg_op='INSERT' or not old.inventory_posted) and
  coalesce(public.current_app_role(),'') not in ('Admin Total','Gerencia','Finanzas')
  and not (public.current_app_role()='Admin' and coalesce(current_setting('alemsi.receipt_confirm',true),'')='on')
  then raise exception 'Solo Operaciones (desde la confirmación de recepción), Finanzas o Gerencia confirma inventario'; end if;
 return new;
end $$;

-- Toma Física: alias de la consulta de listado renombrado a ict.
create or replace function public.inventory_count_task_v1(p_action text,p_payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 u uuid:=auth.uid(); profile record; manager boolean; t public.inventory_count_tasks%rowtype;
 task_id uuid; target uuid; item jsonb; snap jsonb; rows_data jsonb; inputs jsonb;
 material uuid; counted numeric; delta numeric; code text; reason_text text; movement uuid; adjusted integer:=0;
 expired numeric; damaged numeric; other_loss numeric; missing numeric; surplus numeric; losses jsonb; detail jsonb; cause record; physical_net numeric;
begin
 select id,role,active,full_name,email into profile from public.user_profiles where id=u;
 if u is null or not found or profile.active is distinct from true then raise exception 'Sesión no autorizada' using errcode='42501';end if;
 manager:=profile.role in ('Gerencia','Admin Total');
 if p_action='list' then
 return jsonb_build_object('ok',true,'tasks',coalesce((select jsonb_agg(to_jsonb(x)-'code_hash'-'code_by'-'code_until'-'attempts' order by x.created_at desc) from (select ict.*,p.full_name as assignee_name from public.inventory_count_tasks ict left join public.user_profiles p on p.id=ict.assigned_to where manager or ict.assigned_to=u order by ict.created_at desc limit 100)x),'[]'::jsonb),'assignees',case when manager then coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',coalesce(full_name,email),'role',role)) from public.user_profiles where active and role in ('Admin','Operaciones','Bodega','Supervisora')),'[]'::jsonb) else '[]'::jsonb end);
 end if;
 if p_action='create' then
 if not manager then raise exception 'Solo Gerencia asigna conteos' using errcode='42501';end if;
 target:=(p_payload->>'assignee')::uuid;
 if target=u or not exists(select 1 from public.user_profiles where id=target and active and role in ('Admin','Operaciones','Bodega','Supervisora')) then raise exception 'Encargado no válido';end if;
 lock table public.inventory_count_tasks in share row exclusive mode;
 if exists(select 1 from public.inventory_count_tasks where status in ('assigned','review')) then raise exception 'Existe una toma pendiente de cierre';end if;
 lock table public.inventory_movements in share row exclusive mode;
 select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'family',m.family,'presentation',m.presentation,'unit',m.unit,'code',m.supplier_code,'net',m.current_net_price,'snapshot',public.inventory_count_snapshot_v1(m.id)) order by m.family,m.name,m.id) into rows_data from public.materials m where m.active;
 if rows_data is null then raise exception 'No hay materiales activos';end if;
 insert into public.inventory_count_tasks(assigned_to,created_by,rows) values(target,u,rows_data) returning id into task_id;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data) values(u,coalesce(profile.full_name,profile.email),'Inventario','Toma asignada','inventory_count_tasks',task_id,jsonb_build_object('assigned_to',target,'materials',jsonb_array_length(rows_data)));
 return jsonb_build_object('ok',true,'id',task_id);
 end if;
 task_id:=(p_payload->>'id')::uuid;
 select * into t from public.inventory_count_tasks where id=task_id for update;
 if not found or (not manager and t.assigned_to<>u) then raise exception 'Tarea no autorizada' using errcode='42501';end if;
 if p_action in ('draft','submit') then
 if t.assigned_to<>u or t.status<>'assigned' then raise exception 'Tarea no disponible para conteo' using errcode='42501';end if;
 inputs:=p_payload->'counts';losses:=coalesce(p_payload->'losses','{}'::jsonb);reason_text:=btrim(coalesce(p_payload->>'reason',''));
 if jsonb_typeof(inputs) is distinct from 'object' or jsonb_typeof(losses) is distinct from 'object' or length(reason_text)>500 then raise exception 'Conteo o motivo inválido';end if;
 if exists(select 1 from (select jsonb_object_keys(inputs) k union select jsonb_object_keys(losses) k) keys where not exists(select 1 from jsonb_array_elements(t.rows) x where x->>'id'=keys.k)) then raise exception 'Material ajeno a la toma';end if;
 rows_data:='[]'::jsonb;
 for item in select value from jsonb_array_elements(t.rows) loop
 if inputs ? (item->>'id') then
 if jsonb_typeof(inputs->(item->>'id')) is distinct from 'number' then raise exception 'Cantidad inválida';end if;
 counted:=(inputs->>(item->>'id'))::numeric;
 if counted<0 or counted<>trunc(counted) or counted>1000000000 then raise exception 'Usa unidades comerciales completas';end if;
 item:=item||jsonb_build_object('counted',counted);
 end if;
 if losses ? (item->>'id') then item:=item||jsonb_build_object('losses',losses->(item->>'id'));end if;
 detail:=coalesce(item->'losses','{}'::jsonb);
 if jsonb_typeof(detail) is distinct from 'object' then raise exception 'Detalle de merma inválido';end if;
 for cause in select key,value from jsonb_each(detail) where key in ('expired','damaged','other') loop
  if jsonb_typeof(cause.value)<>'number' or (cause.value#>>'{}')::numeric<0 or (cause.value#>>'{}')::numeric<>trunc((cause.value#>>'{}')::numeric) or (cause.value#>>'{}')::numeric>1000000000 then raise exception 'Merma inválida';end if;
 end loop;
 expired:=coalesce((detail->>'expired')::numeric,0);damaged:=coalesce((detail->>'damaged')::numeric,0);other_loss:=coalesce((detail->>'other')::numeric,0);
 if length(coalesce(detail->>'note',''))>500 then raise exception 'Observación demasiado extensa';end if;
 if item?'counted' and expired+damaged+other_loss>(item->>'counted')::numeric then raise exception 'La merma física supera lo encontrado';end if;
 if p_action='submit' then
  if not(item?'counted') or jsonb_typeof(item->'counted')<>'number' then raise exception 'Completa todos los materiales';end if;
  counted:=(item->>'counted')::numeric;
  if (counted<>(item->'snapshot'->>'stock')::numeric or expired+damaged+other_loss>0) and length(btrim(coalesce(detail->>'note','')))<5 then raise exception 'Justifica las diferencias de cada material';end if;
 end if;
 rows_data:=rows_data||jsonb_build_array(item);
 end loop;
 if p_action='submit' and length(reason_text)<5 then raise exception 'Indica una observación de al menos 5 caracteres';end if;
 update public.inventory_count_tasks set rows=rows_data,reason=reason_text,submitted_at=case when p_action='submit' then now() else null end,status=case when p_action='submit' then 'review' else 'assigned' end where id=t.id;
 if p_action='submit' then insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,observation) values(u,coalesce(profile.full_name,profile.email),'Inventario','Conteo enviado','inventory_count_tasks',t.id,reason_text);end if;
 return jsonb_build_object('ok',true);
 end if;
 if not manager or t.assigned_to=u then raise exception 'Aprobación exclusiva de Gerencia' using errcode='42501';end if;
 if p_action='reject' and t.status in ('assigned','review') then
 reason_text:=btrim(coalesce(p_payload->>'reason',''));if length(reason_text) not between 5 and 500 then raise exception 'Indica el motivo del rechazo';end if;
 update public.inventory_count_tasks set status='rejected',code_hash=null,code_until=null,approved_by=u,approved_at=now(),rejection_reason=reason_text where id=t.id;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,observation) values(u,coalesce(profile.full_name,profile.email),'Inventario','Toma rechazada','inventory_count_tasks',t.id,reason_text);
 return jsonb_build_object('ok',true);
 end if;
 if t.status<>'review' then raise exception 'La toma no está pendiente de aprobación';end if;
 if p_action='issue' then
 code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
 update public.inventory_count_tasks set code_hash=encode(sha256(convert_to(t.id::text||code,'UTF8')),'hex'),code_by=u,code_until=now()+interval '5 minutes',attempts=0 where id=t.id;
 return jsonb_build_object('ok',true,'code',code);
 end if;
 if p_action<>'approve' then raise exception 'Acción inválida';end if;
 if t.code_by is distinct from u or t.code_hash is null or t.code_until is null or t.code_until<=now() or t.attempts>=5 then return jsonb_build_object('ok',false,'error','Genera una nueva clave de aprobación');end if;
 if t.code_hash<>encode(sha256(convert_to(t.id::text||upper(btrim(coalesce(p_payload->>'code',''))),'UTF8')),'hex') then
 update public.inventory_count_tasks set attempts=attempts+1 where id=t.id;
 return jsonb_build_object('ok',false,'error','Clave incorrecta');
 end if;
 lock table public.inventory_movements in share row exclusive mode;
 for item in select value from jsonb_array_elements(t.rows) loop
 material:=(item->>'id')::uuid;snap:=public.inventory_count_snapshot_v1(material);
 if snap is distinct from item->'snapshot' then raise exception 'El Kardex cambió durante el conteo. Rechaza y genera una nueva toma.' using errcode='40001';end if;
 if not exists(select 1 from public.materials where id=material and active) then raise exception 'Material inactivo durante el conteo';end if;
 if (snap->>'stock')::numeric<0 or (snap->>'stock')::numeric<>trunc((snap->>'stock')::numeric) then raise exception 'Saldo negativo o fraccionario previo: conciliar antes de aprobar';end if;
 if exists(select 1 from public.inventory_movements m join public.dispatch_lines l on l.id=m.dispatch_line_id join public.dispatches d on d.id=l.dispatch_id where m.material_id=material and m.movement_type='adjustment' and m.signed_quantity>0 and d.status='Entrega parcial' and l.pending_qty>0) then raise exception 'Existen retornos pendientes de regularización';end if;
 end loop;
 for item in select value from jsonb_array_elements(t.rows) loop
 material:=(item->>'id')::uuid;counted:=(item->>'counted')::numeric;detail:=coalesce(item->'losses','{}'::jsonb);
 expired:=coalesce((detail->>'expired')::numeric,0);damaged:=coalesce((detail->>'damaged')::numeric,0);other_loss:=coalesce((detail->>'other')::numeric,0);
 missing:=greatest((item->'snapshot'->>'stock')::numeric-counted,0);surplus:=greatest(counted-(item->'snapshot'->>'stock')::numeric,0);
 -- Distinct signed movements preserve losses even when an offsetting surplus makes the net change zero.
 for cause in select * from (values ('Sobrante encontrado',surplus),('Faltante no encontrado',-missing),('Merma por vencimiento',-expired),('Merma por daño',-damaged),('Otra merma',-other_loss)) v(label,amount) where amount<>0 loop
 delta:=cause.amount;
 insert into public.inventory_movements(material_id,movement_type,quantity,signed_quantity,created_by,observation) values(material,'adjustment',abs(delta),delta,u,cause.label||' · Toma física aprobada '||t.id::text||' · '||coalesce(detail->>'note',t.reason)) returning id into movement;
 adjusted:=adjusted+1;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data,observation) values(u,coalesce(profile.full_name,profile.email),'Inventario',cause.label,'inventory_movements',movement,jsonb_build_object('task_id',t.id,'material_id',material,'counted_by',t.assigned_to,'before',item->'snapshot'->'stock','physical_found',counted,'usable',counted-expired-damaged-other_loss,'difference',delta,'unit_net',item->'net','net_value',abs(delta)*(item->>'net')::numeric),coalesce(detail->>'note',t.reason));
 end loop;
 end loop;
 update public.inventory_count_tasks set status='approved',approved_by=u,approved_at=now(),code_hash=null,code_until=null where id=t.id;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data) values(u,coalesce(profile.full_name,profile.email),'Inventario','Toma aprobada','inventory_count_tasks',t.id,jsonb_build_object('adjusted',adjusted,'counted_by',t.assigned_to));
 return jsonb_build_object('ok',true,'adjusted',adjusted);
end $$;
revoke all on function public.inventory_count_task_v1(text,jsonb) from public,anon;
grant execute on function public.inventory_count_task_v1(text,jsonb) to authenticated;

commit;
