begin;
-- A new kind of dispatch needs its own authorization record, not a second inventory engine.
create table public.extraordinary_dispatch_requests (
 id uuid primary key,
 contract_id uuid not null references public.contracts(id),
 installation_id uuid not null references public.installations(id),
 requested_by uuid not null references public.user_profiles(id),
 requested_for text not null,
 reason text not null,
 comments text,
 lines jsonb not null,
 status text not null default 'Pendiente' check(status in ('Pendiente','Autorizada','Rechazada','Emitida')),
 created_at timestamptz not null default now(),
 decided_by uuid references public.user_profiles(id),
 decided_at timestamptz,
 decision_reason text,
 issuing_xid bigint,
 issuing_by uuid references public.user_profiles(id),
 issued_by uuid references public.user_profiles(id),
 issued_at timestamptz,
 dispatch_id uuid unique references public.dispatches(id)
);
alter table public.extraordinary_dispatch_requests enable row level security;
revoke all on public.extraordinary_dispatch_requests from public,anon,authenticated;

-- Preserve the deployed bodies (including the current correlativo). Admit Gerencia to
-- these exact existing operating gates; reject unexpected definitions instead of guessing.
do $roles$
declare f regprocedure; body text; changed text; old text:='(''Admin Total'',''Admin'',''Bodega'')'; new text:='(''Admin Total'',''Gerencia'',''Admin'',''Bodega'')';
begin
 foreach f in array array['public.create_dispatch_v1(uuid,jsonb,text)'::regprocedure,'public.create_dispatch_reserved_v1(uuid,jsonb,text)'::regprocedure,'public.issue_direct_campaign_dispatch_v1(uuid,uuid,jsonb,text)'::regprocedure,'public.transition_dispatch_v1(uuid,text,text)'::regprocedure] loop
  body:=pg_get_functiondef(f);
  if position(new in body)>0 then continue;end if;
  if (length(body)-length(replace(body,old,'')))/length(old)<>1 then raise exception 'Definición de permisos inesperada en %; revisar antes de activar',f;end if;
  changed:=replace(body,old,new);execute changed;
 end loop;
end $roles$;

-- The legacy manual guard must keep enforcing normal maxima. Only the internal
-- issuing transaction can recognize a particular approved extraordinary request.
create function public.alemsi_extraordinary_line_guard(p_dispatch uuid,p_material uuid,p_quantity numeric,p_observations text)
returns boolean language plpgsql security definer set search_path='' as $$
declare rid uuid; d public.dispatches%rowtype; q public.extraordinary_dispatch_requests%rowtype;
begin
 if coalesce(p_observations,'') !~* 'EXTRAORDINARIO[[:space:]]*:' then return false;end if;
 if split_part(coalesce(p_observations,''),' · ',1) !~ '^EXTRAORDINARIO:[0-9a-fA-F-]{36}$' then raise exception 'Referencia extraordinaria inválida';end if;
 rid:=substring(split_part(p_observations,' · ',1) from '^EXTRAORDINARIO:([0-9a-fA-F-]{36})$')::uuid;
 select * into strict d from public.dispatches where id=p_dispatch;
 select * into q from public.extraordinary_dispatch_requests where id=rid;
 if q.id is null or q.status<>'Autorizada' or q.issuing_xid is distinct from txid_current() or q.issuing_by is distinct from auth.uid() or q.dispatch_id is not null or d.installation_id is distinct from q.installation_id or d.contract_id is distinct from q.contract_id or not exists(select 1 from jsonb_array_elements(q.lines) e where (e->>'material_id')::uuid=p_material and (e->>'quantity')::numeric=p_quantity) or exists(select 1 from public.dispatch_lines l where l.dispatch_id=p_dispatch and l.material_id=p_material) then raise exception 'Guía extraordinaria no vinculada a una autorización en emisión';end if;
 return true;
