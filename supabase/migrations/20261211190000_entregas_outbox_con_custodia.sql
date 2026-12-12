-- Une la entrega atómica con comprobante (20261210213000_delivery_signed_outbox)
-- con la custodia del vehículo (20261211180000_entregas_custodia_vehiculo).
-- Mismo contrato y firma que register_dispatch_delivery_outbox_v1; la única diferencia
-- es que una entrega sin sobrante registra la declaración por línea mediante
-- register_dispatch_delivery_v3 (v2 + custodia). Requiere ambas migraciones.

create or replace function public.register_dispatch_delivery_outbox_v1(
 p_dispatch_id uuid,p_lines jsonb,p_recipient_name text,p_recipient_rut text,p_recipient_role text,
 p_observations text,p_signature text,p_recipient_email text,p_environment text, p_carryover_reason text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_email text:=lower(btrim(coalesce(p_recipient_email,''))); v_status text; v_job uuid;
 v_to text[]; v_cc text[]; v_name text; v_installation text; v_contract text; v_client text;
begin
 if not (v_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') or length(v_email)>254 then raise exception 'Correo del receptor inválido'; end if;
 if p_environment is null or p_environment not in ('production','preview','development') then raise exception 'Entorno de entrega inválido'; end if;
 if nullif(btrim(p_carryover_reason),'') is not null then
  if to_regprocedure('public.register_dispatch_delivery_carryover_v1(uuid,jsonb,text,text,text,text,text,text)') is null then raise exception 'El sobrante de ruta no está habilitado'; end if;
  execute 'select public.register_dispatch_delivery_carryover_v1($1,$2,$3,$4,$5,$6,$7,$8)'
   into v_status using p_dispatch_id,p_lines,p_recipient_name,p_recipient_rut,p_recipient_role,p_observations,p_signature,p_carryover_reason;
 else
  v_status:=public.register_dispatch_delivery_v3(p_dispatch_id,p_lines,p_recipient_name,p_recipient_rut,p_recipient_role,p_observations,p_signature);
 end if;
 select coalesce(d.internal_number::text,d.guide_number::text,d.id::text),i.name,c.name,cl.legal_name
 into v_name,v_installation,v_contract,v_client
 from public.dispatches d join public.installations i on i.id=d.installation_id
 left join public.contracts c on c.id=i.contract_id left join public.clients cl on cl.id=c.client_id where d.id=p_dispatch_id;
 -- QA jobs in a shared database never inherit configured real recipients.
 v_to:=array[v_email];v_cc:=array[]::text[];
 if p_environment='production' then
  select array(select distinct lower(btrim(p.email)) from public.email_module_rules r join public.user_profiles p on p.role=any(r.to_roles)
    where r.module='dispatch' and r.event_code='signed_delivery_copy' and r.active and p.active and nullif(btrim(p.email),'') is not null)
   into v_to;
  v_to:=array(select distinct unnest(array_prepend(v_email,v_to)));
  select array(select distinct lower(btrim(p.email)) from public.email_module_rules r join public.user_profiles p on p.role=any(r.cc_roles)
    where r.module='dispatch' and r.event_code='signed_delivery_copy' and r.active and p.active and nullif(btrim(p.email),'') is not null and not (lower(btrim(p.email))=any(v_to)))
   into v_cc;
 end if;
 update public.dispatches set recipient_email=v_email,email_status='Pendiente',storage_status='Pendiente' where id=p_dispatch_id;
 insert into public.email_queue(email_type,module,event_code,related_table,related_id,to_addresses,cc_addresses,subject,payload,idempotency_key,status,delivery_environment)
 values('signed_delivery_copy','dispatch','signed_delivery_copy','dispatches',p_dispatch_id,v_to,v_cc,
  'Comprobante de entrega '||coalesce(v_name,p_dispatch_id::text)||' · ALEMSI',
  jsonb_build_object('module','dispatch','event','signed_delivery_copy','summary','Se registró la entrega de materiales.',
   'facts',jsonb_build_object('Cliente',coalesce(v_client,'—'),'Contrato',coalesce(v_contract,'—'),'Instalación',coalesce(v_installation,'—'),'Receptor',p_recipient_name,'Estado',v_status),
   'action_path','/despachos/'||p_dispatch_id||'/guia'),
  'signed-delivery:'||p_dispatch_id,'Pendiente',p_environment)
 returning id into v_job;
 return jsonb_build_object('status',v_status,'emailStatus','Pendiente','emailJobId',v_job);
end $$;
revoke all on function public.register_dispatch_delivery_outbox_v1(uuid,jsonb,text,text,text,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.register_dispatch_delivery_outbox_v1(uuid,jsonb,text,text,text,text,text,text,text,text) to authenticated;
