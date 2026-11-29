
-- Additive: existing campaigns and historical rows remain untouched.
-- Serialize assignment/reopening across every application path.
create or replace function public.alemsi_open_campaign_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(726411029);
 if tg_table_name='campaign_installations' then
  if exists(select 1 from public.campaigns c where c.id=new.campaign_id and c.status='Abierta')
   and exists(select 1 from public.campaign_installations ci join public.campaigns c on c.id=ci.campaign_id
      where ci.installation_id=new.installation_id and ci.campaign_id<>new.campaign_id and c.status='Abierta') then
   raise exception 'La instalación ya pertenece a otra campaña abierta';
  end if;
 else
  if new.status='Abierta' and old.status is distinct from new.status and exists(
   select 1 from public.campaign_installations a join public.campaign_installations b on b.installation_id=a.installation_id and b.campaign_id<>a.campaign_id
   join public.campaigns c on c.id=b.campaign_id where a.campaign_id=new.id and c.status='Abierta') then
    raise exception 'No se puede reabrir: una instalación pertenece a otra campaña abierta';
  end if;
 end if;
 return new;
end $$;
revoke all on function public.alemsi_open_campaign_guard() from public,anon,authenticated,service_role;
drop trigger if exists alemsi_guard_installation on public.campaign_installations;
create trigger alemsi_guard_installation before insert or update of installation_id,campaign_id on public.campaign_installations for each row execute function public.alemsi_open_campaign_guard();
drop trigger if exists alemsi_guard_reopen on public.campaigns;
create trigger alemsi_guard_reopen before update of status on public.campaigns for each row execute function public.alemsi_open_campaign_guard();