end $$;
revoke all on function public.alemsi_extraordinary_line_guard(uuid,uuid,numeric,text) from public,anon,authenticated;
do $manual_guard$
declare body text; needle text:='select * into strict d from public.dispatches where id=new.dispatch_id;'; injection text:=' if public.alemsi_extraordinary_line_guard(new.dispatch_id,new.material_id,new.required_qty,d.observations) then return new;end if;';
begin
 select pg_get_functiondef(to_regprocedure('public.alemsi_manual_line_guard_v1()')) into body;
 if body is null or position('no autorizado para' in body)=0 or (length(body)-length(replace(body,needle,'')))/length(needle)<>1 then raise exception 'No se identifica el guard manual activo; revisar antes de habilitar extraordinarios';end if;
 execute replace(body,needle,needle||injection);
end $manual_guard$;

create function public.request_extraordinary_dispatch_v1(p_request_id uuid,p_installation uuid,p_requested_for text,p_reason text,p_comments text,p_lines jsonb)
returns uuid language plpgsql security definer set search_path='' as $request$
declare u uuid:=auth.uid(); r text; k uuid; normalized jsonb; v_count integer; prev public.extraordinary_dispatch_requests%rowtype;
begin
 select role into r from public.user_profiles where id=u and active;
 if u is null or r is null or r not in ('Admin Total','Gerencia','Admin','Bodega') then raise exception 'Sin permiso para solicitar despacho extraordinario';end if;
 if p_request_id is null or length(trim(coalesce(p_requested_for,''))) not between 2 and 150 or length(trim(coalesce(p_reason,''))) not between 3 and 500 or length(coalesce(p_comments,''))>500 then raise exception 'Identifica solicitante y motivo del despacho';end if;
 if concat_ws(' ',p_requested_for,p_reason,p_comments)~*'(CAMPAÑA[[:space:]]*:|EXTRAORDINARIO[[:space:]]*:|GUÍA DIRECTA)' then raise exception 'Las referencias internas se asignan automáticamente';end if;
 if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 500 then raise exception 'Agrega materiales válidos';end if;
 if exists(select 1 from jsonb_array_elements(p_lines) e where jsonb_typeof(e->'material_id') is distinct from 'string' or coalesce(e->>'material_id','')!~'^[0-9a-fA-F-]{36}$' or jsonb_typeof(e->'quantity') is distinct from 'number') then raise exception 'Materiales inválidos';end if;
 select i.contract_id into k from public.installations i join public.contracts c on c.id=i.contract_id and c.active join public.clients cl on cl.id=c.client_id and cl.active where i.id=p_installation and i.active;
 if k is null then raise exception 'Instalación o contrato no vigente';end if;
 with raw as (select (e->>'material_id')::uuid id,(e->>'quantity')::numeric qty from jsonb_array_elements(p_lines) e)
 select count(distinct raw.id),jsonb_agg(jsonb_build_object('material_id',raw.id,'quantity',raw.qty,'name',m.name,'unit',m.unit,'unit_net',m.current_net_price) order by raw.id)
 into v_count,normalized from raw join public.materials m on m.id=raw.id and m.active where raw.qty>0 and raw.qty<=1000000 and trunc(raw.qty)=raw.qty;
 if v_count<>jsonb_array_length(p_lines) then raise exception 'Material o cantidad no válida; usa unidades completas';end if;
 perform pg_advisory_xact_lock(hashtext(p_request_id::text));
 select * into prev from public.extraordinary_dispatch_requests where id=p_request_id;
 if found then
  if prev.requested_by<>u or prev.installation_id<>p_installation or prev.requested_for<>trim(p_requested_for) or prev.reason<>trim(p_reason) or coalesce(prev.comments,'')<>trim(coalesce(p_comments,'')) or
   (select jsonb_agg(jsonb_build_object('material_id',e->>'material_id','quantity',e->'quantity') order by e->>'material_id') from jsonb_array_elements(prev.lines) e) <>
   (select jsonb_agg(jsonb_build_object('material_id',e->>'material_id','quantity',e->'quantity') order by e->>'material_id') from jsonb_array_elements(normalized) e) then raise exception 'Esta solicitud pertenece a otro despacho';end if;
  return prev.id;
 end if;
 insert into public.extraordinary_dispatch_requests(id,contract_id,installation_id,requested_by,requested_for,reason,comments,lines) values(p_request_id,k,p_installation,u,trim(p_requested_for),trim(p_reason),nullif(trim(coalesce(p_comments,'')),''),normalized);
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation) values(u,'Despachos','Solicitó despacho extraordinario','extraordinary_dispatch_requests',p_request_id,jsonb_build_object('installation_id',p_installation,'requested_for',trim(p_requested_for),'lines',normalized),trim(p_reason));
 return p_request_id;
