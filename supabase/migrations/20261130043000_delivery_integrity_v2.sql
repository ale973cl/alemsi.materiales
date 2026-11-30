
-- V1 Preview delivery integrity. Retain existing legacy RPCs and data.
-- Keep the historical one-adjustment guard except for one distinct physical
-- settlement per dispatch line. This preserves audit history and idempotency.
create unique index if not exists inventory_dispatch_regularization_once_uq on public.inventory_movements(dispatch_line_id)
 where dispatch_line_id is not null and movement_type='adjustment' and observation like 'Regularización física %';
drop index if exists public.inventory_dispatch_once_uq;
create unique index inventory_dispatch_once_uq on public.inventory_movements(dispatch_line_id,movement_type)
 where dispatch_line_id is not null and movement_type in ('dispatch','adjustment')
 and (movement_type='dispatch' or observation is null or observation not like 'Regularización física %');

-- Legacy partial deliveries may have been prematurely credited. Do not make
-- those units available until a physical disposition is confirmed.
create or replace function public.alemsi_legacy_unverified_stock(p_material uuid)
returns numeric language sql stable security invoker set search_path='' as $$
 select coalesce(sum(greatest(x.net,0)),0) from (
  select l.id,sum(m.signed_quantity) net from public.dispatch_lines l
  join public.dispatches d on d.id=l.dispatch_id
  join public.inventory_movements m on m.dispatch_line_id=l.id and m.movement_type='adjustment'
  where l.material_id=p_material and d.status='Entrega parcial' and l.pending_qty>0 group by l.id
 ) x
$$;
revoke all on function public.alemsi_legacy_unverified_stock(uuid) from public,anon,authenticated,service_role;

