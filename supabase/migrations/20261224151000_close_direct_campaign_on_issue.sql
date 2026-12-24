begin;
alter table public.campaigns add column if not exists operational_closed_at timestamptz;
-- Direct guides with verifiable stock movement complete operational supply.
-- Actual delivery remains independent: never set delivered_at or received quantities at issuance.
create function alemsi_campaign_completion.try_close_direct_issued(p_campaign uuid) returns boolean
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
 update public.campaigns set status='Cerrada',closed_at=now(),operational_closed_at=now() where id=p_campaign and status='Abierta';
 if not found then return false;end if;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,old_data,new_data,observation) values(u,case when u is null then 'Sistema - cierre operativo autorizado' end,'Campañas','Cierre operativo por guías emitidas','campaigns',p_campaign,jsonb_build_object('status','Abierta'),jsonb_build_object('status','Cerrada','closure_kind','Guías emitidas'),'Todas las necesidades cubiertas y salidas verificadas; no declara recepción física ni firma.');
 return true;
 exception when lock_not_available then return false;
end $$;
revoke all on function alemsi_campaign_completion.try_close_direct_issued(uuid) from public,anon,authenticated;
create function alemsi_campaign_completion.after_direct_issue() returns trigger language plpgsql security definer set search_path='' as $$
declare cid uuid;begin
 select campaign_id into cid from public.surveys where id=new.survey_id;
 perform alemsi_campaign_completion.try_close_direct_issued(cid);return new;
 exception when others then raise warning 'No se confirmó cierre operativo de campaña: %',sqlerrm;return new;
end $$;
revoke all on function alemsi_campaign_completion.after_direct_issue() from public,anon,authenticated;
create trigger alemsi_close_campaign_on_direct_issue after insert on public.direct_dispatch_requests for each row execute function alemsi_campaign_completion.after_direct_issue();
create or replace function alemsi_campaign_completion.after_purchase() returns trigger language plpgsql security definer set search_path='' as $$
declare cid uuid;begin
 if coalesce(new.status,'')~*'(cerrad|recepcionad|finalizad|anulad|cancelad)' and new.supply_run_id is not null then
 select campaign_id into cid from public.supply_runs where id=new.supply_run_id;
 if not alemsi_campaign_completion.try_close(cid) then perform alemsi_campaign_completion.try_close_direct_issued(cid);end if;
 end if;return new;
 exception when others then raise warning 'No se confirmó cierre automático de campaña: %',sqlerrm;return new;
end $$;
create function public.reconcile_direct_issued_campaign_v1(p_campaign uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare r text;begin select role into r from public.user_profiles where id=auth.uid() and active;if r is null or r not in ('Admin Total','Gerencia','Admin','Bodega') then raise exception 'No autorizado para cierre operativo';end if;return alemsi_campaign_completion.try_close_direct_issued(p_campaign);end $$;
revoke all on function public.reconcile_direct_issued_campaign_v1(uuid) from public,anon;
grant execute on function public.reconcile_direct_issued_campaign_v1(uuid) to authenticated;
create function alemsi_campaign_completion.clear_operational_close() returns trigger language plpgsql set search_path='' as $$
begin if new.status='Abierta' then new.operational_closed_at:=null;end if;return new;end $$;
create trigger alemsi_clear_operational_close before update of status on public.campaigns for each row execute function alemsi_campaign_completion.clear_operational_close();
create or replace function public.can_access_dispatch_paper_v1(p_path text) returns boolean
language sql stable security invoker set search_path to ''
as $$
 select auth.uid() is not null
 and exists(select 1 from public.user_profiles p where p.id=auth.uid() and p.active and p.role in ('Admin Total','Gerencia','Admin','Bodega'))
 and exists(
  select 1 from public.dispatches d where d.id::text||'/signed.pdf'=p_path
   and d.recipient_signature is null and (
     (d.delivered_at is not null and d.status in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada') and 'RECEPCION SIN FIRMA DIGITAL'=any(regexp_split_to_array(coalesce(d.observations,''),'\s*·\s*')))
     or (d.status='En tránsito' and d.dispatched_at is not null and d.delivered_at is null and 'GUÍA DIRECTA DE CAMPAÑA'=any(regexp_split_to_array(coalesce(d.observations,''),'\s*·\s*')) and 'PREPARACIÓN FÍSICA CONFIRMADA'=any(regexp_split_to_array(coalesce(d.observations,''),'\s*·\s*')) and exists(select 1 from public.campaigns c where c.id=d.campaign_id and c.status='Cerrada' and c.operational_closed_at is not null))
   )
 );
$$;

commit;
