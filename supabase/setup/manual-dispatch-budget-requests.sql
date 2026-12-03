-- ALEMSI manual dispatch budget requests. Apply only in an approved environment.
-- Decisions are internal. These functions cannot reserve stock or issue a guide.
begin;
create table if not exists public.manual_dispatch_budget_requests (
 id uuid primary key default gen_random_uuid(),
 contract_id uuid not null references public.contracts(id),
 installation_id uuid not null references public.installations(id),
 requested_by uuid not null,
 request_month text not null,
 scope text not null check(scope in ('contract','site')),
 lines jsonb not null,
 requested_net numeric not null check(requested_net>0),
 available_net numeric not null check(available_net>=0),
 reason text not null,
 status text not null default 'Pendiente' check(status in ('Pendiente','Autorizada','Rechazada')),
 created_at timestamptz not null default now(),
 decided_by uuid,
 decided_at timestamptz,
 decision_reason text,
 approved_lines jsonb
);
alter table public.manual_dispatch_budget_requests enable row level security;
revoke all on public.manual_dispatch_budget_requests from public, anon, authenticated;
create index if not exists manual_dispatch_budget_requests_pending_idx on public.manual_dispatch_budget_requests(created_at desc) where status='Pendiente';

create or replace function public.request_manual_dispatch_budget_v1(p_installation uuid,p_lines jsonb,p_month text,p_scope text,p_available numeric,p_reason text)
returns uuid language plpgsql security definer set search_path to ''
as $request$
declare u uuid:=auth.uid(); v_contract uuid; v_role text; v_request uuid; v_lines jsonb; v_net numeric; v_valid integer;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null or v_role not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado para solicitar un despacho'; end if;
 if p_month is distinct from to_char(timezone('America/Santiago',now()),'YYYY-MM') or p_scope is null or p_scope not in ('contract','site')
    or p_available is null or p_available<0 or p_available::text in ('NaN','Infinity','-Infinity') or length(trim(coalesce(p_reason,''))) not between 3 and 500
    or p_reason ~* 'CAMPAÑA[[:space:]]*:' then raise exception 'Período, saldo o motivo no válidos'; end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Materiales no válidos'; end if;
 if jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'Agrega entre 1 y 100 materiales'; end if;
 select i.contract_id into v_contract from public.installations i join public.contracts k on k.id=i.contract_id and k.active where i.id=p_installation and i.active and k.net_budget>0;
 if v_contract is null then raise exception 'Instalación o presupuesto no disponible'; end if;
 perform pg_advisory_xact_lock(hashtext(p_installation::text));
 with raw as (select (x->>'material_id')::uuid id,(x->>'quantity')::numeric qty from jsonb_array_elements(p_lines) x)
 select count(distinct r.id),sum(r.qty*m.current_net_price),
   jsonb_agg(jsonb_build_object('material_id',r.id,'quantity',r.qty,'name',m.name,'unit',m.unit,'unit_net',m.current_net_price) order by r.id)
 into v_valid,v_net,v_lines from raw r join public.materials m on m.id=r.id and m.active
 where r.qty>0 and r.qty<=1000000 and r.qty=trunc(r.qty) and m.current_net_price>0
 and exists(select 1 from public.contract_materials cm where cm.contract_id=v_contract and cm.installation_id=p_installation and cm.material_id=r.id and cm.authorized and cm.authorized_qty>0 and coalesce(cm.coverage_status,'included') not in ('not_included','client_provided'));
 if v_valid<>jsonb_array_length(p_lines) or v_net is null or v_net<=p_available then raise exception 'No se verificó un exceso presupuestario para las líneas solicitadas'; end if;
 select id into v_request from public.manual_dispatch_budget_requests where installation_id=p_installation and request_month=p_month and requested_by=u and scope=p_scope and lines=v_lines and status in ('Pendiente','Autorizada') order by created_at desc limit 1;
 if found then return v_request;end if;
 insert into public.manual_dispatch_budget_requests(contract_id,installation_id,requested_by,request_month,scope,lines,requested_net,available_net,reason)
 values(v_contract,p_installation,u,p_month,p_scope,v_lines,v_net,p_available,trim(p_reason)) returning id into v_request;
 return v_request;