create or replace function public.create_dispatch_reserved_v1(p_installation_id uuid,p_lines jsonb,p_observations text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();v_role text;v_material uuid;v_qty numeric;v_free numeric;v_id uuid;v_campaign uuid;v_required numeric;v_covered numeric;v_survey uuid;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null or v_role not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado para generar guías';end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Materiales inválidos';end if;
 if jsonb_array_length(p_lines)=0 or jsonb_array_length(p_lines)<>(select count(distinct x->>'material_id') from jsonb_array_elements(p_lines) x) then raise exception 'Agrega materiales sin duplicados';end if;
 perform pg_advisory_xact_lock(726411030);
 v_campaign:=substring(coalesce(p_observations,'') from 'CAMPAÑA:([0-9a-fA-F-]{36})')::uuid;
 if v_campaign is not null then
  select s.id into v_survey from public.surveys s join public.campaigns c on c.id=s.campaign_id where s.campaign_id=v_campaign and s.installation_id=p_installation_id and s.status='Confirmada' and c.status='Abierta';
  if v_survey is null then raise exception 'No hay requerimiento confirmado en una campaña abierta';end if;
 end if;
 for v_material,v_qty in select (x->>'material_id')::uuid,(x->>'quantity')::numeric from jsonb_array_elements(p_lines) x order by 1 loop
  if v_material is null or v_qty is null or v_qty<=0 or v_qty::text in ('NaN','Infinity','-Infinity') then raise exception 'Cantidad inválida';end if;
  perform pg_advisory_xact_lock(hashtext(v_material::text));
  select coalesce(sum(signed_quantity),0) into v_free from public.inventory_movements where material_id=v_material;
  v_free:=v_free-public.alemsi_legacy_unverified_stock(v_material)-(select coalesce(sum(l.required_qty),0) from public.dispatch_lines l join public.dispatches d on d.id=l.dispatch_id where l.material_id=v_material and d.status in ('Borrador','Pendiente','En preparación','Listo para despacho','Listo para ruta'));
  if v_qty>v_free then raise exception 'Stock libre insuficiente: material %, disponible %',v_material,greatest(v_free,0);end if;
  if v_campaign is not null then
   select coalesce(sum(shortage_qty),0) into v_required from public.survey_lines where survey_id=v_survey and material_id=v_material;
   select coalesce(sum(case when d.status in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado') then l.delivered_qty else l.required_qty end),0) into v_covered
   from public.dispatch_lines l join public.dispatches d on d.id=l.dispatch_id where d.installation_id=p_installation_id and l.material_id=v_material and d.status<>'Anulado'
    and (d.campaign_id=v_campaign or (d.campaign_id is null and position('CAMPAÑA:'||v_campaign::text in coalesce(d.observations,''))>0));
   if v_qty>greatest(v_required-v_covered,0) then raise exception 'La guía supera la necesidad confirmada';end if;
  end if;
 end loop;
 v_id:=public.create_dispatch_v1(p_installation_id,p_lines,p_observations);
 if v_campaign is not null then update public.dispatches set campaign_id=v_campaign where id=v_id;end if;
 return v_id;
end $$;

create or replace function public.assign_delivery_route_v2(p_name text,p_date date,p_preparer uuid,p_deliverer uuid,p_dispatches uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();r text;v_route uuid;
begin
 select role into r from public.user_profiles where id=u and active;
 if r is null or r not in ('Admin Total','Gerencia','Admin','Bodega') then raise exception 'No autorizado para asignar rutas';end if;
 if p_date is null or coalesce(cardinality(p_dispatches),0)=0 or cardinality(p_dispatches)<>(select count(distinct x) from unnest(p_dispatches) x) then raise exception 'Selección de guías inválida';end if;
 if not exists(select 1 from public.user_profiles where id=p_preparer and active) or not exists(select 1 from public.user_profiles where id=p_deliverer and active) then raise exception 'Responsables inválidos';end if;
 perform pg_advisory_xact_lock(726411030);
 perform 1 from public.dispatches where id=any(p_dispatches) order by id for update;
 if (select count(*) from public.dispatches where id=any(p_dispatches) and status in ('En preparación','Listo para despacho'))<>cardinality(p_dispatches) then raise exception 'Todas las guías deben estar preparadas antes de asignar ruta';end if;
 if exists(select 1 from public.delivery_route_dispatches x join public.delivery_routes y on y.id=x.route_id where x.dispatch_id=any(p_dispatches) and y.status<>'Anulada') then raise exception 'Una guía ya tiene una ruta asignada';end if;
 insert into public.delivery_routes(route_name,planned_date,status,preparation_assignee_id,delivery_assignee_id,created_by) values(p_name,p_date,'Asignada',p_preparer,p_deliverer,u) returning id into v_route;
 insert into public.delivery_route_dispatches(route_id,dispatch_id,delivery_order,load_order) select v_route,id,ord::int,cardinality(p_dispatches)-ord::int+1 from unnest(p_dispatches) with ordinality x(id,ord);
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data) values(u,'Despachos','Creó ruta de despacho','delivery_routes',v_route,jsonb_build_object('dispatches',p_dispatches));
 return v_route;
end $$;

create or replace function public.prepare_delivery_route_v2(p_route_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();v_role text;v_route public.delivery_routes%rowtype;
begin
 select role into v_role from public.user_profiles where id=u and active;
 select * into v_route from public.delivery_routes where id=p_route_id for update;
 if v_role is null or v_route.id is null or not(v_role in ('Admin Total','Gerencia','Admin','Bodega') or (v_role='Supervisora' and v_route.preparation_assignee_id=u)) then raise exception 'No autorizado para preparar ruta';end if;
 if v_route.status<>'Asignada' then raise exception 'La ruta debe estar asignada';end if;
 if not exists(select 1 from public.delivery_route_dispatches where route_id=p_route_id) or exists(select 1 from public.delivery_route_dispatches x join public.dispatches d on d.id=x.dispatch_id where x.route_id=p_route_id and d.status not in ('En preparación','Listo para despacho')) then raise exception 'Guías no disponibles para preparar';end if;
 update public.delivery_routes set status='Preparada',prepared_by=u,prepared_at=now(),updated_at=now() where id=p_route_id;
 return true;
end $$;

create or replace function public.start_delivery_route_v2(p_route_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();v_role text;v_route public.delivery_routes%rowtype;v record;v_stock numeric;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null then raise exception 'Sesión no válida';end if;
 perform pg_advisory_xact_lock(726411030);
 select * into v_route from public.delivery_routes where id=p_route_id for update;
 if v_route.id is null or v_route.status<>'Preparada' or not(v_role in ('Admin Total','Gerencia','Admin','Bodega') or (v_role='Supervisora' and v_route.delivery_assignee_id=u)) then raise exception 'Ruta no preparada o no autorizada';end if;
 if not exists(select 1 from public.delivery_route_dispatches where route_id=p_route_id) or exists(select 1 from public.delivery_route_dispatches x join public.dispatches d on d.id=x.dispatch_id where x.route_id=p_route_id and d.status not in ('En preparación','Listo para despacho')) then raise exception 'La ruta contiene guías no preparadas';end if;
 for v in select l.material_id,sum(l.required_qty) qty from public.delivery_route_dispatches x join public.dispatch_lines l on l.dispatch_id=x.dispatch_id where x.route_id=p_route_id group by l.material_id order by l.material_id loop
  perform pg_advisory_xact_lock(hashtext(v.material_id::text));
  select coalesce(sum(signed_quantity),0)-public.alemsi_legacy_unverified_stock(v.material_id) into v_stock from public.inventory_movements where material_id=v.material_id;
  if v.qty>v_stock then raise exception 'Stock físico insuficiente para iniciar la ruta completa';end if;
 end loop;
 return public.start_delivery_route_v1(p_route_id);
end $$;

create or replace function public.alemsi_update_route_progress(p_dispatch_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare v_route uuid;v_pending boolean;v_processed boolean;
begin
 for v_route in select route_id from public.delivery_route_dispatches where dispatch_id=p_dispatch_id order by route_id loop
  perform 1 from public.delivery_routes where id=v_route for update;
  select exists(select 1 from public.delivery_route_dispatches x join public.dispatches d on d.id=x.dispatch_id where x.route_id=v_route and d.status not in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado','Anulado')),
         exists(select 1 from public.delivery_route_dispatches x join public.dispatches d on d.id=x.dispatch_id where x.route_id=v_route and d.status in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado'))
  into v_pending,v_processed;
  update public.delivery_routes set status=case when not v_pending then 'Completada' when v_processed then 'Parcialmente entregada' else 'En tránsito' end,
   completed_at=case when not v_pending then coalesce(completed_at,now()) else null end,updated_at=now()
  where id=v_route and status in ('En tránsito','Parcialmente entregada','Completada');
 end loop;
end $$;
revoke all on function public.alemsi_update_route_progress(uuid) from public,anon,authenticated,service_role;

create or replace function public.register_dispatch_delivery_v2(p_dispatch_id uuid,p_lines jsonb,p_recipient_name text,p_recipient_rut text,p_recipient_role text,p_observations text,p_signature text)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();v_role text;v_d public.dispatches%rowtype;v_line jsonb;v_id uuid;v_qty numeric;v_required numeric;v_pending numeric;v_final text;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null then raise exception 'Sesión no válida';end if;
 perform pg_advisory_xact_lock(726411030);
 select * into v_d from public.dispatches where id=p_dispatch_id for update;
 if v_d.id is null or v_d.status<>'En tránsito' then raise exception 'La guía debe estar en tránsito y no puede confirmarse dos veces';end if;
 if not exists(select 1 from public.delivery_route_dispatches x join public.delivery_routes r on r.id=x.route_id where x.dispatch_id=p_dispatch_id and r.status in ('En tránsito','Parcialmente entregada') and (r.delivery_assignee_id=u or v_role in ('Admin Total','Admin','Bodega'))) then raise exception 'La guía no pertenece a una ruta iniciada o autorizada';end if;
 if v_role not in ('Admin Total','Admin','Bodega','Supervisora') then raise exception 'Sin autorización de entrega';end if;
 if nullif(btrim(p_recipient_name),'') is null or nullif(btrim(p_recipient_rut),'') is null or nullif(btrim(p_signature),'') is null then raise exception 'Receptor, RUT y firma obligatorios';end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Líneas inválidas';end if;
 if jsonb_array_length(p_lines)=0 or jsonb_array_length(p_lines)<>(select count(*) from public.dispatch_lines where dispatch_id=p_dispatch_id) or jsonb_array_length(p_lines)<>(select count(distinct x->>'line_id') from jsonb_array_elements(p_lines) x) then raise exception 'Registra todas las líneas sin duplicados';end if;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  v_id:=(v_line->>'line_id')::uuid;v_qty:=(v_line->>'delivered_qty')::numeric;
  select required_qty into v_required from public.dispatch_lines where id=v_id and dispatch_id=p_dispatch_id;
  if v_required is null or v_qty is null or v_qty::text in ('NaN','Infinity','-Infinity') or v_qty<0 or v_qty>v_required then raise exception 'Cantidad entregada inválida';end if;
  if not exists(select 1 from public.inventory_movements where dispatch_line_id=v_id and movement_type='dispatch' and signed_quantity=-v_required) then raise exception 'No existe salida física verificada para la guía';end if;
  update public.dispatch_lines set delivered_qty=v_qty,pending_qty=v_required-v_qty where id=v_id;
 end loop;
 select coalesce(sum(pending_qty),0) into v_pending from public.dispatch_lines where dispatch_id=p_dispatch_id;
 if v_pending>0 and nullif(btrim(p_observations),'') is null then raise exception 'Indica el motivo de la diferencia';end if;
 v_final:=case when v_pending>0 then 'Entrega parcial' when nullif(btrim(p_observations),'') is not null then 'Entrega con observaciones' else 'Entregado conforme' end;
 -- No stock credit here: the vehicle already took the full quantity.
 update public.dispatches set status=v_final,recipient_name=btrim(p_recipient_name),recipient_rut=btrim(p_recipient_rut),recipient_role=nullif(btrim(p_recipient_role),''),recipient_signature=p_signature,observations=concat_ws(' · ',nullif(v_d.observations,''),nullif(btrim(p_observations),'')),delivered_by=u,delivered_at=now(),updated_at=now() where id=p_dispatch_id;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation) values(u,'Despachos','Registró entrega verificada','dispatches',p_dispatch_id,jsonb_build_object('status',v_final,'pending_units',v_pending),p_observations);
 perform public.alemsi_update_route_progress(p_dispatch_id);
 return v_final;
end $$;

create or replace function public.regularize_dispatch_pending_v2(p_dispatch_id uuid,p_resolution text,p_reason text,p_target uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();v_role text;v_d public.dispatches%rowtype;v_line record;v_credit numeric;v_delta numeric;v_target_credit numeric;v_payload jsonb;v_child uuid;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null or v_role not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado para regularizar';end if;
 if p_resolution is null or p_resolution not in ('Retorno a bodega','Merma','Pérdida','Reasignación') or nullif(btrim(p_reason),'') is null then raise exception 'Destino y motivo obligatorios';end if;
 perform pg_advisory_xact_lock(726411030);
 select * into v_d from public.dispatches where id=p_dispatch_id for update;
 if v_d.id is null or v_d.status<>'Entrega parcial' then raise exception 'La guía no tiene una entrega parcial abierta';end if;
 if p_resolution='Reasignación' and (p_target is null or p_target=v_d.installation_id) then raise exception 'Selecciona otra instalación de destino';end if;
 select jsonb_agg(jsonb_build_object('material_id',material_id,'quantity',qty)) into v_payload from (select material_id,sum(pending_qty) qty from public.dispatch_lines where dispatch_id=p_dispatch_id and pending_qty>0 group by material_id) x;
 if v_payload is null then raise exception 'No quedan saldos pendientes';end if;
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
 update public.dispatch_lines set pending_qty=0 where dispatch_id=p_dispatch_id and pending_qty>0;
 update public.dispatches set status='Entrega parcial regularizada',updated_at=now() where id=p_dispatch_id;
 if p_resolution='Reasignación' then
  v_child:=public.create_dispatch_reserved_v1(p_target,v_payload,'Reasignación de saldo desde '||coalesce(v_d.internal_number,v_d.guide_number,p_dispatch_id::text)||' · '||p_reason);
 end if;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation) values(u,'Despachos','Regularizó saldo no entregado','dispatches',p_dispatch_id,jsonb_build_object('resolution',p_resolution,'lines',v_payload,'new_dispatch_id',v_child),p_reason);
 perform public.alemsi_update_route_progress(p_dispatch_id);
 return v_child;
end $$;

create or replace function public.create_complementary_dispatch_v2(p_parent_dispatch_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();v_role text;v_d public.dispatches%rowtype;v_payload jsonb;v_child uuid;v_campaign text;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null or v_role not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado';end if;
 perform pg_advisory_xact_lock(726411030);
 select * into v_d from public.dispatches where id=p_parent_dispatch_id for update;
 if v_d.id is null or v_d.status<>'Entrega parcial' then raise exception 'Guía sin saldo pendiente';end if;
 if exists(select 1 from public.dispatches where parent_dispatch_id=p_parent_dispatch_id and status<>'Anulado') then raise exception 'Ya existe guía complementaria';end if;
 select jsonb_agg(jsonb_build_object('material_id',material_id,'quantity',qty)) into v_payload from (select material_id,sum(pending_qty) qty from public.dispatch_lines where dispatch_id=p_parent_dispatch_id and pending_qty>0 group by material_id) x;
 if v_payload is null then raise exception 'Sin saldo pendiente';end if;
 v_campaign:=coalesce(v_d.campaign_id::text,substring(coalesce(v_d.observations,'') from 'CAMPAÑA:([0-9a-fA-F-]{36})'));
 v_child:=public.create_dispatch_reserved_v1(v_d.installation_id,v_payload,concat_ws(' · ',case when v_campaign is not null then 'CAMPAÑA:'||v_campaign end,'Complementa guía '||coalesce(v_d.internal_number,v_d.guide_number)));
 update public.dispatches set parent_dispatch_id=p_parent_dispatch_id where id=v_child;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data) values(u,'Despachos','Generó guía complementaria','dispatches',v_child,jsonb_build_object('parent_dispatch_id',p_parent_dispatch_id));
 return v_child;
end $$;
revoke all on function public.create_dispatch_reserved_v1(uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.create_dispatch_reserved_v1(uuid,jsonb,text) to authenticated;
revoke all on function public.assign_delivery_route_v2(text,date,uuid,uuid,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.assign_delivery_route_v2(text,date,uuid,uuid,uuid[]) to authenticated;
revoke all on function public.prepare_delivery_route_v2(uuid) from public,anon,authenticated,service_role;
grant execute on function public.prepare_delivery_route_v2(uuid) to authenticated;
revoke all on function public.start_delivery_route_v2(uuid) from public,anon,authenticated,service_role;
grant execute on function public.start_delivery_route_v2(uuid) to authenticated;
revoke all on function public.register_dispatch_delivery_v2(uuid,jsonb,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.register_dispatch_delivery_v2(uuid,jsonb,text,text,text,text,text) to authenticated;
revoke all on function public.regularize_dispatch_pending_v2(uuid,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.regularize_dispatch_pending_v2(uuid,text,text,uuid) to authenticated;
revoke all on function public.create_complementary_dispatch_v2(uuid) from public,anon,authenticated,service_role;
grant execute on function public.create_complementary_dispatch_v2(uuid) to authenticated;
