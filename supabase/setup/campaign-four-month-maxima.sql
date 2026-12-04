-- ALEMSI: preserve explicitly period-based commercial quantities in campaign planning.
-- Legacy rows with no span are still monthly. No data changes or automatic imports.
-- COMPATIBILITY CANDIDATE: only apply after approved target preflight and PostgreSQL tests.
-- Legacy clients omit coverageStartMonth; only monthly/NULL maxima may be used on that path.
begin;
alter table public.contract_materials
 add column if not exists campaign_quantity_span_months smallint
 check (campaign_quantity_span_months between 1 and 24);
comment on column public.contract_materials.campaign_quantity_span_months is 'NULL or 1: monthly maximum. 2–24: exact whole-period maximum for this many months.';
create or replace function public.alemsi_campaign_authorized_qty(p_qty numeric,p_span smallint,p_months integer,p_coverage_start date)
returns numeric language plpgsql immutable set search_path to ''
as $qty$
begin
 if p_span is null or p_span=1 then return p_qty*p_months; end if;
 if p_coverage_start is null then
  raise exception 'Este máximo tiene vigencia explícita; selecciona el mes de inicio de cobertura' using errcode='22023';
 end if;
 if p_span<>p_months then
  raise exception 'El máximo de % meses no se puede aplicar a una campaña de % meses sin una configuración autorizada para ese período',p_span,p_months using errcode='22023';
 end if;
 return p_qty;
end
$qty$;
revoke all on function public.alemsi_campaign_authorized_qty(numeric,smallint,integer,date) from public, anon;
grant execute on function public.alemsi_campaign_authorized_qty(numeric,smallint,integer,date) to authenticated, service_role;

create or replace function public.alemsi_campaign_coverage_start(p_label jsonb)
returns date language plpgsql immutable set search_path to ''
as $period$
declare m text:=p_label->>'coverageStartMonth';
begin
 if m is null or m !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then return null; end if;
 if left(m,4)::integer not between 2000 and 2099 then return null; end if;
 return (m||'-01')::date;
end
$period$;
create or replace function public.alemsi_campaign_has_delivered_overlap(p_site uuid,p_from date,p_months integer,p_exclude uuid)
returns boolean language sql stable set search_path to ''
as $overlap$
 select exists(
  select 1 from public.historical_material_records h
  join public.historical_periods p on p.id=h.period_id and p.active
  where h.installation_id=p_site and h.quantity>0
    and h.source_status in ('entregado_respaldo_historico','entregado_unidad_por_confirmar')
    and p.start_date<(p_from+pg_catalog.make_interval(months=>p_months))::date and p.end_date>=p_from
 )
 or exists(
  select 1 from public.dispatches d join public.campaigns c on c.id=d.campaign_id
  cross join lateral (select case when c.label is json object then c.label::jsonb else '{}'::jsonb end as info) z
  cross join lateral (select public.alemsi_campaign_coverage_start(z.info) as first_day,
    case when (z.info->>'months') ~ '^(0?[1-9]|1[0-9]|2[0-4])$' then (z.info->>'months')::integer end as span) w
  where d.installation_id=p_site and d.campaign_id is distinct from p_exclude
    and d.status in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada')
    and w.first_day<(p_from+pg_catalog.make_interval(months=>p_months))::date
    and (w.first_day+pg_catalog.make_interval(months=>w.span))::date>p_from
    and exists(select 1 from public.dispatch_lines l where l.dispatch_id=d.id and l.delivered_qty>0)
 );
