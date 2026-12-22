begin;

-- Only new, explicitly confirmed direct guides; legacy routes and prior movements remain untouched.
create table public.direct_dispatch_requests (
 request_id uuid primary key,
 actor_id uuid not null references public.user_profiles(id),
 survey_id uuid not null references public.surveys(id),
 dispatch_id uuid not null unique references public.dispatches(id) on delete cascade,
 lines jsonb not null
);
alter table public.direct_dispatch_requests enable row level security;
revoke all on public.direct_dispatch_requests from public,anon,authenticated;

create function public.issue_direct_campaign_dispatch_v1(p_request_id uuid,p_survey_id uuid,p_lines jsonb,p_observations text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); v_role text; v_site uuid; v_campaign uuid; v_id uuid; v_lines jsonb; v_missing boolean; v_count integer;
 v_retry public.direct_dispatch_requests%rowtype;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if u is null or v_role is null or v_role not in ('Admin Total','Admin','Bodega') then
  raise exception 'No autorizado para emitir guías directas' using errcode='42501';
 end if;
 if p_request_id is null or p_survey_id is null or jsonb_typeof(p_lines) is distinct from 'array' then
  raise exception 'Confirma la preparación y sus materiales';
 end if;
 if jsonb_array_length(p_lines) not between 1 and 500
    or exists(select 1 from jsonb_array_elements(p_lines) e where
       jsonb_typeof(e->'material_id') is distinct from 'string'
       or coalesce(e->>'material_id','') !~ '^[0-9a-fA-F-]{36}$'
       or jsonb_typeof(e->'quantity') is distinct from 'number') then raise exception 'Materiales inválidos';end if;
 select jsonb_agg(jsonb_build_object('material_id',material,'quantity',qty) order by material) into v_lines
 from (select (e->>'material_id')::uuid as material,(e->>'quantity')::numeric as qty from jsonb_array_elements(p_lines) e) x;
 if jsonb_array_length(v_lines)<>(select count(distinct e->>'material_id') from jsonb_array_elements(v_lines) e)
  or exists(select 1 from jsonb_array_elements(v_lines) e where (e->>'quantity')::numeric<=0 or (e->>'quantity')::numeric<>trunc((e->>'quantity')::numeric))
 then raise exception 'Usa cantidades completas positivas y materiales sin duplicar';end if;

 -- Match the lock order of the existing reservation and route motor.
 perform pg_advisory_xact_lock(726411030);
 select * into v_retry from public.direct_dispatch_requests where request_id=p_request_id;
 if found then
  if v_retry.actor_id<>u or v_retry.survey_id<>p_survey_id or v_retry.lines<>v_lines then
   raise exception 'Esta confirmación pertenece a otra preparación' using errcode='42501';
  end if;
  return v_retry.dispatch_id;
 end if;
 select s.installation_id,s.campaign_id into v_site,v_campaign
 from public.surveys s join public.campaigns c on c.id=s.campaign_id
 where s.id=p_survey_id and s.status='Confirmada' and c.status='Abierta' for update of s,c;
 if not found then raise exception 'El requerimiento no pertenece a una campaña abierta y confirmada';end if;
 if split_part(coalesce(p_observations,''),' · ',1) <> 'CAMPAÑA:'||v_campaign::text
 or not (string_to_array(coalesce(p_observations,''),' · ') @> array['PREPARACIÓN FÍSICA CONFIRMADA','GUÍA DIRECTA DE CAMPAÑA']) then
  raise exception 'Debes confirmar físicamente una preparación de esta campaña';
 end if;

 -- Compare every confirmed line, including materials omitted by the client.
 -- Only quantities truly delivered, or already committed in a valid guide, reduce the new issue.
 with need as (
  select material_id,sum(shortage_qty) as qty from public.survey_lines
  where survey_id=p_survey_id and shortage_qty>0 group by material_id
 ), covered as (
  select l.material_id,sum(case
   when d.status in ('Entregado','Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado') then least(l.required_qty,coalesce(l.delivered_qty,0)+coalesce(l.replacement_cancelled_qty,0))
   else l.required_qty end) as qty
  from public.dispatches d join public.dispatch_lines l on l.dispatch_id=d.id
  where d.installation_id=v_site and d.status<>'Anulado'
   and (d.campaign_id=v_campaign or (d.campaign_id is null and position('CAMPAÑA:'||v_campaign::text in coalesce(d.observations,''))>0))
  group by l.material_id
 ), pending as (
  select n.material_id,greatest(n.qty-coalesce(c.qty,0),0) qty from need n left join covered c using(material_id)
 ), proposed as (
  select (e->>'material_id')::uuid material_id,(e->>'quantity')::numeric qty from jsonb_array_elements(v_lines) e
 )
 select exists(select 1 from pending n full join proposed p using(material_id) where coalesce(n.qty,0)<>coalesce(p.qty,0)) into v_missing;
 if v_missing then raise exception 'Preparación incompleta o desactualizada: la instalación sigue pendiente de abastecimiento';end if;

 v_id:=public.create_dispatch_reserved_v1(v_site,v_lines,p_observations);
 -- Reservation guards above already checked free stock (physical minus competing reservations).
 -- Convert just these new lines into dispatch movements in the same transaction. A constraint,
 -- trigger, or movement failure rolls back the guide itself.
 insert into public.inventory_movements(material_id,dispatch_line_id,movement_type,quantity,signed_quantity,created_by,observation)
 select l.material_id,l.id,'dispatch',l.required_qty,-l.required_qty,u,'Salida por guía directa · '||v_id
 from public.dispatch_lines l where l.dispatch_id=v_id;
 get diagnostics v_count=row_count;
 if v_count<>jsonb_array_length(v_lines) then raise exception 'La salida no concilia con las líneas de la guía';end if;
 update public.dispatches set status='En tránsito',dispatched_at=now(),updated_at=now() where id=v_id;
 insert into public.direct_dispatch_requests(request_id,actor_id,survey_id,dispatch_id,lines) values(p_request_id,u,p_survey_id,v_id,v_lines);
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data)
 values(u,'Despachos','Registró salida por guía directa','dispatches',v_id,jsonb_build_object('survey_id',p_survey_id,'lines',v_lines));
 return v_id;
end $$;

revoke all on function public.issue_direct_campaign_dispatch_v1(uuid,uuid,jsonb,text) from public,anon;
grant execute on function public.issue_direct_campaign_dispatch_v1(uuid,uuid,jsonb,text) to authenticated;

commit;