end $request$;

create function public.list_extraordinary_dispatches_v1()
returns jsonb language plpgsql security definer set search_path='' as $list$
declare u uuid:=auth.uid(); r text;
begin
 select role into r from public.user_profiles where id=u and active;
 if r is null or r not in ('Admin Total','Gerencia','Admin','Bodega') then raise exception 'No autorizado para consultar solicitudes';end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by (x.status='Pendiente') desc,x.created_at desc),'[]'::jsonb) from(
 select q.*,i.name installation,i.address,k.name contract,cl.legal_name client,
 coalesce(p.full_name,p.email) requester_name,coalesce(v.full_name,v.email) approver_name
 from public.extraordinary_dispatch_requests q join public.installations i on i.id=q.installation_id join public.contracts k on k.id=q.contract_id join public.clients cl on cl.id=k.client_id
 join public.user_profiles p on p.id=q.requested_by left join public.user_profiles v on v.id=q.decided_by
 where r in ('Admin Total','Gerencia') or q.requested_by=u or q.status in ('Autorizada','Emitida')
 order by (q.status='Pendiente') desc,q.created_at desc limit 100) x);
end $list$;

create function public.decide_extraordinary_dispatch_v1(p_request uuid,p_approve boolean,p_motive text)
returns uuid language plpgsql security definer set search_path='' as $decide$
declare u uuid:=auth.uid(); r text; v_id uuid;
begin
 select role into r from public.user_profiles where id=u and active;
 if r is null or r not in ('Admin Total','Gerencia') then raise exception 'La autorización corresponde a Gerencia';end if;
 if p_approve is null or length(trim(coalesce(p_motive,''))) not between 3 and 500 or p_motive~*'(CAMPAÑA[[:space:]]*:|EXTRAORDINARIO[[:space:]]*:|GUÍA DIRECTA)' then raise exception 'Indica el motivo de la decisión';end if;
 update public.extraordinary_dispatch_requests set status=case when p_approve then 'Autorizada' else 'Rechazada' end,decided_by=u,decided_at=now(),decision_reason=trim(p_motive)
 where id=p_request and status='Pendiente' and requested_by<>u returning id into v_id;
 if v_id is null then raise exception 'Solicitud ya resuelta o registrada por tu propia cuenta';end if;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation) values(u,'Despachos',case when p_approve then 'Autorizó despacho extraordinario' else 'Rechazó despacho extraordinario' end,'extraordinary_dispatch_requests',v_id,jsonb_build_object('approved',p_approve),trim(p_motive));
 return v_id;
end $decide$;