-- One survey header + lines per installation. A draft is a frozen plan, not
-- a physical count. Direct requests enter the same confirmed-needs pipeline.
create or replace function public.create_monthly_campaign_v1(p_label jsonb,p_installations uuid[])
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_user uuid:=auth.uid(); v_campaign uuid; v_contract uuid; v_months int; v_mode text; v_site record; v_survey uuid; v_count int; v_net numeric; v_now timestamptz:=now(); v_label jsonb;
begin
 if v_user is null or not public.is_app_manager() then raise exception 'Sin autorización para programar campañas'; end if;
 if jsonb_typeof(p_label)<>'object' or coalesce(btrim(p_label->>'name'),'')='' then raise exception 'Nombre obligatorio'; end if;
 v_months:=(p_label->>'months')::int; v_mode:=p_label->>'mode';
 if v_months is null or v_months not between 1 and 24 or v_mode is null or v_mode not in ('direct','survey') then raise exception 'Modalidad o duración inválida'; end if;
 if coalesce(cardinality(p_installations),0)=0 or cardinality(p_installations)>500 or cardinality(p_installations)<>(select count(distinct x) from unnest(p_installations) x) then raise exception 'Selección de instalaciones inválida'; end if;
 perform pg_catalog.pg_advisory_xact_lock(726411029);
 if (select count(*) from public.installations i join public.contracts c on c.id=i.contract_id where i.id=any(p_installations) and i.active and c.active)<>cardinality(p_installations) then raise exception 'Instalación o contrato inactivo'; end if;
 if exists(select 1 from public.campaign_installations ci join public.campaigns c on c.id=ci.campaign_id where ci.installation_id=any(p_installations) and c.status='Abierta') then raise exception 'Una instalación ya pertenece a otra campaña abierta'; end if;
 select case when count(distinct contract_id)=1 then (array_agg(distinct contract_id))[1] else null end into v_contract from public.installations where id=any(p_installations);
 v_label:=p_label||jsonb_build_object('quantityBasis','monthly','periodicity',case v_months when 1 then 'Mensual' when 2 then 'Bimensual' when 3 then 'Trimestral' when 4 then 'Cuatrimestral' when 6 then 'Semestral' else v_months||' meses' end);
 insert into public.campaigns(contract_id,label,status,created_by) values(v_contract,v_label::text,'Abierta',v_user) returning id into v_campaign;
 for v_site in select id,contract_id from public.installations where id=any(p_installations) order by id loop
  insert into public.campaign_installations(campaign_id,installation_id,status,completed_at,supervisor_id)
   values(v_campaign,v_site.id,case when v_mode='direct' then 'Completada' else 'Pendiente' end,case when v_mode='direct' then v_now else null end,case when v_mode='direct' then v_user else null end);
  insert into public.surveys(campaign_id,installation_id,supervisor_id,status,logistics_note,confirmed_at)
   values(v_campaign,v_site.id,v_user,case when v_mode='direct' then 'Confirmada' else 'Borrador' end,
    case when v_mode='direct' then 'REQUERIMIENTO_DIRECTO: sin conteo físico; remanente cero supuesto' else 'PLANIFICACION_MENSUAL: sin conteo físico confirmado' end,
    case when v_mode='direct' then v_now else null end) returning id into v_survey;
  -- Resolve overrides BEFORE testing authorization; zero/exclusion wins over general.
  with effective as (
    select distinct on (cm.material_id) cm.material_id,cm.authorized_qty,cm.authorized,cm.coverage_status,m.current_net_price,m.active
    from public.contract_materials cm join public.materials m on m.id=cm.material_id
    where cm.contract_id=v_site.contract_id and (cm.installation_id is null or cm.installation_id=v_site.id)
    order by cm.material_id,(cm.installation_id is not null) desc,cm.updated_at desc nulls last,cm.id
  )
  insert into public.survey_lines(survey_id,material_id,authorized_qty,physical_remainder,shortage_qty,unit_net_price,line_net,observation)
   select v_survey,material_id,authorized_qty*v_months,0,authorized_qty*v_months,current_net_price,authorized_qty*v_months*current_net_price,
    case when v_mode='direct' then 'DIRECTO: no corresponde a conteo físico' else 'PROYECCION: pendiente de conteo físico' end
   from effective where authorized and active and authorized_qty>0 and coalesce(coverage_status,'included') not in ('client_provided','not_included');
  get diagnostics v_count=row_count;
  if v_count=0 then raise exception 'Instalación % sin materiales mensuales autorizados',v_site.id; end if;
  select sum(line_net) into v_net from public.survey_lines where survey_id=v_survey;
  update public.surveys set shortage_net=v_net where id=v_survey;
 end loop;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data)
  values(v_user,'Campañas','Programación mensual','campaigns',v_campaign,jsonb_build_object('months',v_months,'mode',v_mode,'installations',p_installations));
 return v_campaign;