$overlap$;
revoke all on function public.alemsi_campaign_coverage_start(jsonb) from public, anon;
grant execute on function public.alemsi_campaign_coverage_start(jsonb) to authenticated, service_role;
revoke all on function public.alemsi_campaign_has_delivered_overlap(uuid,date,integer,uuid) from public, anon;
grant execute on function public.alemsi_campaign_has_delivered_overlap(uuid,date,integer,uuid) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_monthly_campaign_v1(p_label jsonb, p_installations uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid(); v_campaign uuid; v_contract uuid; v_months int; v_mode text; v_site record; v_survey uuid; v_count int; v_net numeric; v_now timestamptz:=now(); v_label jsonb; v_start date; v_blocked_site uuid;
begin
 if v_user is null or not public.is_app_manager() then raise exception 'Sin autorización para programar campañas'; end if;
 if jsonb_typeof(p_label)<>'object' or coalesce(btrim(p_label->>'name'),'')='' then raise exception 'Nombre obligatorio'; end if;
 v_months:=(p_label->>'months')::int; v_mode:=p_label->>'mode';
 if v_months is null or v_months not between 1 and 24 or v_mode is null or v_mode not in ('direct','survey') then raise exception 'Modalidad o duración inválida'; end if;
 v_start:=public.alemsi_campaign_coverage_start(p_label);
 if p_label ? 'coverageStartMonth' and v_start is null then
  raise exception 'Selecciona el mes de inicio de cobertura';
 end if;
 if coalesce(cardinality(p_installations),0)=0 or cardinality(p_installations)>500 or cardinality(p_installations)<>(select count(distinct x) from unnest(p_installations) x) then raise exception 'Selección de instalaciones inválida'; end if;
 perform pg_catalog.pg_advisory_xact_lock(726411029);
 if (select count(*) from public.installations i join public.contracts c on c.id=i.contract_id where i.id=any(p_installations) and i.active and c.active)<>cardinality(p_installations) then raise exception 'Instalación o contrato inactivo'; end if;
 if exists(select 1 from public.campaign_installations ci join public.campaigns c on c.id=ci.campaign_id where ci.installation_id=any(p_installations) and c.status='Abierta') then raise exception 'Una instalación ya pertenece a otra campaña abierta'; end if;
 select i.id into v_blocked_site from public.installations i where i.id=any(p_installations)
  and v_start is not null and public.alemsi_campaign_has_delivered_overlap(i.id,v_start,v_months,null) order by i.id limit 1;
 if found then raise exception 'Instalación % ya abastecida en todo o parte de los meses seleccionados. Revisa el período antes de repetir.',v_blocked_site; end if;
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
  if p_label->>'installationPeriodMatches'='true' and exists (
    select 1 from (select distinct on (cm.material_id) cm.campaign_quantity_span_months,cm.authorized,cm.authorized_qty,cm.coverage_status,m.active
     from public.contract_materials cm join public.materials m on m.id=cm.material_id
     where cm.contract_id=v_site.contract_id and (cm.installation_id is null or cm.installation_id=v_site.id)
     order by cm.material_id,(cm.installation_id is not null) desc,cm.updated_at desc nulls last,cm.id) e
    where e.authorized and e.active and e.authorized_qty>0 and coalesce(e.coverage_status,'included') not in ('client_provided','not_included')
      and e.campaign_quantity_span_months is distinct from v_months
  ) then raise exception 'Instalación % no coincide con la periodicidad de la campaña',v_site.id; end if;
  with effective as (
    select distinct on (cm.material_id) cm.material_id,cm.authorized_qty,cm.campaign_quantity_span_months,cm.authorized,cm.coverage_status,m.current_net_price,m.active
    from public.contract_materials cm join public.materials m on m.id=cm.material_id
    where cm.contract_id=v_site.contract_id and (cm.installation_id is null or cm.installation_id=v_site.id)
    order by cm.material_id,(cm.installation_id is not null) desc,cm.updated_at desc nulls last,cm.id
  )
  insert into public.survey_lines(survey_id,material_id,authorized_qty,physical_remainder,shortage_qty,unit_net_price,line_net,observation)
   select v_survey,material_id,public.alemsi_campaign_authorized_qty(authorized_qty,campaign_quantity_span_months,v_months,v_start),0,public.alemsi_campaign_authorized_qty(authorized_qty,campaign_quantity_span_months,v_months,v_start),current_net_price,public.alemsi_campaign_authorized_qty(authorized_qty,campaign_quantity_span_months,v_months,v_start)*current_net_price,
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
end $function$;
CREATE OR REPLACE FUNCTION public.sync_monthly_campaign_plan_v1(p_contract uuid DEFAULT NULL::uuid, p_campaign uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid();v record;v_label jsonb;v_months integer;v_mode text;v_start date;v_old jsonb;v_new jsonb;v_target jsonb;v_updated integer:=0;v_blocked integer:=0;v_legacy integer:=0;v_unchanged integer:=0;v_reasons jsonb:='[]'::jsonb;
begin
 if v_user is null or not public.is_app_manager() then raise exception 'Sin autorización para sincronizar campañas';end if;
 if (p_contract is null)=(p_campaign is null) then raise exception 'Selecciona un contrato o una campaña';end if;
 perform pg_catalog.pg_advisory_xact_lock(726411029);
 perform pg_catalog.pg_advisory_xact_lock(726411030);
 for v in
  select c.id campaign_id,c.label,i.id installation_id,i.contract_id,s.id survey_id,s.status survey_status,ci.status member_status
  from public.campaigns c join public.campaign_installations ci on ci.campaign_id=c.id
  join public.installations i on i.id=ci.installation_id
  left join public.surveys s on s.campaign_id=c.id and s.installation_id=i.id
  where c.status='Abierta' and (p_contract is null or i.contract_id=p_contract) and (p_campaign is null or c.id=p_campaign)
  order by c.id,i.id
 loop
  begin v_label:=v.label::jsonb;exception when invalid_text_representation then v_label:='{}'::jsonb;end;
  if v_label->>'quantityBasis' is distinct from 'monthly' then v_legacy:=v_legacy+1;continue;end if;
  v_mode:=v_label->>'mode';v_months:=(v_label->>'months')::int;
  if v_months is null or v_months not between 1 and 24 or v_mode is null or v_mode not in ('direct','survey') or v.survey_id is null then v_blocked:=v_blocked+1;continue;end if;
  v_start:=public.alemsi_campaign_coverage_start(v_label);
  if v_label ? 'coverageStartMonth' and v_start is null then
   v_blocked:=v_blocked+1;
   v_reasons:=v_reasons||jsonb_build_array(jsonb_build_object('campaign_id',v.campaign_id,'installation_id',v.installation_id,'reason','Selecciona el mes de inicio de cobertura'));
   continue;
  end if;
  if v_start is not null and public.alemsi_campaign_has_delivered_overlap(v.installation_id,v_start,v_months,v.campaign_id) then
   v_blocked:=v_blocked+1;
   v_reasons:=v_reasons||jsonb_build_array(jsonb_build_object('campaign_id',v.campaign_id,'installation_id',v.installation_id,'reason','Ya abastecida en el período'));
   continue;
  end if;
  perform 1 from public.campaigns where id=v.campaign_id and status='Abierta' for update;
  if not found then continue;end if;
  perform 1 from public.campaign_installations where campaign_id=v.campaign_id and installation_id=v.installation_id for update;
  perform 1 from public.surveys where id=v.survey_id for update;
  perform 1 from public.survey_lines where survey_id=v.survey_id order by id for update;
  select coalesce(jsonb_agg(to_jsonb(l) order by l.material_id),'[]'::jsonb) into v_old from public.survey_lines l where survey_id=v.survey_id;
  begin
  with effective as (
   select distinct on(cm.material_id) cm.material_id,cm.authorized_qty,cm.campaign_quantity_span_months,cm.authorized,cm.coverage_status,m.active,m.current_net_price
   from public.contract_materials cm join public.materials m on m.id=cm.material_id
   where cm.contract_id=v.contract_id and (cm.installation_id is null or cm.installation_id=v.installation_id)
   order by cm.material_id,(cm.installation_id is not null) desc,cm.updated_at desc nulls last,cm.id
  )
  select coalesce(jsonb_agg(jsonb_build_object('material_id',material_id,'qty',public.alemsi_campaign_authorized_qty(authorized_qty,campaign_quantity_span_months,v_months,v_start),'price',current_net_price) order by material_id),'[]'::jsonb) into v_target
  from effective where authorized and active and authorized_qty>0 and coalesce(coverage_status,'included') not in ('client_provided','not_included');
  exception when invalid_parameter_value then
   v_blocked:=v_blocked+1;
   v_reasons:=v_reasons||jsonb_build_array(jsonb_build_object('campaign_id',v.campaign_id,'installation_id',v.installation_id,'reason',SQLERRM));
   continue;
  end;
  if (select coalesce(jsonb_agg(jsonb_build_object('material_id',l.material_id,'qty',l.authorized_qty) order by l.material_id),'[]'::jsonb) from public.survey_lines l where l.survey_id=v.survey_id)
     = (select coalesce(jsonb_agg(x-'price' order by x->>'material_id'),'[]'::jsonb) from jsonb_array_elements(v_target) x)
  then v_unchanged:=v_unchanged+1;continue;end if;
  if jsonb_array_length(v_target)=0 or
   not ((v_mode='direct' and v.survey_status='Confirmada' and v.member_status='Completada') or (v_mode='survey' and v.survey_status='Borrador' and v.member_status in ('Pendiente','En proceso'))) or
   exists(select 1 from public.supply_allocations a join public.survey_lines l on l.id=a.survey_line_id where l.survey_id=v.survey_id) or
   exists(select 1 from public.local_purchase_requests r where r.survey_id=v.survey_id) or
   exists(select 1 from public.dispatches d where d.installation_id=v.installation_id and d.status<>'Anulado' and (d.campaign_id=v.campaign_id or (d.campaign_id is null and position('CAMPAÑA:'||v.campaign_id::text in coalesce(d.observations,''))>0)))
  then
   v_blocked:=v_blocked+1;v_reasons:=v_reasons||jsonb_build_array(jsonb_build_object('campaign_id',v.campaign_id,'installation_id',v.installation_id));continue;
  end if;
  -- Preserve the original reference price and ID of existing lines.
  update public.survey_lines l set authorized_qty=(x->>'qty')::numeric,shortage_qty=greatest((x->>'qty')::numeric-coalesce(l.physical_remainder,0),0),
   line_net=greatest((x->>'qty')::numeric-coalesce(l.physical_remainder,0),0)*l.unit_net_price
  from jsonb_array_elements(v_target) x where l.survey_id=v.survey_id and l.material_id=(x->>'material_id')::uuid;
  insert into public.survey_lines(survey_id,material_id,authorized_qty,physical_remainder,shortage_qty,unit_net_price,line_net,observation)
   select v.survey_id,(x->>'material_id')::uuid,(x->>'qty')::numeric,0,(x->>'qty')::numeric,(x->>'price')::numeric,(x->>'qty')::numeric*(x->>'price')::numeric,
    case when v_mode='direct' then 'DIRECTO: no corresponde a conteo físico' else 'PROYECCION: pendiente de conteo físico' end
   from jsonb_array_elements(v_target) x where not exists(select 1 from public.survey_lines l where l.survey_id=v.survey_id and l.material_id=(x->>'material_id')::uuid);
  delete from public.survey_lines l where l.survey_id=v.survey_id and not exists(select 1 from jsonb_array_elements(v_target) x where (x->>'material_id')::uuid=l.material_id);
  update public.surveys set shortage_net=(select coalesce(sum(line_net),0) from public.survey_lines where survey_id=v.survey_id) where id=v.survey_id;
  select jsonb_agg(to_jsonb(l) order by l.material_id) into v_new from public.survey_lines l where survey_id=v.survey_id;
  insert into public.activity_log(actor_id,module,action,entity_table,entity_id,old_data,new_data,observation)
  values(v_user,'Campañas','Actualizar programación desde matriz','surveys',v.survey_id,v_old,v_new,'Actualización de máximos mensuales antes de comprometer compras o entregas');
  v_updated:=v_updated+1;
 end loop;
 return jsonb_build_object('updated',v_updated,'blocked',v_blocked,'legacy',v_legacy,'unchanged',v_unchanged,'protected',v_reasons);
end $function$;

CREATE OR REPLACE FUNCTION public.save_client_profile_material_config(p_contract_id uuid, p_installation_id uuid, p_material_id uuid, p_assigned boolean, p_authorized_qty numeric DEFAULT 0, p_period_type text DEFAULT NULL::text, p_period_value integer DEFAULT NULL::integer, p_quantity_limit numeric DEFAULT NULL::numeric, p_net_amount_limit numeric DEFAULT NULL::numeric, p_coverage_status text DEFAULT 'included'::text, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_assignment public.contract_materials%rowtype;
  v_limit public.contract_limits%rowtype;
  v_existing_limit_ids uuid[] := '{}';
begin
  select role into v_role from public.user_profiles where id=v_user and active=true;
  if v_role is null or v_role not in ('Admin Total','Gerencia','Admin') then
    raise exception 'No autorizado para configurar perfiles de materiales';
  end if;

  if p_period_value is not null and p_period_value not between 1 and 24 then raise exception 'Vigencia inválida'; end if;

  if not exists (select 1 from public.contracts where id=p_contract_id and active=true) then
    raise exception 'Contrato no válido o inactivo';
  end if;
  if p_installation_id is not null and not exists (
    select 1 from public.installations where id=p_installation_id and contract_id=p_contract_id and active=true
  ) then
    raise exception 'La instalación no pertenece al contrato seleccionado o está inactiva';
  end if;
  if not exists (select 1 from public.materials where id=p_material_id and active=true) then
    raise exception 'Material no válido o inactivo';
  end if;

  select * into v_assignment
  from public.contract_materials
  where contract_id=p_contract_id
    and installation_id is not distinct from p_installation_id
    and material_id=p_material_id
  order by updated_at desc nulls last,id
  limit 1 for update;

  -- Older deployed screens can still write monthly rows. They must not overwrite
  -- or remove an explicit maximum they cannot show with its period.
  if v_assignment.campaign_quantity_span_months > 1 and p_period_value is null then
    raise exception 'Confirma la vigencia desde la matriz actual antes de modificar este máximo';
  end if;

  if v_assignment.id is null then
    insert into public.contract_materials(
      contract_id,installation_id,material_id,authorized,authorized_qty,net_limit,
      coverage_status,coverage_basis,coverage_confidence,manually_overridden,notes,deactivated_reason,updated_at,campaign_quantity_span_months
    ) values (
      p_contract_id,p_installation_id,p_material_id,p_assigned,
      case when p_assigned then greatest(coalesce(p_authorized_qty,0),0) else 0 end,
      case when p_assigned then p_net_amount_limit else null end,
      case when p_assigned then coalesce(nullif(p_coverage_status,''),'included') else 'not_included' end,
      case when p_installation_id is null then 'contract' else 'manual' end,
      'confirmed',true,
      nullif(trim(coalesce(p_notes,'')),''),
      case when p_assigned then null else coalesce(nullif(trim(coalesce(p_notes,'')),''),'Retirado manualmente desde configuración de perfiles') end,
      now(),case when p_assigned then p_period_value::smallint else null end
    ) returning * into v_assignment;
  else
    update public.contract_materials set
      authorized=p_assigned,
      campaign_quantity_span_months=case when not p_assigned then null else coalesce(p_period_value::smallint,campaign_quantity_span_months) end,
      authorized_qty=case when p_assigned then greatest(coalesce(p_authorized_qty,0),0) else 0 end,
      net_limit=case when p_assigned then p_net_amount_limit else null end,
      coverage_status=case when p_assigned then coalesce(nullif(p_coverage_status,''),'included') else 'not_included' end,
      coverage_basis=case when p_installation_id is null then 'contract' else 'manual' end,
      coverage_confidence='confirmed', manually_overridden=true,
      notes=nullif(trim(coalesce(p_notes,'')),''),
      deactivated_reason=case when p_assigned then null else coalesce(nullif(trim(coalesce(p_notes,'')),''),'Retirado manualmente desde configuración de perfiles') end,
      updated_at=now()
    where id=v_assignment.id
    returning * into v_assignment;
  end if;

  select coalesce(array_agg(id),'{}'::uuid[]) into v_existing_limit_ids
  from public.contract_limits
  where contract_id=p_contract_id
    and installation_id is not distinct from p_installation_id
    and material_id=p_material_id and active=true;

  if not p_assigned then
    update public.contract_limits set active=false, updated_at=now()
    where id=any(v_existing_limit_ids);
    v_limit.id := null;
  elsif nullif(trim(coalesce(p_period_type,'')),'') is null and p_quantity_limit is null and p_net_amount_limit is null then
    select * into v_limit from public.contract_limits where id=any(v_existing_limit_ids) order by updated_at desc nulls last,created_at desc limit 1;
  else
    select * into v_limit from public.contract_limits
    where id=any(v_existing_limit_ids)
    order by updated_at desc nulls last, created_at desc
    limit 1;
    if v_limit.id is null then
      insert into public.contract_limits(
        contract_id,installation_id,material_id,period_type,period_value,quantity_limit,net_amount_limit,active,updated_at
      ) values (
        p_contract_id,p_installation_id,p_material_id,nullif(trim(coalesce(p_period_type,'')),''),
        case when p_period_value is null then null else greatest(p_period_value,1) end,
        case when p_quantity_limit is null then null else greatest(p_quantity_limit,0) end,
        case when p_net_amount_limit is null then null else greatest(p_net_amount_limit,0) end,
        true,now()
      ) returning * into v_limit;
    else
      update public.contract_limits set
        period_type=nullif(trim(coalesce(p_period_type,'')),''),
        period_value=case when p_period_value is null then null else greatest(p_period_value,1) end,
        quantity_limit=case when p_quantity_limit is null then null else greatest(p_quantity_limit,0) end,
        net_amount_limit=case when p_net_amount_limit is null then null else greatest(p_net_amount_limit,0) end,
        active=true,updated_at=now()
      where id=v_limit.id returning * into v_limit;
      update public.contract_limits set active=false,updated_at=now()
      where id=any(v_existing_limit_ids) and id<>v_limit.id;
    end if;
  end if;

  insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data,observation)
  select v_user,coalesce(full_name,email),'Clientes y perfiles',
         case when p_installation_id is null then
           case when p_assigned then 'Guardar material general de contrato' else 'Retirar material general de contrato' end
         else
           case when p_assigned then 'Guardar excepción material de instalación' else 'Excluir material en instalación' end
         end,
         'contract_materials',v_assignment.id,to_jsonb(v_assignment),
         case when p_installation_id is null then 'Perfil general del contrato' else 'Excepción específica de instalación' end
  from public.user_profiles where id=v_user;

  return jsonb_build_object('ok',true,'message','Guardado y verificado en Supabase','assignment',to_jsonb(v_assignment),'limit',case when v_limit.id is null then null else to_jsonb(v_limit) end);
end;
$function$;

do $test$
begin
 if public.alemsi_campaign_authorized_qty(4,4::smallint,4,date '2026-01-01')<>4
 or public.alemsi_campaign_authorized_qty(4,null::smallint,4,null::date)<>16
 or public.alemsi_campaign_authorized_qty(4,1::smallint,4,null::date)<>16
 or public.alemsi_campaign_authorized_qty(4,2::smallint,2,date '2026-01-01')<>4
 or public.alemsi_campaign_authorized_qty(4,3::smallint,3,date '2026-01-01')<>4 then
  raise exception 'Falló la regresión de máximos por período';
 end if;
 begin
  perform public.alemsi_campaign_authorized_qty(4,4::smallint,2,date '2026-01-01');
  raise exception 'Debió bloquear el período distinto';
 exception when invalid_parameter_value then null;
 end;
 begin
  perform public.alemsi_campaign_authorized_qty(4,4::smallint,4,null::date);
  raise exception 'Debió bloquear máximo explícito sin inicio de cobertura';
 exception when invalid_parameter_value then null;
 end;
end
$test$;
commit;
