begin;
-- Private, transaction-local authorization; no public write grants or caller-set flag.
create table alemsi_campaign_completion.operational_close_authorizations(campaign_id uuid not null, transaction_id bigint not null, primary key(campaign_id,transaction_id));
revoke all on alemsi_campaign_completion.operational_close_authorizations from public,anon,authenticated;
create or replace function alemsi_campaign_completion.try_close_direct_issued(p_campaign uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v_role text;
begin
 if p_campaign is null then return false;end if;
 if u is not null then select role into v_role from public.user_profiles where id=u and active;
  if v_role is null or v_role not in ('Admin Total','Gerencia','Admin','Bodega') then return false;end if;
 end if;
 if not pg_try_advisory_xact_lock(726411030) then return false;end if;
 perform 1 from public.campaigns where id=p_campaign and status='Abierta' for update nowait;
 if not found then return false;end if;
 perform 1 from public.campaign_installations where campaign_id=p_campaign for update nowait;
 if not found or exists(select 1 from public.campaign_installations i where i.campaign_id=p_campaign and
 (i.status is distinct from 'Completada' or (select count(*) from public.surveys s where s.campaign_id=p_campaign and s.installation_id=i.installation_id and s.status='Confirmada' and s.confirmed_at is not null)<>1)) then return false;end if;
 perform 1 from public.surveys where campaign_id=p_campaign for update nowait;
 perform 1 from public.survey_lines l join public.surveys s on s.id=l.survey_id where s.campaign_id=p_campaign for update of l nowait;
 if exists(select 1 from public.surveys s where s.campaign_id=p_campaign and (s.status is distinct from 'Confirmada' or s.confirmed_at is null or not exists(select 1 from public.survey_lines l where l.survey_id=s.id))) then return false;end if;
 perform 1 from public.dispatches d where d.campaign_id=p_campaign and d.status<>'Anulado' for update nowait;
 if not found or not exists(select 1 from public.dispatches d join public.direct_dispatch_requests q on q.dispatch_id=d.id where d.campaign_id=p_campaign and d.status<>'Anulado') then return false;end if;
 -- Unreceived guides must be direct, actually dispatched, and free of an active route.
 if exists(select 1 from public.dispatches d where d.campaign_id=p_campaign and d.status<>'Anulado' and not (
  (d.status='En tránsito' and d.dispatched_at is not null and d.delivered_at is null and exists(select 1 from public.direct_dispatch_requests q where q.dispatch_id=d.id)
   and not exists(select 1 from public.delivery_route_dispatches x join public.delivery_routes r on r.id=x.route_id where x.dispatch_id=d.id and r.status<>'Anulada'))
  or (d.status in ('Entregado conforme','Entrega con observaciones','Entrega parcial regularizada','Entregado') and d.delivered_at is not null and
    (nullif(btrim(d.recipient_signature),'') is not null or position('RECEPCION SIN FIRMA DIGITAL' in coalesce(d.observations,''))>0))
 )) then return false;end if;
 perform 1 from public.dispatch_lines l join public.dispatches d on d.id=l.dispatch_id where d.campaign_id=p_campaign and d.status<>'Anulado' for update of l nowait;
 if exists(select 1 from public.dispatches d where d.campaign_id=p_campaign and d.status<>'Anulado' and not exists(select 1 from public.dispatch_lines l where l.dispatch_id=d.id)) then return false;end if;
 if exists(select 1 from public.dispatch_lines l join public.dispatches d on d.id=l.dispatch_id where d.campaign_id=p_campaign and d.status<>'Anulado' and (
 l.required_qty is null or l.required_qty<=0 or
 (d.status='En tránsito' and ((select count(*) from public.inventory_movements m where m.dispatch_line_id=l.id and m.movement_type='dispatch')<>1 or not exists(select 1 from public.inventory_movements m where m.dispatch_line_id=l.id and m.movement_type='dispatch' and m.signed_quantity=-l.required_qty)))
 or (d.status<>'En tránsito' and (coalesce(l.pending_qty,-1)<>0 or l.delivered_qty is null or l.delivered_qty<0 or l.delivered_qty>l.required_qty or coalesce(l.replacement_cancelled_qty,0)<0))
 )) then return false;end if;
 if exists(with need as (select s.installation_id,l.material_id,sum(l.shortage_qty) qty from public.surveys s join public.survey_lines l on l.survey_id=s.id where s.campaign_id=p_campaign group by s.installation_id,l.material_id),
 covered as (select d.installation_id,l.material_id,sum(case when d.status='En tránsito' then l.required_qty else least(l.required_qty,coalesce(l.delivered_qty,0)+coalesce(l.replacement_cancelled_qty,0)) end) qty from public.dispatches d join public.dispatch_lines l on l.dispatch_id=d.id where d.campaign_id=p_campaign and d.status<>'Anulado' group by d.installation_id,l.material_id)
 select 1 from need n left join covered c using(installation_id,material_id) where n.qty is null or n.qty<0 or coalesce(c.qty,0)<n.qty) then return false;end if;
 perform 1 from public.supply_runs where campaign_id=p_campaign for update nowait;
 perform 1 from public.purchase_orders o join public.supply_runs s on s.id=o.supply_run_id where s.campaign_id=p_campaign for update of o nowait;
 if exists(select 1 from public.purchase_orders o join public.supply_runs s on s.id=o.supply_run_id where s.campaign_id=p_campaign and coalesce(o.order_type,'')<>'Cotización' and coalesce(o.status,'')!~*'(cerrad|recepcionad|finalizad|anulad|cancelad)') then return false;end if;
 insert into alemsi_campaign_completion.operational_close_authorizations(campaign_id,transaction_id) values(p_campaign,txid_current()) on conflict do nothing;
 update public.campaigns set status='Cerrada',closed_at=now(),operational_closed_at=now() where id=p_campaign and status='Abierta';
 if not found then delete from alemsi_campaign_completion.operational_close_authorizations where campaign_id=p_campaign and transaction_id=txid_current();return false;end if;
 delete from alemsi_campaign_completion.operational_close_authorizations where campaign_id=p_campaign and transaction_id=txid_current();
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,old_data,new_data,observation) values(u,case when u is null then 'Sistema - cierre operativo autorizado' end,'Campañas','Cierre operativo por guías emitidas','campaigns',p_campaign,jsonb_build_object('status','Abierta'),jsonb_build_object('status','Cerrada','closure_kind','Guías emitidas'),'Todas las necesidades cubiertas y salidas verificadas; no declara recepción física ni firma.');
 return true;
 exception when lock_not_available then return false;
