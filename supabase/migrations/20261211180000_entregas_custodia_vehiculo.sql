-- Custodia del vehículo (docs/entregas-custodia-vehiculo-aceptacion.md).
-- Integra la lógica de sobrante de 20261209165500: el vehículo es una custodia
-- del mismo inventario. La salida de bodega sigue siendo una sola (inicio de ruta).
-- Un pendiente de guía ya no se infiere como existencia en el vehículo: solo
-- cuenta lo declarado y constatado por línea al registrar la entrega.
-- Requiere 20261130043000_delivery_integrity_v2 y 20261209165500_dispatch_vehicle_carryover.

alter table public.dispatch_lines
 add column if not exists custody_qty numeric not null default 0,
 add column if not exists missing_qty numeric not null default 0,
 add column if not exists not_required_qty numeric not null default 0,
 add column if not exists custody_returned_qty numeric not null default 0,
 add column if not exists custody_declared_at timestamptz;

do $$ begin
 alter table public.dispatch_lines add constraint dispatch_lines_custody_nonnegative
  check (custody_qty>=0 and missing_qty>=0 and not_required_qty>=0 and custody_returned_qty>=0);
exception when duplicate_object then null; end $$;

comment on column public.dispatch_lines.custody_qty is 'Unidades no entregadas constatadas en el vehículo y aún bajo su custodia. Solo esta cantidad es reutilizable.';
comment on column public.dispatch_lines.missing_qty is 'Unidades no entregadas que no se encontraron. Quedan en revisión de Bodega; no se reutilizan ni retornan.';
comment on column public.dispatch_lines.not_required_qty is 'Parte del saldo que la sede declaró no requerir. Reduce el pendiente sin figurar como entrega.';
comment on column public.dispatch_lines.custody_returned_qty is 'Unidades de custodia devueltas físicamente a bodega (un solo ingreso por línea).';

-- Las unidades devueltas desde la custodia son verificadas: no se ocultan como crédito legacy.
create or replace function public.alemsi_legacy_unverified_stock(p_material uuid)
returns numeric language sql stable security invoker set search_path='' as $$
 select coalesce(sum(greatest(x.net,0)),0) from (
  select l.id,sum(m.signed_quantity) net from public.dispatch_lines l
  join public.dispatches d on d.id=l.dispatch_id
  join public.inventory_movements m on m.dispatch_line_id=l.id and m.movement_type='adjustment'
  where l.material_id=p_material and d.status='Entrega parcial' and l.pending_qty>0 and l.custody_declared_at is null group by l.id
 ) x
$$;
revoke all on function public.alemsi_legacy_unverified_stock(uuid) from public,anon,authenticated,service_role;

-- Declaración por línea, en la misma transacción que la entrega firmada.
create or replace function public.alemsi_apply_delivery_custody(p_dispatch_id uuid,p_lines jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare u uuid:=auth.uid(); v_line record; v_entry jsonb; v_undelivered numeric; v_custody numeric; v_missing numeric; v_not_required numeric; v_pending numeric; v_declared jsonb:='[]'::jsonb;
begin
 for v_line in select * from public.dispatch_lines where dispatch_id=p_dispatch_id order by id for update loop
  select e into v_entry from jsonb_array_elements(p_lines) e where (e->>'line_id')::uuid=v_line.id limit 1;
  v_custody:=coalesce((v_entry->>'custody_qty')::numeric,0);
  v_missing:=coalesce((v_entry->>'missing_qty')::numeric,0);
  v_not_required:=coalesce((v_entry->>'not_required_qty')::numeric,0);
  if v_custody::text in ('NaN','Infinity','-Infinity') or v_missing::text in ('NaN','Infinity','-Infinity') or v_not_required::text in ('NaN','Infinity','-Infinity')
   or v_custody<0 or v_missing<0 or v_not_required<0 or trunc(v_custody)<>v_custody or trunc(v_missing)<>v_missing or trunc(v_not_required)<>v_not_required then
   raise exception 'Declara unidades completas para el saldo no entregado.';
  end if;
  v_undelivered:=greatest(v_line.required_qty-v_line.delivered_qty,0);
  if v_undelivered=0 then
   if v_custody+v_missing+v_not_required>0 then raise exception 'Solo se declara custodia en líneas con saldo no entregado.'; end if;
   continue;
  end if;
  if v_custody+v_missing<>v_undelivered then
   raise exception 'Declara por línea si el saldo no entregado quedó en el vehículo o no se encontró.';
  end if;
  if v_not_required>v_undelivered then raise exception 'Lo no requerido no puede superar el saldo no entregado.'; end if;
  update public.dispatch_lines set custody_qty=v_custody,missing_qty=v_missing,not_required_qty=v_not_required,
   pending_qty=greatest(pending_qty-v_not_required,0),custody_declared_at=now()
  where id=v_line.id;
  v_declared:=v_declared||jsonb_build_array(jsonb_build_object('line_id',v_line.id,'material_id',v_line.material_id,'custody_qty',v_custody,'missing_qty',v_missing,'not_required_qty',v_not_required));
 end loop;
 if jsonb_array_length(v_declared)=0 then return; end if;
 select coalesce(sum(pending_qty),0) into v_pending from public.dispatch_lines where dispatch_id=p_dispatch_id;
 -- Si todo el saldo fue declarado no requerido, la guía deja de estar parcial sin registrar entrega adicional.
 if v_pending=0 then
  update public.dispatches set status='Entrega con observaciones',updated_at=now() where id=p_dispatch_id and status='Entrega parcial';
 end if;
 -- El estado de la guía pudo cambiar después de que v2 calculó el avance de la ruta.
 perform public.alemsi_update_route_progress(p_dispatch_id);
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data)
 values(u,'Despachos','Declaró saldo en custodia del vehículo','dispatches',p_dispatch_id,jsonb_build_object('lines',v_declared));
