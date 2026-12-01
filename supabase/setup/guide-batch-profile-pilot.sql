-- Pilot setup for a disposable QA database ONLY. Do not apply to the shared project.
-- Reuses the existing profile RPC, writes source evidence and audit in one transaction.
create or replace function public.save_guide_batch_profile_pilot(p_contract uuid,p_batch uuid,p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $pilot$
declare
 u uuid:=auth.uid();
 r jsonb; a record; site uuid; mat uuid; qty numeric; source_qty numeric;
 prior jsonb; v_profile jsonb; v_existing jsonb; v_folio text;
 written integer:=0; preserved integer:=0;
begin
 if not exists(select 1 from public.user_profiles where id=u and active and role in ('Admin Total','Gerencia')) then raise exception 'No autorizado'; end if;
 if p_batch is null or p_contract is null or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 5000 then raise exception 'Tanda inválida'; end if;
 if not exists(select 1 from public.contracts where id=p_contract and active) then raise exception 'Contrato no válido'; end if;
 -- Serializes the same contract across pilot saves.
 perform pg_advisory_xact_lock(hashtextextended(p_contract::text,0));
 select new_data into prior from public.activity_log where module='QA Guías' and action='Guardar tanda simulada' and entity_id=p_contract and new_data->>'batch'=p_batch::text limit 1;
 if prior is not null then
   if prior->'rows' is distinct from p_rows then raise exception 'Tanda ya registrada con otros datos';end if;
   return jsonb_build_object('ok',true,'idempotent',true,'saved',0,'preserved',jsonb_array_length(p_rows));
 end if;
 if exists(select 1 from jsonb_array_elements(p_rows) x group by x->>'siteId',x->>'materialId' having count(*)>1) then raise exception 'Asignación duplicada';end if;
 -- Validate every row, evidence, permissions and conflicts before the first write.
 for r in select value from jsonb_array_elements(p_rows) loop
   site:=(r->>'siteId')::uuid;mat:=(r->>'materialId')::uuid;
   qty:=(r->>'monthlyCommercial')::numeric;source_qty:=(r->>'sourceCommercial')::numeric;
   if qty is null or qty<0 or qty='NaN'::numeric or source_qty is null or source_qty<=0 or source_qty='NaN'::numeric or nullif(btrim(r->>'period'),'') is null or jsonb_typeof(r->'folios') is distinct from 'array' or jsonb_array_length(r->'folios')=0 then raise exception 'Cantidad o evidencia inválida'; end if;
   if not exists(select 1 from public.installations where id=site and contract_id=p_contract and active) then raise exception 'Instalación ajena o inactiva';end if;
   if not exists(select 1 from public.materials where id=mat and active) then raise exception 'Material no válido';end if;
   if exists(select 1 from public.client_materials cm join public.contracts c on c.client_id=cm.client_id where c.id=p_contract) and not exists(select 1 from public.client_materials cm join public.contracts c on c.client_id=cm.client_id where c.id=p_contract and cm.material_id=mat and cm.authorized) then raise exception 'Material no autorizado para el cliente';end if;
   for v_folio in select value from jsonb_array_elements_text(r->'folios') loop
     if not btrim(v_folio)<>'' then raise exception 'Folio vacío';end if;
     if exists(select 1 from public.activity_log l cross join lateral jsonb_array_elements(l.new_data->'rows') old where l.module='QA Guías' and l.action='Guardar tanda simulada' and l.entity_id=p_contract and old->>'siteId'=site::text and exists(select 1 from jsonb_array_elements_text(old->'folios') f where lower(btrim(f.value))=lower(btrim(v_folio)))) then raise exception 'Folio ya guardado para esta instalación';end if;
   end loop;
   select id,authorized,authorized_qty into a from public.contract_materials where contract_id=p_contract and installation_id=site and material_id=mat;
   if found and (not a.authorized or a.authorized_qty is distinct from qty) then raise exception 'Máximo existente distinto: revisar manualmente';end if;
   v_profile:=r->'profile';
   if v_profile is not null and v_profile<>'null'::jsonb then
     if v_profile->>'kind' is null or v_profile->>'kind' not in ('higienico','toalla') or v_profile->>'deliveryUnit' is null or v_profile->>'deliveryUnit' not in ('pack','rollo') or (v_profile->>'rollsPerPack')::integer not between 1 and 100 then raise exception 'Equivalencia inválida';end if;
     select base_data->'qa_guide_paper_profiles'->mat::text into v_existing from public.installations where id=site;
     if v_existing is not null and v_existing is distinct from v_profile then raise exception 'Configuración de papelería existente distinta';end if;
   end if;
 end loop;
 for r in select value from jsonb_array_elements(p_rows) loop
   site:=(r->>'siteId')::uuid;mat:=(r->>'materialId')::uuid;qty:=(r->>'monthlyCommercial')::numeric;
   select id into a from public.contract_materials where contract_id=p_contract and installation_id=site and material_id=mat;
   if found then preserved:=preserved+1;
   else
    perform public.save_client_profile_material_config(p_contract,site,mat,true,qty,'Mensual',1,qty,null,'included','QA: máximo mensual en unidad comercial anterior. OCR simulado; no es entrega real.');
    update public.contract_materials set source_quantity=(r->>'sourceCommercial')::numeric,source_reference='QA OCR: '||(r->'folios')::text,period_label=r->>'period' where contract_id=p_contract and installation_id=site and material_id=mat;
    if not found then raise exception 'No se pudo verificar el perfil guardado';end if;
    written:=written+1;
   end if;
   v_profile:=r->'profile';
   if v_profile is not null and v_profile<>'null'::jsonb then
    update public.installations set base_data=coalesce(base_data,'{}'::jsonb)||jsonb_build_object('qa_guide_paper_profiles',coalesce(base_data->'qa_guide_paper_profiles','{}'::jsonb)||jsonb_build_object(mat::text,v_profile)) where id=site;
   end if;
 end loop;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation)
 values(u,'QA Guías','Guardar tanda simulada','contracts',p_contract,jsonb_build_object('batch',p_batch,'rows',p_rows),'Solo piloto. No registra entregas ni mueve inventario.');
 return jsonb_build_object('ok',true,'idempotent',false,'saved',written,'preserved',preserved);
end;
$pilot$;
revoke all on function public.save_guide_batch_profile_pilot(uuid,uuid,jsonb) from public,anon;
grant execute on function public.save_guide_batch_profile_pilot(uuid,uuid,jsonb) to authenticated;
