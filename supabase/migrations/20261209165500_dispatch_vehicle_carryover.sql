-- Same-vehicle carryover; normal signatures and the existing outflow remain in v2.
create function public.list_delivery_carryover_v1(p_dispatch_id uuid)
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
  select t.id as target_id, sl.material_id,sum(sl.pending_qty) as qty
  from target t
  join public.delivery_route_dispatches sx on sx.route_id=t.route_id and sx.delivery_order<t.delivery_order
  join public.dispatches sd on sd.id=sx.dispatch_id and sd.installation_id<>t.installation_id
   and sd.contract_id=t.contract_id and sd.campaign_id=t.campaign_id and sd.status='Entrega parcial' and sd.delivered_at is not null
  join public.dispatch_lines sl on sl.dispatch_id=sd.id and sl.pending_qty>0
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

create function public.register_dispatch_delivery_carryover_v1(p_dispatch_id uuid,p_lines jsonb,p_recipient_name text,p_recipient_rut text,p_recipient_role text,p_observations text,p_signature text,p_carryover_reason text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
 u uuid:=auth.uid(); d public.dispatches%rowtype; v_route_id uuid; v_stop_order integer;
 payload jsonb='[]'::jsonb; transfers jsonb='[]'::jsonb; entry jsonb; v_line record; donor record;
 wanted numeric; remaining numeric; taken numeric; permitted numeric;
 status_result text; transfer_net numeric:=0; price numeric; site_budget numeric; used_net numeric;
 source_id uuid;
begin
 if nullif(btrim(p_carryover_reason),'') is null or length(p_carryover_reason)>500 then
  raise exception 'Indica el motivo interno del uso de sobrante.';
 end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Líneas inválidas'; end if;
 -- Serializes with normal delivery and physical returns.
 perform pg_catalog.pg_advisory_xact_lock(726411030);
 select * into d from public.dispatches where id=p_dispatch_id for update;
 select r.id, x.delivery_order into v_route_id,v_stop_order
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
    select sl.id,sl.dispatch_id,sl.pending_qty,sd.installation_id
    from public.delivery_route_dispatches sx
    join public.dispatches sd on sd.id=sx.dispatch_id and sd.installation_id<>d.installation_id
     and sd.contract_id=d.contract_id and sd.campaign_id=d.campaign_id and sd.status='Entrega parcial' and sd.delivered_at is not null
    join public.dispatch_lines sl on sl.dispatch_id=sd.id and sl.material_id=v_line.material_id and sl.pending_qty>0
    where sx.route_id=v_route_id and sx.delivery_order<v_stop_order
     and exists(select 1 from public.inventory_movements m where m.dispatch_line_id=sl.id and m.movement_type='dispatch' and m.signed_quantity=-sl.required_qty)
    order by sx.delivery_order,sl.id for update of sl
   loop
    taken:=least(remaining,donor.pending_qty);
    update public.dispatch_lines set pending_qty=pending_qty-taken where id=donor.id;
    transfers:=transfers||jsonb_build_array(jsonb_build_object('source_dispatch_id',donor.dispatch_id,'source_installation_id',donor.installation_id,'source_line_id',donor.id,'target_line_id',v_line.id,'material_id',v_line.material_id,'quantity',taken));
    remaining:=remaining-taken;
    exit when remaining=0;
   end loop;
   if remaining>0 then raise exception 'El sobrante ya no está disponible.'; end if;
  end if;
  payload:=payload||jsonb_build_array(jsonb_build_object('line_id',v_line.id,'delivered_qty',least(wanted,v_line.required_qty)));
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
 status_result:=public.register_dispatch_delivery_v2(p_dispatch_id,payload,p_recipient_name,p_recipient_rut,p_recipient_role,p_observations,p_signature);
 -- Amounts and signature are customer-visible; origin and reason are internal only.
 for entry in select value from jsonb_array_elements(p_lines) loop
  wanted:=(entry->>'delivered_qty')::numeric;
  update public.dispatch_lines set required_qty=wanted,delivered_qty=wanted
   where id=(entry->>'line_id')::uuid and dispatch_id=p_dispatch_id and required_qty<wanted;
 end loop;
 for source_id in select distinct (e->>'source_dispatch_id')::uuid from jsonb_array_elements(transfers) e loop
  update public.dispatches sd set status='Entrega parcial regularizada',updated_at=now()
   where sd.id=source_id and sd.status='Entrega parcial' and not exists(select 1 from public.dispatch_lines sl where sl.dispatch_id=sd.id and sl.pending_qty>0);
 end loop;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation)
 values(u,'Despachos','Utilizó sobrante del vehículo','dispatches',p_dispatch_id,jsonb_build_object('route_id',v_route_id,'transfers',transfers),btrim(p_carryover_reason));
 return status_result;
end
$$;

revoke all on function public.list_delivery_carryover_v1(uuid) from public,anon;
grant execute on function public.list_delivery_carryover_v1(uuid) to authenticated;
revoke all on function public.register_dispatch_delivery_carryover_v1(uuid,jsonb,text,text,text,text,text,text) from public,anon;
grant execute on function public.register_dispatch_delivery_carryover_v1(uuid,jsonb,text,text,text,text,text,text) to authenticated;