end $$;
revoke all on function public.alemsi_apply_delivery_custody(uuid,jsonb) from public,anon,authenticated,service_role;

-- Entrega normal con declaración de custodia. Conserva v2: permisos, firma, salida verificada.
create or replace function public.register_dispatch_delivery_v3(p_dispatch_id uuid,p_lines jsonb,p_recipient_name text,p_recipient_rut text,p_recipient_role text,p_observations text,p_signature text)
returns text language plpgsql security definer set search_path='' as $$
declare v_status text;
begin
 perform public.register_dispatch_delivery_v2(p_dispatch_id,p_lines,p_recipient_name,p_recipient_rut,p_recipient_role,p_observations,p_signature);
 perform public.alemsi_apply_delivery_custody(p_dispatch_id,p_lines);
 select status into v_status from public.dispatches where id=p_dispatch_id;
 return v_status;
end $$;
revoke all on function public.register_dispatch_delivery_v3(uuid,jsonb,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.register_dispatch_delivery_v3(uuid,jsonb,text,text,text,text,text) to authenticated;

-- Disponible para otra sede: solo custodia declarada de la misma ruta activa.
create or replace function public.list_delivery_carryover_v1(p_dispatch_id uuid)
returns table(line_id uuid, available numeric)
language sql stable security definer set search_path = ''
as $$
 with target as (
  select d.*, r.id as route_id, x.delivery_order
  from public.dispatches d
  join public.delivery_route_dispatches x on x.dispatch_id=d.id
  join public.delivery_routes r on r.id=x.route_id
  join public.user_profiles p on p.id=auth.uid() and p.active
  where d.id=p_dispatch_id and d.status='En tránsito'
    and d.campaign_id is not null and d.contract_id is not null
    and r.status in ('En tránsito','Parcialmente entregada')
    and p.role in ('Admin Total','Admin','Bodega','Supervisora','Gerencia')
    and r.delivery_assignee_id=p.id
 ),
 carried as (
  select t.id as target_id, sl.material_id,sum(sl.custody_qty) as qty
  from target t
  join public.delivery_route_dispatches sx on sx.route_id=t.route_id and sx.dispatch_id<>t.id
  join public.dispatches sd on sd.id=sx.dispatch_id and sd.installation_id<>t.installation_id
   and sd.contract_id=t.contract_id and sd.campaign_id=t.campaign_id and sd.delivered_at is not null
  join public.dispatch_lines sl on sl.dispatch_id=sd.id and sl.custody_qty>0 and sl.custody_declared_at is not null
  where exists(select 1 from public.inventory_movements m where m.dispatch_line_id=sl.id
   and m.movement_type='dispatch' and m.signed_quantity=-sl.required_qty)
  group by t.id,sl.material_id
 ),
 limits as (
  select t.id, t.installation_id, t.campaign_id, t.contract_id, tl.id as line_id, tl.material_id,
   least(c.qty,
    coalesce((select max(cm.authorized_qty) from public.contract_materials cm
     where cm.contract_id=t.contract_id and cm.installation_id=t.installation_id and cm.material_id=tl.material_id and cm.authorized),0),
    coalesce((select max(sl.shortage_qty) from public.surveys s
     join public.survey_lines sl on sl.survey_id=s.id and sl.material_id=tl.material_id
     where s.campaign_id=t.campaign_id and s.installation_id=t.installation_id),0)
    ) as provisional,
   c.qty as carried_qty
  from target t join public.dispatch_lines tl on tl.dispatch_id=t.id
   join carried c on c.target_id=t.id and c.material_id=tl.material_id
   join public.campaigns cp on cp.id=t.campaign_id and cp.status='Abierta'
   join public.installations i on i.id=t.installation_id and i.active and i.contract_id=t.contract_id
   join public.contracts ct on ct.id=t.contract_id and ct.active
   join public.materials m on m.id=tl.material_id and m.active
  where (select count(*) from public.dispatch_lines dl where dl.dispatch_id=t.id and dl.material_id=tl.material_id)=1
 ), capped as (
  select l.line_id, greatest(0,least(l.carried_qty,l.provisional,
   least(
    coalesce((select max(cm.authorized_qty) from public.contract_materials cm
     where cm.contract_id=l.contract_id and cm.installation_id=l.installation_id and cm.material_id=l.material_id and cm.authorized),0),
    coalesce((select max(sl.shortage_qty) from public.surveys s
     join public.survey_lines sl on sl.survey_id=s.id and sl.material_id=l.material_id
     where s.campaign_id=l.campaign_id and s.installation_id=l.installation_id),0)
   )-coalesce((select sum(case when dd.delivered_at is not null then dl.delivered_qty else dl.required_qty end)
    from public.dispatches dd join public.dispatch_lines dl on dl.dispatch_id=dd.id and dl.material_id=l.material_id
    where dd.campaign_id=l.campaign_id and dd.installation_id=l.installation_id and dd.status not in ('Anulado','Rechazado/No entregado')),0)
  )) as available from limits l
 )
 select capped.line_id, floor(capped.available) from capped where capped.available>=1;
$$;

-- Entrega a otra sede con custodia del vehículo: consume la custodia una vez y no agrega salida de bodega.
-- El pendiente de la sede origen no cambia por esta entrega.
create or replace function public.register_dispatch_delivery_carryover_v1(p_dispatch_id uuid,p_lines jsonb,p_recipient_name text,p_recipient_rut text,p_recipient_role text,p_observations text,p_signature text,p_carryover_reason text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
 u uuid:=auth.uid(); d public.dispatches%rowtype; v_route_id uuid;
 payload jsonb='[]'::jsonb; transfers jsonb='[]'::jsonb; entry jsonb; v_line record; donor record;
 wanted numeric; remaining numeric; taken numeric; permitted numeric;
 transfer_net numeric:=0; price numeric; site_budget numeric; used_net numeric;
begin
 if nullif(btrim(p_carryover_reason),'') is null or length(p_carryover_reason)>500 then
  raise exception 'Indica el motivo interno del uso de sobrante.';
 end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Líneas inválidas'; end if;
 -- Serializa con la entrega normal y los retornos físicos.
 perform pg_catalog.pg_advisory_xact_lock(726411030);
 select * into d from public.dispatches where id=p_dispatch_id for update;
 select r.id into v_route_id
 from public.delivery_route_dispatches x join public.delivery_routes r on r.id=x.route_id
 join public.user_profiles p on p.id=u and p.active
 where x.dispatch_id=p_dispatch_id and r.delivery_assignee_id=u
 and r.status in ('En tránsito','Parcialmente entregada')
 and p.role in ('Admin Total','Admin','Bodega','Supervisora','Gerencia')
 order by r.id limit 1 for update of r;
 if v_route_id is null or d.status is distinct from 'En tránsito' then
  raise exception 'Solo puedes usar sobrantes para una guía activa de tu ruta.';
 end if;
 for entry in select value from jsonb_array_elements(p_lines) loop
  select l.*,m.current_net_price into v_line from public.dispatch_lines l
   join public.materials m on m.id=l.material_id
   where l.dispatch_id=p_dispatch_id and l.id=(entry->>'line_id')::uuid;
  wanted:=(entry->>'delivered_qty')::numeric;
  if v_line.id is null or wanted is null or wanted::text in ('NaN','Infinity','-Infinity') or wanted<0 or trunc(wanted)<>wanted then raise exception 'Cantidad entregada inválida'; end if;
  remaining:=greatest(wanted-v_line.required_qty,0);
  if remaining>0 then
   select a.available into permitted from public.list_delivery_carryover_v1(p_dispatch_id) a where a.line_id=v_line.id;
   if remaining>coalesce(permitted,0) then raise exception 'El excedente supera el sobrante disponible o el máximo autorizado para esta instalación.'; end if;
   price:=v_line.current_net_price;
   if price is null or price<=0 then raise exception 'Falta el costo neto del material para autorizar el sobrante.'; end if;
   transfer_net:=transfer_net+remaining*price;
   for donor in
    select sl.id,sl.dispatch_id,sl.custody_qty,sd.installation_id
    from public.delivery_route_dispatches sx
    join public.dispatches sd on sd.id=sx.dispatch_id and sd.installation_id<>d.installation_id
     and sd.contract_id=d.contract_id and sd.campaign_id=d.campaign_id and sd.delivered_at is not null
    join public.dispatch_lines sl on sl.dispatch_id=sd.id and sl.material_id=v_line.material_id and sl.custody_qty>0 and sl.custody_declared_at is not null
    where sx.route_id=v_route_id and sx.dispatch_id<>p_dispatch_id
     and exists(select 1 from public.inventory_movements m where m.dispatch_line_id=sl.id and m.movement_type='dispatch' and m.signed_quantity=-sl.required_qty)
    order by sx.delivery_order,sl.id for update of sl
   loop
    taken:=least(remaining,donor.custody_qty);
    update public.dispatch_lines set custody_qty=custody_qty-taken where id=donor.id and custody_qty>=taken;
    if not found then raise exception 'El sobrante ya no está disponible.'; end if;
    transfers:=transfers||jsonb_build_array(jsonb_build_object('source_dispatch_id',donor.dispatch_id,'source_installation_id',donor.installation_id,'source_line_id',donor.id,'target_line_id',v_line.id,'material_id',v_line.material_id,'quantity',taken));
    remaining:=remaining-taken;
    exit when remaining=0;
   end loop;
   if remaining>0 then raise exception 'El sobrante ya no está disponible.'; end if;
  end if;
  payload:=payload||jsonb_build_array(entry||jsonb_build_object('line_id',v_line.id,'delivered_qty',least(wanted,v_line.required_qty)));
 end loop;
 if jsonb_array_length(transfers)=0 then raise exception 'No hay sobrantes para registrar.'; end if;
 select min(allocated_net) into site_budget from public.contract_budget_allocations where contract_id=d.contract_id and installation_id=d.installation_id;
 if site_budget is not null then
  if exists(select 1 from public.dispatches dd join public.dispatch_lines dl on dl.dispatch_id=dd.id join public.materials m on m.id=dl.material_id where dd.campaign_id=d.campaign_id and dd.installation_id=d.installation_id and dd.status not in ('Anulado','Rechazado/No entregado') and (m.current_net_price is null or m.current_net_price<=0)) then
   raise exception 'Faltan costos para validar el presupuesto de la instalación.';
  end if;
  select coalesce(sum(m.current_net_price*(case when dd.delivered_at is not null then dl.delivered_qty else dl.required_qty end)),0)
   into used_net from public.dispatches dd join public.dispatch_lines dl on dl.dispatch_id=dd.id join public.materials m on m.id=dl.material_id
   where dd.campaign_id=d.campaign_id and dd.installation_id=d.installation_id and dd.status not in ('Anulado','Rechazado/No entregado');
  if used_net+transfer_net>site_budget then raise exception 'El sobrante supera el presupuesto asignado de la instalación.'; end if;
 end if;
 perform public.register_dispatch_delivery_v2(p_dispatch_id,payload,p_recipient_name,p_recipient_rut,p_recipient_role,p_observations,p_signature);
 perform public.alemsi_apply_delivery_custody(p_dispatch_id,payload);
 -- Montos y firma son visibles para el cliente; origen y motivo quedan solo en auditoría.
 for entry in select value from jsonb_array_elements(p_lines) loop
  wanted:=(entry->>'delivered_qty')::numeric;
  update public.dispatch_lines set required_qty=wanted,delivered_qty=wanted
   where id=(entry->>'line_id')::uuid and dispatch_id=p_dispatch_id and required_qty<wanted;
 end loop;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation)
 values(u,'Despachos','Utilizó custodia del vehículo','dispatches',p_dispatch_id,jsonb_build_object('route_id',v_route_id,'transfers',transfers),btrim(p_carryover_reason));
 return (select status from public.dispatches where id=p_dispatch_id);
end
$$;
revoke all on function public.register_dispatch_delivery_carryover_v1(uuid,jsonb,text,text,text,text,text,text) from public,anon;
grant execute on function public.register_dispatch_delivery_carryover_v1(uuid,jsonb,text,text,text,text,text,text) to authenticated;

-- Retorno físico confirmado: única vía que suma a bodega la custodia. Un ingreso por línea.
-- No cambia el pendiente del cliente ni el estado de la guía.
create or replace function public.return_vehicle_custody_v1(p_dispatch_id uuid,p_reason text)
returns numeric language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v_role text; v_d public.dispatches%rowtype; v_line record; v_total numeric:=0; v_lines jsonb:='[]'::jsonb;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null or v_role not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado para registrar retornos';end if;
 if nullif(btrim(p_reason),'') is null or length(p_reason)>500 then raise exception 'Indica quién recibió el retorno en bodega';end if;
 perform pg_advisory_xact_lock(726411030);
 select * into v_d from public.dispatches where id=p_dispatch_id for update;
 if v_d.id is null or v_d.delivered_at is null then raise exception 'La guía no tiene una entrega registrada';end if;
 for v_line in select * from public.dispatch_lines where dispatch_id=p_dispatch_id and custody_qty>0 order by material_id,id for update loop
  perform pg_advisory_xact_lock(hashtext(v_line.material_id::text));
  if not exists(select 1 from public.inventory_movements where dispatch_line_id=v_line.id and movement_type='dispatch' and signed_quantity=-v_line.required_qty) then raise exception 'No existe salida física para esta custodia';end if;
  if exists(select 1 from public.inventory_movements where dispatch_line_id=v_line.id and movement_type='adjustment') then raise exception 'Esta línea ya tiene un ingreso registrado';end if;
  insert into public.inventory_movements(material_id,dispatch_line_id,movement_type,quantity,signed_quantity,created_by,observation)
  values(v_line.material_id,v_line.id,'adjustment',v_line.custody_qty,v_line.custody_qty,u,'Retorno físico de custodia · '||btrim(p_reason));
  update public.dispatch_lines set custody_returned_qty=custody_returned_qty+custody_qty,custody_qty=0 where id=v_line.id;
  v_total:=v_total+v_line.custody_qty;
  v_lines:=v_lines||jsonb_build_array(jsonb_build_object('line_id',v_line.id,'material_id',v_line.material_id,'quantity',v_line.custody_qty));
 end loop;
 if v_total=0 then raise exception 'No hay custodia por retornar en esta guía';end if;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation)
 values(u,'Despachos','Registró retorno físico de custodia','dispatches',p_dispatch_id,jsonb_build_object('lines',v_lines),btrim(p_reason));
 return v_total;
