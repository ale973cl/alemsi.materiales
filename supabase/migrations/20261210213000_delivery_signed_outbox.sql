-- Keep delivery, route progress and its unique email job in one transaction.
alter table public.email_queue
  add column if not exists next_attempt_at timestamptz not null default now(),
  add column if not exists processing_started_at timestamptz,
  add column if not exists processing_token uuid,
  add column if not exists processing_phase text,
  add column if not exists delivery_environment text;
create index if not exists email_queue_delivery_due_idx on public.email_queue(delivery_environment,next_attempt_at)
  where status='Pendiente' and email_type='signed_delivery_copy';

create or replace function public.alemsi_update_route_progress(p_dispatch_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare v_route uuid; v_unserved boolean; v_balance boolean; v_processed boolean;
begin
 for v_route in select route_id from public.delivery_route_dispatches where dispatch_id=p_dispatch_id order by route_id loop
  perform 1 from public.delivery_routes where id=v_route for update;
  select
   exists(select 1 from public.delivery_route_dispatches x join public.dispatches d on d.id=x.dispatch_id where x.route_id=v_route and d.status not in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado','Anulado')),
   exists(select 1 from public.delivery_route_dispatches x join public.dispatches d on d.id=x.dispatch_id join public.dispatch_lines l on l.dispatch_id=d.id where x.route_id=v_route and d.status='Entrega parcial' and l.pending_qty>0),
   exists(select 1 from public.delivery_route_dispatches x join public.dispatches d on d.id=x.dispatch_id where x.route_id=v_route and d.status in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado'))
  into v_unserved,v_balance,v_processed;
  update public.delivery_routes set
   status=case when not (v_unserved or v_balance) then 'Completada' when v_processed then 'Parcialmente entregada' else 'En tránsito' end,
   completed_at=case when not (v_unserved or v_balance) then coalesce(completed_at,now()) else null end,updated_at=now()
  where id=v_route and status in ('En tránsito','Parcialmente entregada','Completada');
 end loop;
end $$;
revoke all on function public.alemsi_update_route_progress(uuid) from public,anon,authenticated,service_role;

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
  v_status:=public.register_dispatch_delivery_v2(p_dispatch_id,p_lines,p_recipient_name,p_recipient_rut,p_recipient_role,p_observations,p_signature);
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

-- Only the server worker can claim, advance or finish a job. A stale SMTP attempt
-- is intentionally blocked: SMTP provides no guaranteed deduplication after acceptance.
create or replace function public.claim_signed_delivery_email_v1(p_id uuid,p_token uuid,p_environment text)
returns setof public.email_queue language plpgsql security definer set search_path='' as $$
begin
 if p_environment is distinct from 'production' or p_token is null then return; end if;
 return query update public.email_queue q set status='Procesando',processing_started_at=now(),processing_token=p_token,
  processing_phase='Preparando',attempts=coalesce(q.attempts,0)+1
 where q.id=p_id and q.email_type='signed_delivery_copy' and q.delivery_environment=p_environment
  and q.status='Pendiente' and q.next_attempt_at<=now() and coalesce(q.attempts,0)<5 returning q.*;
end $$;

create or replace function public.finish_signed_delivery_email_v1(p_id uuid,p_token uuid,p_result text,p_error text default null,p_filename text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_job public.email_queue%rowtype;v_status text;v_now timestamptz:=now();
begin
 select * into v_job from public.email_queue where id=p_id and processing_token=p_token and status='Procesando' and delivery_environment='production' for update;
 if not found then return false; end if;
 if p_result is null or p_result not in ('sent','retry','blocked','unknown') then raise exception 'Resultado del envío inválido';end if;
 if p_result='sent' and (v_job.processing_phase is distinct from 'Enviando' or nullif(btrim(p_filename),'') is null or not exists(select 1 from public.dispatches d where d.id=v_job.related_id and d.storage_status='Archivado' and d.document_id is not null and d.document_url is not null)) then raise exception 'No se puede marcar enviado sin PDF adjunto';end if;
 v_status:=case p_result when 'sent' then 'Enviado' when 'blocked' then 'Bloqueado' when 'unknown' then 'Bloqueado' else case when v_job.attempts>=5 then 'Fallido' else 'Pendiente' end end;
 update public.email_queue set status=v_status,
   sent_at=case when v_status='Enviado' then v_now else sent_at end,
   last_error=case when v_status='Enviado' then null else left(coalesce(p_error,'No se pudo entregar el comprobante'),300) end,
   next_attempt_at=case when v_status='Pendiente' then v_now+make_interval(mins=>least(240,5*(2^greatest(v_job.attempts-1,0))::int)) else next_attempt_at end,
   processing_token=null,processing_phase=null,processing_started_at=null where id=p_id;
 update public.dispatches d set email_status=v_status,email_sent_at=case when v_status='Enviado' then v_now else d.email_sent_at end
   where d.id=v_job.related_id;
 insert into public.email_events(email_queue_id,event_type,provider_message_id,detail)
 values(p_id,case p_result when 'sent' then 'sent' when 'blocked' then 'blocked' when 'unknown' then 'blocked' else 'failed' end,case when p_result='sent' then 'signed-delivery-'||p_id::text||'@alemsi.cl' else null end,
  jsonb_build_object('status',v_status,'reason',coalesce(p_error,''),'attachments',case when p_result='sent' then jsonb_build_array(p_filename) else '[]'::jsonb end));
 return true;
end $$;

create or replace function public.recover_signed_delivery_email_v1()
returns integer language plpgsql security definer set search_path='' as $$
declare v record;v_count integer:=0;
begin
 for v in select id,processing_token,processing_phase from public.email_queue
  where email_type='signed_delivery_copy' and delivery_environment='production' and status='Procesando'
    and processing_started_at<now()-interval '15 minutes' and processing_token is not null
  order by processing_started_at limit 50 for update skip locked
 loop
  if v.processing_phase='Preparando' then
   perform public.finish_signed_delivery_email_v1(v.id,v.processing_token,'retry','Preparación interrumpida antes de SMTP');
  else
   perform public.finish_signed_delivery_email_v1(v.id,v.processing_token,'unknown','Resultado de SMTP no verificable; revisar antes de reenviar');
  end if;
  v_count:=v_count+1;
 end loop;
 return v_count;
end $$;
revoke all on function public.claim_signed_delivery_email_v1(uuid,uuid,text),
 public.finish_signed_delivery_email_v1(uuid,uuid,text,text,text),public.recover_signed_delivery_email_v1() from public,anon,authenticated,service_role;
grant execute on function public.claim_signed_delivery_email_v1(uuid,uuid,text),
 public.finish_signed_delivery_email_v1(uuid,uuid,text,text,text),public.recover_signed_delivery_email_v1() to service_role;