end
$request$;

create or replace function public.list_manual_dispatch_budget_v1()
returns jsonb language plpgsql security definer set search_path to ''
as $list$
declare u uuid:=auth.uid(); v_role text;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null or v_role not in ('Admin Total','Gerencia','Admin','Bodega') then raise exception 'No autorizado para ver solicitudes'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by (x.status='Pendiente') desc,x.created_at desc),'[]'::jsonb)
  from (select r.*,i.name installation,k.name contract from public.manual_dispatch_budget_requests r
   join public.installations i on i.id=r.installation_id join public.contracts k on k.id=r.contract_id
   where v_role in ('Admin Total','Gerencia') or r.requested_by=u order by (r.status='Pendiente') desc,r.created_at desc limit 50) x);
end
$list$;

create or replace function public.decide_manual_dispatch_budget_v1(p_request uuid,p_approve boolean,p_reason text,p_edited_lines jsonb DEFAULT NULL::jsonb)
returns uuid language plpgsql security definer set search_path to ''
as $decide$
declare u uuid:=auth.uid(); v_role text; v_result uuid; v_original jsonb; v_edited jsonb; v_count integer;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null or v_role not in ('Admin Total','Gerencia') then raise exception 'Debe decidir Gerencia'; end if;
 if p_approve is null or length(trim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'Indica el motivo de la decisión'; end if;
 select lines into v_original from public.manual_dispatch_budget_requests where id=p_request and status='Pendiente' and requested_by<>u for update;
 if not found then raise exception 'Solicitud ya resuelta o registrada por tu propia cuenta'; end if;
 if p_approve and p_edited_lines is not null then
  if jsonb_typeof(p_edited_lines) is distinct from 'array' or jsonb_array_length(p_edited_lines)<>jsonb_array_length(v_original) then raise exception 'La edición debe conservar las líneas del borrador'; end if;
  with edits as (select e->>'material_id' id,(e->>'quantity')::numeric qty from jsonb_array_elements(p_edited_lines) e)
  select count(distinct e.id),jsonb_agg(o||jsonb_build_object('quantity',e.qty) order by e.id) into v_count,v_edited
   from edits e join jsonb_array_elements(v_original) o on o->>'material_id'=e.id
   where e.qty>=0 and e.qty<=1000000 and e.qty=trunc(e.qty);
  if v_count<>jsonb_array_length(v_original) or not exists(select 1 from jsonb_array_elements(v_edited) e where (e->>'quantity')::numeric>0) then raise exception 'Cantidades editadas no válidas'; end if;
 end if;
 update public.manual_dispatch_budget_requests
 set approved_lines=case when p_approve then coalesce(v_edited,v_original) else null end,status=case when p_approve then 'Autorizada' else 'Rechazada' end,decided_by=u,decided_at=now(),decision_reason=trim(p_reason)
 where id=p_request and status='Pendiente' and requested_by<>u
 and (not p_approve or request_month=to_char(timezone('America/Santiago',now()),'YYYY-MM')) returning id into v_result;
 if not found then raise exception 'Solicitud vencida, ya resuelta o registrada por tu propia cuenta'; end if;
 return v_result;
end
$decide$;

revoke all on function public.request_manual_dispatch_budget_v1(uuid,jsonb,text,text,numeric,text), public.list_manual_dispatch_budget_v1(), public.decide_manual_dispatch_budget_v1(uuid,boolean,text,jsonb) from public, anon;
grant execute on function public.request_manual_dispatch_budget_v1(uuid,jsonb,text,text,numeric,text), public.list_manual_dispatch_budget_v1(), public.decide_manual_dispatch_budget_v1(uuid,boolean,text,jsonb) to authenticated;
commit;
