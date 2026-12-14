-- Operaciones no carga stock de documentos sin OC · 2026-12-14
-- Delta sobre 20261214110000_operaciones_confirma_recepcion (aplicada en vxqxbjkttymgvyskzheu como
-- 20261214190240, versión d4ba175). Revisión de Codex: register_receipt_v2 ya acepta el perfil Admin sin OC,
-- y la migración anterior dejó a Admin cotejar; juntas permitían a Operaciones cargar stock sin OC.
-- Esta migración vuelve a definir reconcile_receipt_installment_v1 y reconcile_receipt_v2 idénticas a las
-- aplicadas, más una sola línea en cada una: sin OC solo cotejan Admin Total, Gerencia o Finanzas (como antes).
-- Segura de reaplicar: solo CREATE OR REPLACE y permisos. No toca datos.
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

commit;