create function public.issue_extraordinary_dispatch_v1(p_request uuid,p_prepared boolean)
returns uuid language plpgsql security definer set search_path='' as $issue$
declare u uuid:=auth.uid(); r text; q public.extraordinary_dispatch_requests%rowtype; v_lines jsonb; v_id uuid; v_count integer; requester text; approver text; obs text;
begin
 select role into r from public.user_profiles where id=u and active;
 if r is null or r not in ('Admin Total','Gerencia','Admin','Bodega') then raise exception 'Sin permiso para emitir despacho';end if;
 if p_prepared is distinct from true then raise exception 'Confirma preparación física de todas las cantidades autorizadas';end if;
 perform pg_advisory_xact_lock(726411030);
 select * into q from public.extraordinary_dispatch_requests where id=p_request for update;
 if q.id is null then raise exception 'Solicitud no encontrada';end if;
 if q.status='Emitida' then return q.dispatch_id;end if;
 if q.status<>'Autorizada' or q.decided_by is null or q.decided_at is null then raise exception 'Se requiere autorización de Gerencia antes de emitir';end if;
 if not exists(select 1 from public.installations i join public.contracts c on c.id=i.contract_id and c.active join public.clients cl on cl.id=c.client_id and cl.active where i.id=q.installation_id and i.contract_id=q.contract_id and i.active) then raise exception 'Instalación o contrato no vigente';end if;
 if exists(select 1 from jsonb_array_elements(q.lines) e where not exists(select 1 from public.materials m where m.id=(e->>'material_id')::uuid and m.active)) then raise exception 'Un material autorizado ya no está activo';end if;
 select jsonb_agg(jsonb_build_object('material_id',e->>'material_id','quantity',e->'quantity') order by e->>'material_id') into v_lines from jsonb_array_elements(q.lines) e;
 select coalesce(full_name,email,id::text) into requester from public.user_profiles where id=q.requested_by;
 select coalesce(full_name,email,id::text) into approver from public.user_profiles where id=q.decided_by;
 requester:=regexp_replace(requester,'CAMPAÑA[[:space:]]*:','CAMPAÑA ', 'gi');approver:=regexp_replace(approver,'CAMPAÑA[[:space:]]*:','CAMPAÑA ', 'gi');
 obs:=concat_ws(' · ','EXTRAORDINARIO:'||q.id,'PREPARACIÓN FÍSICA CONFIRMADA','GUÍA DIRECTA EXTRAORDINARIA','Solicitado por: '||q.requested_for,'Registrado por: '||requester,'Motivo: '||q.reason,'Autorizado por: '||approver||' ('||q.decided_at::text||')','Motivo autorización: '||q.decision_reason,q.comments);
 -- The existing reservation engine validates free stock and correlativo with the same locks.
 update public.extraordinary_dispatch_requests set issuing_xid=txid_current(),issuing_by=u where id=q.id;
 v_id:=public.create_dispatch_reserved_v1(q.installation_id,v_lines,obs);
 insert into public.inventory_movements(material_id,dispatch_line_id,movement_type,quantity,signed_quantity,created_by,observation)
 select l.material_id,l.id,'dispatch',l.required_qty,-l.required_qty,u,'Salida por guía extraordinaria · '||v_id from public.dispatch_lines l where l.dispatch_id=v_id;
 get diagnostics v_count=row_count;
 if v_count<>jsonb_array_length(v_lines) then raise exception 'Salida no concilia con las líneas autorizadas';end if;
 update public.dispatches set status='En tránsito',dispatched_at=now(),updated_at=now() where id=v_id;
 update public.extraordinary_dispatch_requests set status='Emitida',issuing_xid=null,issuing_by=null,issued_by=u,issued_at=now(),dispatch_id=v_id where id=q.id;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation) values(u,'Despachos','Emitió guía extraordinaria','dispatches',v_id,jsonb_build_object('request_id',q.id,'requested_by',q.requested_by,'requested_for',q.requested_for,'approved_by',q.decided_by,'lines',v_lines),obs);
 return v_id;
end $issue$;
revoke all on function public.request_extraordinary_dispatch_v1(uuid,uuid,text,text,text,jsonb),public.list_extraordinary_dispatches_v1(),public.decide_extraordinary_dispatch_v1(uuid,boolean,text),public.issue_extraordinary_dispatch_v1(uuid,boolean) from public,anon;
grant execute on function public.request_extraordinary_dispatch_v1(uuid,uuid,text,text,text,jsonb),public.list_extraordinary_dispatches_v1(),public.decide_extraordinary_dispatch_v1(uuid,boolean,text),public.issue_extraordinary_dispatch_v1(uuid,boolean) to authenticated;