end $$;
revoke all on function public.return_vehicle_custody_v1(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.return_vehicle_custody_v1(uuid,text) to authenticated;

-- Consulta interna de custodia y revisión, sin exponer columnas nuevas en lecturas existentes.
create or replace function public.list_vehicle_custody_v1()
returns table(dispatch_id uuid,line_id uuid,material_id uuid,custody_qty numeric,missing_qty numeric,not_required_qty numeric,custody_returned_qty numeric)
language sql stable security definer set search_path='' as $$
 select l.dispatch_id,l.id,l.material_id,l.custody_qty,l.missing_qty,l.not_required_qty,l.custody_returned_qty
 from public.dispatch_lines l
 join public.user_profiles p on p.id=auth.uid() and p.active and p.role in ('Admin Total','Admin','Bodega','Supervisora','Gerencia')
 where l.custody_declared_at is not null and (l.custody_qty>0 or l.missing_qty>0)
$$;
revoke all on function public.list_vehicle_custody_v1() from public,anon,authenticated,service_role;
grant execute on function public.list_vehicle_custody_v1() to authenticated;

-- La regularización existente no suma ni reasigna saldo con custodia declarada:
-- el retorno solo ocurre por return_vehicle_custody_v1 y el faltante queda en revisión.
create or replace function public.regularize_dispatch_pending_v2(p_dispatch_id uuid,p_resolution text,p_reason text,p_target uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();v_role text;v_d public.dispatches%rowtype;v_line record;v_credit numeric;v_delta numeric;v_target_credit numeric;v_payload jsonb;v_child uuid;v_tracked boolean;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null or v_role not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado para regularizar';end if;
 if p_resolution is null or p_resolution not in ('Retorno a bodega','Merma','Pérdida','Reasignación') or nullif(btrim(p_reason),'') is null then raise exception 'Destino y motivo obligatorios';end if;
 perform pg_advisory_xact_lock(726411030);
 select * into v_d from public.dispatches where id=p_dispatch_id for update;
 if v_d.id is null or v_d.status<>'Entrega parcial' then raise exception 'La guía no tiene una entrega parcial abierta';end if;
 select exists(select 1 from public.dispatch_lines where dispatch_id=p_dispatch_id and custody_declared_at is not null) into v_tracked;
 if v_tracked then
  if exists(select 1 from public.dispatch_lines where dispatch_id=p_dispatch_id and custody_qty>0) then raise exception 'Primero registra el retorno físico o el uso de la custodia del vehículo';end if;
  if p_resolution in ('Retorno a bodega','Reasignación') then raise exception 'Esta guía tiene custodia declarada: el retorno se registra como retorno físico de custodia';end if;
 end if;
 if p_resolution='Reasignación' and (p_target is null or p_target=v_d.installation_id) then raise exception 'Selecciona otra instalación de destino';end if;
 select jsonb_agg(jsonb_build_object('material_id',material_id,'quantity',qty)) into v_payload from (select material_id,sum(pending_qty) qty from public.dispatch_lines where dispatch_id=p_dispatch_id and pending_qty>0 group by material_id) x;
 if v_payload is null then raise exception 'No quedan saldos pendientes';end if;
 if not v_tracked then
  for v_line in select * from public.dispatch_lines where dispatch_id=p_dispatch_id and pending_qty>0 order by material_id,id loop
   perform pg_advisory_xact_lock(hashtext(v_line.material_id::text));
   if not exists(select 1 from public.inventory_movements where dispatch_line_id=v_line.id and movement_type='dispatch' and signed_quantity=-v_line.required_qty) then raise exception 'No existe salida física para regularizar';end if;
   select coalesce(sum(signed_quantity),0) into v_credit from public.inventory_movements where dispatch_line_id=v_line.id and movement_type='adjustment';
   v_target_credit:=case when p_resolution in ('Retorno a bodega','Reasignación') then v_line.pending_qty else 0 end;
   v_delta:=v_target_credit-v_credit;
   if v_delta<>0 then
    insert into public.inventory_movements(material_id,dispatch_line_id,movement_type,quantity,signed_quantity,created_by,observation)
    values(v_line.material_id,v_line.id,'adjustment',abs(v_delta),v_delta,u,'Regularización física '||p_resolution||' · '||p_dispatch_id);
   end if;
  end loop;
 end if;
 update public.dispatch_lines set pending_qty=0 where dispatch_id=p_dispatch_id and pending_qty>0;
 update public.dispatches set status='Entrega parcial regularizada',updated_at=now() where id=p_dispatch_id;
 if p_resolution='Reasignación' then
  v_child:=public.create_dispatch_reserved_v1(p_target,v_payload,'Reasignación de saldo desde '||coalesce(v_d.internal_number,v_d.guide_number,p_dispatch_id::text)||' · '||p_reason);
 end if;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation) values(u,'Despachos','Regularizó saldo no entregado','dispatches',p_dispatch_id,jsonb_build_object('resolution',p_resolution,'lines',v_payload,'new_dispatch_id',v_child),p_reason);
 perform public.alemsi_update_route_progress(p_dispatch_id);
 return v_child;
end $$;

-- Entrega con comprobante (20261210213000_delivery_signed_outbox): se redefine en esta misma
-- migración para que la custodia nunca quede activa sin que la entrega atómica la registre.
-- Una entrega sin sobrante pasa por register_dispatch_delivery_v3 (v2 + custodia).
create or replace function public.register_dispatch_delivery_outbox_v1(
 p_dispatch_id uuid,p_lines jsonb,p_recipient_name text,p_recipient_rut text,p_recipient_role text,
 p_observations text,p_signature text,p_recipient_email text,p_environment text, p_carryover_reason text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_email text:=lower(btrim(coalesce(p_recipient_email,''))); v_status text; v_job uuid;
 v_to text[]; v_cc text[]; v_name text; v_installation text; v_contract text; v_client text;
begin
 if not (v_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') or length(v_email)>254 then raise exception 'Correo del receptor inválido'; end if;
 if p_environment is null or p_environment not in ('production','preview','development') then raise exception 'Entorno de entrega inválido'; end if;
 if nullif(btrim(p_carryover_reason),'') is not null then
  if to_regprocedure('public.register_dispatch_delivery_carryover_v1(uuid,jsonb,text,text,text,text,text,text)') is null then raise exception 'El sobrante de ruta no está habilitado'; end if;
  execute 'select public.register_dispatch_delivery_carryover_v1($1,$2,$3,$4,$5,$6,$7,$8)'
   into v_status using p_dispatch_id,p_lines,p_recipient_name,p_recipient_rut,p_recipient_role,p_observations,p_signature,p_carryover_reason;
 else
  v_status:=public.register_dispatch_delivery_v3(p_dispatch_id,p_lines,p_recipient_name,p_recipient_rut,p_recipient_role,p_observations,p_signature);
 end if;
 select coalesce(d.internal_number::text,d.guide_number::text,d.id::text),i.name,c.name,cl.legal_name
 into v_name,v_installation,v_contract,v_client
 from public.dispatches d join public.installations i on i.id=d.installation_id
 left join public.contracts c on c.id=i.contract_id left join public.clients cl on cl.id=c.client_id where d.id=p_dispatch_id;
 -- QA jobs in a shared database never inherit configured real recipients.
 v_to:=array[v_email];v_cc:=array[]::text[];
 if p_environment='production' then
  select array(select distinct lower(btrim(p.email)) from public.email_module_rules r join public.user_profiles p on p.role=any(r.to_roles)
    where r.module='dispatch' and r.event_code='signed_delivery_copy' and r.active and p.active and nullif(btrim(p.email),'') is not null)
   into v_to;
  v_to:=array(select distinct unnest(array_prepend(v_email,v_to)));
  select array(select distinct lower(btrim(p.email)) from public.email_module_rules r join public.user_profiles p on p.role=any(r.cc_roles)
    where r.module='dispatch' and r.event_code='signed_delivery_copy' and r.active and p.active and nullif(btrim(p.email),'') is not null and not (lower(btrim(p.email))=any(v_to)))
   into v_cc;
 end if;
 update public.dispatches set recipient_email=v_email,email_status='Pendiente',storage_status='Pendiente' where id=p_dispatch_id;
 insert into public.email_queue(email_type,module,event_code,related_table,related_id,to_addresses,cc_addresses,subject,payload,idempotency_key,status,delivery_environment)
 values('signed_delivery_copy','dispatch','signed_delivery_copy','dispatches',p_dispatch_id,v_to,v_cc,
  'Comprobante de entrega '||coalesce(v_name,p_dispatch_id::text)||' · ALEMSI',
  jsonb_build_object('module','dispatch','event','signed_delivery_copy','summary','Se registró la entrega de materiales.',
   'facts',jsonb_build_object('Cliente',coalesce(v_client,'—'),'Contrato',coalesce(v_contract,'—'),'Instalación',coalesce(v_installation,'—'),'Receptor',p_recipient_name,'Estado',v_status),
   'action_path','/despachos/'||p_dispatch_id||'/guia'),
  'signed-delivery:'||p_dispatch_id,'Pendiente',p_environment)
 returning id into v_job;
 return jsonb_build_object('status',v_status,'emailStatus','Pendiente','emailJobId',v_job);
end $$;
revoke all on function public.register_dispatch_delivery_outbox_v1(uuid,jsonb,text,text,text,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.register_dispatch_delivery_outbox_v1(uuid,jsonb,text,text,text,text,text,text,text,text) to authenticated;
