begin;
-- Close only when every requirement and physical delivery is demonstrably settled.
create schema if not exists alemsi_campaign_completion;
revoke all on schema alemsi_campaign_completion from public,anon,authenticated;
create function alemsi_campaign_completion.try_close(p_campaign uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v_actor text;
begin
 if p_campaign is null or u is null then return false;end if;
 select role into v_actor from public.user_profiles where id=u and active;
 if v_actor is null or v_actor not in ('Admin Total','Gerencia','Admin','Bodega','Supervisora','Finanzas') then return false;end if;
 if not pg_try_advisory_xact_lock(726411030) then return false;end if;
 perform 1 from public.campaigns where id=p_campaign and status='Abierta' for update nowait;
 if not found then return false;end if;
 perform 1 from public.campaign_installations where campaign_id=p_campaign for update nowait;
 if not found then return false;end if;
 if exists(select 1 from public.campaign_installations i where i.campaign_id=p_campaign and (i.status is distinct from 'Completada' or (select count(*) from public.surveys s where s.campaign_id=p_campaign and s.installation_id=i.installation_id and s.status='Confirmada' and s.confirmed_at is not null)<>1)) then return false;end if;
 perform 1 from public.surveys where campaign_id=p_campaign for update nowait;
 perform 1 from public.survey_lines l join public.surveys s on s.id=l.survey_id where s.campaign_id=p_campaign for update of l nowait;
 if exists(select 1 from public.surveys s where s.campaign_id=p_campaign and (s.status is distinct from 'Confirmada' or s.confirmed_at is null or not exists(select 1 from public.survey_lines l where l.survey_id=s.id))) then return false;end if;
 perform 1 from public.dispatches d where d.status<>'Anulado' and (d.campaign_id=p_campaign or(d.campaign_id is null and position('CAMPAÑA:'||p_campaign::text in coalesce(d.observations,''))>0)) for update nowait;
 if not found then return false;end if;
 if v_actor in ('Supervisora','Finanzas') and not exists(select 1 from public.dispatches d where d.delivered_by=u and d.campaign_id=p_campaign and d.delivered_at is not null) then return false;end if;
 if exists(select 1 from public.dispatches d where d.status<>'Anulado' and (d.campaign_id=p_campaign or(d.campaign_id is null and position('CAMPAÑA:'||p_campaign::text in coalesce(d.observations,''))>0)) and (d.status not in ('Entregado conforme','Entrega con observaciones','Entrega parcial regularizada','Entregado') or d.delivered_at is null or (nullif(btrim(d.recipient_signature),'') is null and position('RECEPCION SIN FIRMA DIGITAL' in coalesce(d.observations,''))=0))) then return false;end if;
 perform 1 from public.dispatch_lines l join public.dispatches d on d.id=l.dispatch_id where d.status<>'Anulado' and (d.campaign_id=p_campaign or(d.campaign_id is null and position('CAMPAÑA:'||p_campaign::text in coalesce(d.observations,''))>0)) for update of l nowait;
 if exists(select 1 from public.dispatch_lines l join public.dispatches d on d.id=l.dispatch_id where d.status<>'Anulado' and (d.campaign_id=p_campaign or(d.campaign_id is null and position('CAMPAÑA:'||p_campaign::text in coalesce(d.observations,''))>0)) and (coalesce(l.pending_qty,-1)<>0 or l.delivered_qty is null or l.delivered_qty<0 or l.delivered_qty>l.required_qty or coalesce(l.replacement_cancelled_qty,0)<0)) then return false;end if;
 if exists(with need as (select s.installation_id,l.material_id,sum(l.shortage_qty) qty from public.surveys s join public.survey_lines l on l.survey_id=s.id where s.campaign_id=p_campaign group by s.installation_id,l.material_id),covered as (select d.installation_id,l.material_id,sum(least(l.required_qty,coalesce(l.delivered_qty,0)+coalesce(l.replacement_cancelled_qty,0))) qty from public.dispatches d join public.dispatch_lines l on l.dispatch_id=d.id where d.status<>'Anulado' and (d.campaign_id=p_campaign or(d.campaign_id is null and position('CAMPAÑA:'||p_campaign::text in coalesce(d.observations,''))>0)) group by d.installation_id,l.material_id) select 1 from need n left join covered c using(installation_id,material_id) where n.qty is null or n.qty<0 or coalesce(c.qty,0)<n.qty) then return false;end if;
 perform 1 from public.supply_runs where campaign_id=p_campaign for update nowait;
 perform 1 from public.purchase_orders o join public.supply_runs s on s.id=o.supply_run_id where s.campaign_id=p_campaign for update of o nowait;
 if exists(select 1 from public.purchase_orders o join public.supply_runs s on s.id=o.supply_run_id where s.campaign_id=p_campaign and coalesce(o.order_type,'')<>'Cotización' and coalesce(o.status,'')!~*'(cerrad|recepcionad|finalizad|anulad|cancelad)') then return false;end if;
 update public.campaigns set status='Cerrada',closed_at=now() where id=p_campaign and status='Abierta';
 if not found then return false;end if;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,old_data,new_data,observation) values(u,'Campañas','Cierre automático por entregas conformadas','campaigns',p_campaign,jsonb_build_object('status','Abierta'),jsonb_build_object('status','Cerrada'),'Sin necesidades pendientes, guías físicas abiertas ni órdenes de compra activas.');
 return true;
 exception when lock_not_available then return false;
