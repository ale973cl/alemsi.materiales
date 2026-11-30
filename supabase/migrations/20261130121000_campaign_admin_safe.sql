
-- Single guarded administration path, reusing the canonical synchronization RPC.
create or replace function public.edit_uncommitted_campaign_v1(p_campaign uuid,p_name text default null,p_months integer default null,p_reopen boolean default false,p_reason text default 'Actualizar programación')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.campaigns%rowtype;l jsonb;m integer;r jsonb;u uuid:=auth.uid();v_role text;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null or v_role not in ('Admin Total','Admin','Gerencia') then raise exception 'No autorizado para editar campañas';end if;
 if nullif(btrim(p_reason),'') is null then raise exception 'Motivo obligatorio';end if;
 perform pg_catalog.pg_advisory_xact_lock(726411029);
 perform pg_catalog.pg_advisory_xact_lock(726411030);
 select * into c from public.campaigns where id=p_campaign for update;
 if not found then raise exception 'Campaña no encontrada';end if;
 if c.status<>'Abierta' and not(p_reopen and c.status='Cerrada') then raise exception 'Reapertura explícita requerida';end if;
 if exists(select 1 from public.supply_runs where campaign_id=p_campaign)
 or exists(select 1 from public.dispatches where campaign_id=p_campaign or position('CAMPAÑA:'||p_campaign::text in coalesce(observations,''))>0)
 or exists(select 1 from public.supply_allocations a join public.survey_lines x on x.id=a.survey_line_id join public.surveys s on s.id=x.survey_id where s.campaign_id=p_campaign)
 or exists(select 1 from public.local_purchase_requests p join public.surveys s on s.id=p.survey_id where s.campaign_id=p_campaign) then raise exception 'Campaña con abastecimiento o guías: conserva su historial';end if;
 begin l:=c.label::jsonb;exception when others then raise exception 'Campaña anterior sin programación mensual';end;
 if l->>'quantityBasis' is distinct from 'monthly' then raise exception 'Campaña anterior sin programación mensual';end if;
 m:=coalesce(p_months,(l->>'months')::int);
 if m is null or m not between 1 and 24 then raise exception 'Duración inválida';end if;
 if p_name is not null and (nullif(btrim(p_name),'') is null or length(p_name)>180) then raise exception 'Nombre inválido';end if;
 if l->>'mode'='survey' and exists(select 1 from public.surveys where campaign_id=p_campaign and status='Confirmada') then raise exception 'La campaña tiene un levantamiento confirmado; no se puede recalcular de forma global';end if;
 if exists(select 1 from public.campaign_installations a join public.installations i on i.id=a.installation_id join public.contracts k on k.id=i.contract_id where a.campaign_id=p_campaign and (not i.active or not k.active)) then raise exception 'Existe una instalación o contrato inactivo';end if;
 l:=l||jsonb_build_object('name',coalesce(p_name,l->>'name'),'months',m,'periodicity',case m when 1 then 'Mensual' when 2 then 'Bimensual' when 3 then 'Trimestral' when 4 then 'Cuatrimestral' when 6 then 'Semestral' else m||' meses' end);
 update public.campaigns set label=l::text,status='Abierta',closed_at=null where id=p_campaign;
 r:=public.sync_monthly_campaign_plan_v1(null,p_campaign);
 if (r->>'blocked')::int>0 or (r->>'legacy')::int>0 or ((r->>'updated')::int+(r->>'unchanged')::int)=0 then raise exception 'No se puede recalcular toda la campaña: existen instalaciones protegidas o sin materiales';end if;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,old_data,new_data,observation)
 values(u,'Campañas',case when c.status='Cerrada' then 'Reabrir campaña' else 'Editar campaña' end,'campaigns',p_campaign,to_jsonb(c),l||r,p_reason);
 return r;
end $$;
revoke all on function public.edit_uncommitted_campaign_v1(uuid,text,integer,boolean,text) from public,anon,authenticated,service_role;
grant execute on function public.edit_uncommitted_campaign_v1(uuid,text,integer,boolean,text) to authenticated;

create or replace function public.delete_uncommitted_campaign_v1(p_campaign uuid,p_confirmation text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.user_profiles where id=auth.uid() and active and role in ('Admin Total','Gerencia')) then raise exception 'No autorizado para eliminar campañas';end if;
 if p_confirmation is distinct from 'ELIMINAR' then raise exception 'Confirmación inválida';end if;
 perform pg_catalog.pg_advisory_xact_lock(726411029);
 perform pg_catalog.pg_advisory_xact_lock(726411030);
 perform 1 from public.campaigns where id=p_campaign for update;
 if not found then raise exception 'Campaña no encontrada';end if;
 if exists(select 1 from public.supply_runs where campaign_id=p_campaign)
 or exists(select 1 from public.dispatches where campaign_id=p_campaign or position('CAMPAÑA:'||p_campaign::text in coalesce(observations,''))>0)
 or exists(select 1 from public.supply_allocations a join public.survey_lines x on x.id=a.survey_line_id join public.surveys s on s.id=x.survey_id where s.campaign_id=p_campaign)
 or exists(select 1 from public.local_purchase_requests p join public.surveys s on s.id=p.survey_id where s.campaign_id=p_campaign) then raise exception 'Campaña con movimientos relacionados: conserva su historial';end if;
 perform public.delete_campaign_admin(p_campaign,p_confirmation);
end $$;
revoke all on function public.delete_uncommitted_campaign_v1(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.delete_uncommitted_campaign_v1(uuid,text) to authenticated;