-- Confirmación de recepción de guía directa. La salida física ya existe y no se escribe Kardex.
CREATE OR REPLACE FUNCTION public.register_direct_campaign_delivery_v1(p_dispatch_id uuid, p_lines jsonb, p_recipient_name text, p_recipient_rut text, p_recipient_role text, p_observations text, p_signature text, p_without_signature boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();v_role text;v_d public.dispatches%rowtype;v_line jsonb;v_id uuid;v_qty numeric;v_required numeric;v_pending numeric;v_final text;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if u is null or v_role is null or v_role not in ('Admin Total','Gerencia','Admin','Bodega') then raise exception 'No autorizado para registrar una guía directa' using errcode='42501';end if;
 perform pg_advisory_xact_lock(726411030);
 select * into v_d from public.dispatches where id=p_dispatch_id for update;
 if v_d.id is null or v_d.status<>'En tránsito' or v_d.delivered_at is not null or v_d.dispatched_at is null then raise exception 'La guía debe estar en tránsito y no puede confirmarse dos veces';end if;
 if (not exists(select 1 from public.direct_dispatch_requests q where q.dispatch_id=p_dispatch_id) and not exists(select 1 from public.extraordinary_dispatch_requests q where q.dispatch_id=p_dispatch_id and q.status='Emitida')) or exists(select 1 from public.delivery_route_dispatches x join public.delivery_routes r on r.id=x.route_id where x.dispatch_id=p_dispatch_id and r.status<>'Anulada') then raise exception 'La guía directa no existe o está asignada a una ruta';end if;
 if nullif(btrim(p_recipient_name),'') is null or nullif(btrim(p_recipient_rut),'') is null or p_without_signature is null or ((nullif(btrim(p_signature),'') is null) is distinct from p_without_signature) then raise exception 'Indica receptor y RUT, y firma o declara recepción sin firma';end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Líneas inválidas';end if;
 if jsonb_array_length(p_lines)=0 or jsonb_array_length(p_lines)<>(select count(*) from public.dispatch_lines where dispatch_id=p_dispatch_id) or jsonb_array_length(p_lines)<>(select count(distinct x->>'line_id') from jsonb_array_elements(p_lines) x) then raise exception 'Registra todas las líneas sin duplicados';end if;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  v_id:=(v_line->>'line_id')::uuid;v_qty:=(v_line->>'delivered_qty')::numeric;
  select required_qty into v_required from public.dispatch_lines where id=v_id and dispatch_id=p_dispatch_id;
  if v_required is null or v_qty is null or v_qty::text in ('NaN','Infinity','-Infinity') or v_qty<0 or v_qty>v_required or trunc(v_qty)<>v_qty then raise exception 'Cantidad entregada inválida';end if;
  if (select count(*) from public.inventory_movements where dispatch_line_id=v_id and movement_type='dispatch')<>1 or not exists(select 1 from public.inventory_movements where dispatch_line_id=v_id and movement_type='dispatch' and signed_quantity=-v_required) then raise exception 'No existe salida física verificada para la guía';end if;
  update public.dispatch_lines set delivered_qty=v_qty,pending_qty=v_required-v_qty where id=v_id;
 end loop;
 select coalesce(sum(pending_qty),0) into v_pending from public.dispatch_lines where dispatch_id=p_dispatch_id;
 if v_pending>0 and nullif(btrim(p_observations),'') is null then raise exception 'Indica el motivo de la diferencia';end if;
 v_final:=case when v_pending>0 then 'Entrega parcial' when nullif(btrim(p_observations),'') is not null then 'Entrega con observaciones' else 'Entregado conforme' end;
 -- No stock credit here: the vehicle already took the full quantity.
 update public.dispatches set status=v_final,recipient_name=btrim(p_recipient_name),recipient_rut=btrim(p_recipient_rut),recipient_role=nullif(btrim(p_recipient_role),''),recipient_signature=case when p_without_signature then null else p_signature end,observations=concat_ws(' · ',nullif(v_d.observations,''),nullif(btrim(p_observations),''),case when p_without_signature then 'RECEPCION SIN FIRMA DIGITAL' end),delivered_by=u,delivered_at=now(),updated_at=now() where id=p_dispatch_id;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation) values(u,'Despachos','Registró entrega verificada','dispatches',p_dispatch_id,jsonb_build_object('status',v_final,'pending_units',v_pending,'without_signature',p_without_signature),p_observations);
 return v_final;
end $function$;

revoke all on function public.register_direct_campaign_delivery_v1(uuid,jsonb,text,text,text,text,text,boolean) from public,anon;
grant execute on function public.register_direct_campaign_delivery_v1(uuid,jsonb,text,text,text,text,text,boolean) to authenticated;

commit;
