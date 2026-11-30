
-- Explicit, additive synchronization. Never mutate closed campaigns or
-- confirmed physical counts or plans with downstream documents.
create or replace function public.sync_monthly_campaign_plan_v1(p_contract uuid default null,p_campaign uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_user uuid:=auth.uid();v record;v_label jsonb;v_months integer;v_mode text;v_old jsonb;v_new jsonb;v_target jsonb;v_updated integer:=0;v_blocked integer:=0;v_legacy integer:=0;v_unchanged integer:=0;v_reasons jsonb:='[]'::jsonb;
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
  perform 1 from public.campaigns where id=v.campaign_id and status='Abierta' for update;
  if not found then continue;end if;
  perform 1 from public.campaign_installations where campaign_id=v.campaign_id and installation_id=v.installation_id for update;
  perform 1 from public.surveys where id=v.survey_id for update;
  perform 1 from public.survey_lines where survey_id=v.survey_id order by id for update;
  select coalesce(jsonb_agg(to_jsonb(l) order by l.material_id),'[]'::jsonb) into v_old from public.survey_lines l where survey_id=v.survey_id;
  with effective as (
   select distinct on(cm.material_id) cm.material_id,cm.authorized_qty,cm.authorized,cm.coverage_status,m.active,m.current_net_price
   from public.contract_materials cm join public.materials m on m.id=cm.material_id
   where cm.contract_id=v.contract_id and (cm.installation_id is null or cm.installation_id=v.installation_id)
   order by cm.material_id,(cm.installation_id is not null) desc,cm.updated_at desc nulls last,cm.id
  )
  select coalesce(jsonb_agg(jsonb_build_object('material_id',material_id,'qty',authorized_qty*v_months,'price',current_net_price) order by material_id),'[]'::jsonb) into v_target
  from effective where authorized and active and authorized_qty>0 and coalesce(coverage_status,'included') not in ('client_provided','not_included');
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
end $$;
revoke all on function public.sync_monthly_campaign_plan_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.sync_monthly_campaign_plan_v1(uuid,uuid) to authenticated;