end $$;
revoke all on function alemsi_campaign_completion.try_close(uuid) from public,anon,authenticated;
create function alemsi_campaign_completion.after_dispatch() returns trigger language plpgsql security definer set search_path='' as $$
declare id uuid;
begin
 if new.status in ('Entregado conforme','Entrega con observaciones','Entrega parcial regularizada','Entregado') and new.delivered_at is not null then
 id:=coalesce(new.campaign_id,substring(coalesce(new.observations,'') from 'CAMPAÑA:([0-9a-fA-F-]{36})')::uuid);
 perform alemsi_campaign_completion.try_close(id);
 end if;
 return new;
 exception when others then raise warning 'No se confirmó el cierre automático de campaña: %',sqlerrm;return new;
end $$;
revoke all on function alemsi_campaign_completion.after_dispatch() from public,anon,authenticated;
create trigger alemsi_close_campaign_after_dispatch after update of status,delivered_at on public.dispatches for each row execute function alemsi_campaign_completion.after_dispatch();
create function alemsi_campaign_completion.after_purchase() returns trigger language plpgsql security definer set search_path='' as $$
declare id uuid;
begin
 if coalesce(new.status,'')~*'(cerrad|recepcionad|finalizad|anulad|cancelad)' and new.supply_run_id is not null then
 select sr.campaign_id into id from public.supply_runs sr where sr.id=new.supply_run_id;
 perform alemsi_campaign_completion.try_close(id);
 end if;
 return new;
 exception when others then raise warning 'No se confirmó el cierre automático de campaña: %',sqlerrm;return new;
end $$;
revoke all on function alemsi_campaign_completion.after_purchase() from public,anon,authenticated;
create trigger alemsi_close_campaign_after_purchase after update of status on public.purchase_orders for each row execute function alemsi_campaign_completion.after_purchase();
-- Legacy completed records can be explicitly reconciled by a manager, with identical guards.
create function public.reconcile_completed_campaign_v1(p_campaign uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare r text;
begin select role into r from public.user_profiles where id=auth.uid() and active; if r is null or r not in ('Admin Total','Gerencia','Admin') then raise exception 'Sin permiso para reconciliar campaña' using errcode='42501';end if;return alemsi_campaign_completion.try_close(p_campaign);end $$;
revoke all on function public.reconcile_completed_campaign_v1(uuid) from public,anon;
grant execute on function public.reconcile_completed_campaign_v1(uuid) to authenticated;
commit;