end $$;
revoke all on function public.create_monthly_campaign_v1(jsonb,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.create_monthly_campaign_v1(jsonb,uuid[]) to authenticated;

-- Scoped SECURITY DEFINER is required because existing membership RLS only
-- grants managers UPDATE; supervisors and service-role token callers must
-- atomically complete only their authorized installation.
create or replace function public.confirm_monthly_requirement_v1(p_campaign uuid,p_installation uuid,p_lines jsonb,p_reason text default null,p_token_hash text default null,p_informed_by text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();v_role text;v_label jsonb;v_status text;v_member public.campaign_installations%rowtype;v_survey public.surveys%rowtype;v_line jsonb;v_qty numeric;v_id uuid;v_old jsonb;v_now timestamptz:=now();v_corrected boolean;v_token boolean:=p_token_hash is not null;
begin
 -- Same lock as campaign creation and reopening; lock campaign then member and survey.
 perform pg_catalog.pg_advisory_xact_lock(726411029);
 select label::jsonb,status into v_label,v_status from public.campaigns where id=p_campaign for update;
 if v_status is distinct from 'Abierta' or v_label->>'quantityBasis' is distinct from 'monthly' or v_label->>'mode' is distinct from 'survey' then raise exception 'Campaña no habilitada para levantamiento'; end if;
 select * into v_member from public.campaign_installations where campaign_id=p_campaign and installation_id=p_installation for update;
 if not found then raise exception 'Instalación fuera de campaña'; end if;
 if v_token then
  if auth.role() is distinct from 'service_role' or v_member.survey_token_hash is distinct from p_token_hash or v_member.survey_token_used_at is not null or v_member.survey_token_expires_at is null or v_member.survey_token_expires_at<=v_now or v_member.status='Completada' or length(coalesce(btrim(p_informed_by),'')) not between 3 and 120 then raise exception 'Acceso temporal inválido'; end if;
 else
  select role into v_role from public.user_profiles where id=v_user and active;
  if v_user is null or v_role is null or (v_role not in ('Admin Total','Admin','Gerencia') and not(v_role='Supervisora' and exists(select 1 from public.user_installation_access where user_id=v_user and installation_id=p_installation and active and can_survey))) then raise exception 'No autorizado para esta instalación'; end if;
 end if;
 select * into v_survey from public.surveys where campaign_id=p_campaign and installation_id=p_installation for update;
 if not found then raise exception 'No existe programación congelada'; end if;
 v_corrected:=v_survey.status='Confirmada';
 if v_corrected then
  if v_token or nullif(btrim(p_reason),'') is null then raise exception 'La corrección requiere justificación'; end if;
  if exists(select 1 from public.supply_allocations a join public.survey_lines l on l.id=a.survey_line_id where l.survey_id=v_survey.id)
   or exists(select 1 from public.dispatches d where d.installation_id=p_installation and d.status<>'Anulado' and (d.campaign_id=p_campaign or (d.campaign_id is null and position('CAMPAÑA:'||p_campaign::text in coalesce(d.observations,''))>0))) then
   raise exception 'El requerimiento tiene documentos asociados; debe regularizarse, no sobrescribirse';
  end if;
 end if;
 if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines)<>(select count(*) from public.survey_lines where survey_id=v_survey.id)
 or jsonb_array_length(p_lines)<>(select count(distinct x->>'material_id') from jsonb_array_elements(p_lines) x) then raise exception 'El conteo no coincide con la programación'; end if;
 select jsonb_agg(to_jsonb(l)) into v_old from public.survey_lines l where l.survey_id=v_survey.id;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  if jsonb_typeof(v_line->'physical_remainder') is distinct from 'number' then raise exception 'Cantidad física inválida'; end if;
  v_id:=(v_line->>'material_id')::uuid;v_qty:=(v_line->>'physical_remainder')::numeric;
  if v_qty<0 then raise exception 'Cantidad física inválida';end if;
  update public.survey_lines set physical_remainder=v_qty,shortage_qty=greatest(authorized_qty-v_qty,0),line_net=greatest(authorized_qty-v_qty,0)*unit_net_price,observation='LEVANTAMIENTO: remanente físico confirmado'
   where survey_id=v_survey.id and material_id=v_id;
  if not found then raise exception 'Material fuera de programación'; end if;
 end loop;
 update public.surveys set status='Confirmada',confirmed_at=v_now,supervisor_id=v_user,logistics_note='LEVANTAMIENTO: programación congelada',shortage_net=(select sum(line_net) from public.survey_lines where survey_id=v_survey.id) where id=v_survey.id;
 update public.campaign_installations set status='Completada',completed_at=v_now,supervisor_id=coalesce(v_user,supervisor_id),survey_token_used_at=case when v_token then v_now else survey_token_used_at end where campaign_id=p_campaign and installation_id=p_installation;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,old_data,new_data,observation)
  values(v_user,p_informed_by,'Levantamientos',case when v_corrected then 'Corregir conteo confirmado' else 'Confirmar levantamiento' end,'surveys',v_survey.id,v_old,(select jsonb_agg(to_jsonb(l)) from public.survey_lines l where l.survey_id=v_survey.id),p_reason);
 return v_corrected;
end $$;
revoke all on function public.confirm_monthly_requirement_v1(uuid,uuid,jsonb,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.confirm_monthly_requirement_v1(uuid,uuid,jsonb,text,text,text) to authenticated,service_role;