end $$;
revoke all on function alemsi_campaign_completion.try_close_direct_issued(uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.validate_campaign_close()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare missing_lines bigint; missing_units numeric; pending_guides bigint;
begin
 if new.status='Cerrada' and old.status is distinct from new.status then
  perform pg_advisory_xact_lock(726411030);
  -- Only the private, transaction-scoped validated direct-issue workflow grants this exception.
  if new.operational_closed_at is not null and exists(select 1 from alemsi_campaign_completion.operational_close_authorizations a where a.campaign_id=new.id and a.transaction_id=txid_current()) then return new;end if;
  if not exists(select 1 from public.campaign_installations ci where ci.campaign_id=new.id) then raise exception 'Campaña sin instalaciones';end if;
  if exists(select 1 from public.campaign_installations ci where ci.campaign_id=new.id and ci.status<>'Completada' and nullif(btrim(ci.justification),'') is null) then raise exception 'Instalaciones pendientes sin justificación';end if;
  if exists(select 1 from public.campaign_installations ci where ci.campaign_id=new.id and ci.status='Completada' and not exists(select 1 from public.surveys s where s.campaign_id=new.id and s.installation_id=ci.installation_id)) then raise exception 'Instalación sin requerimiento';end if;
  select count(*) into pending_guides from public.dispatches d where (d.campaign_id=new.id or (d.campaign_id is null and position('CAMPAÑA:'||new.id::text in coalesce(d.observations,''))>0)) and d.status not in ('Anulado','Entregado','Entregado conforme','Entrega con observaciones','Entrega parcial regularizada','Rechazado/No entregado');
  with delivered as (select d.installation_id,l.material_id,sum(least(l.required_qty,l.delivered_qty+l.replacement_cancelled_qty)) qty from public.dispatches d join public.dispatch_lines l on l.dispatch_id=d.id where (d.campaign_id=new.id or (d.campaign_id is null and position('CAMPAÑA:'||new.id::text in coalesce(d.observations,''))>0)) and d.status in ('Entregado','Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado') group by d.installation_id,l.material_id),
  need as (select s.installation_id,l.material_id,sum(l.shortage_qty) qty from public.surveys s join public.survey_lines l on l.survey_id=s.id where s.campaign_id=new.id group by s.installation_id,l.material_id),
  missing as (select greatest(n.qty-coalesce(d.qty,0),0) qty from need n left join delivered d using(installation_id,material_id))
  select count(*) filter(where qty>0),coalesce(sum(qty),0) into missing_lines,missing_units from missing;
  if missing_lines>0 or pending_guides>0 then raise exception 'No se puede cerrar: % líneas de necesidad pendientes (% unidades), % guías sin cierre físico',missing_lines,missing_units,pending_guides;end if;
 end if;
 return new;
end $function$;
commit;
