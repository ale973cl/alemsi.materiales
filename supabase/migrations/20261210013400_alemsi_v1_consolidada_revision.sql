-- ALEMSI Materiales V1 | propuesta consolidada | SOLO revisión, NO autorizada.
-- Destino previsto: exclusivamente el Supabase de pruebas vigente.
-- Incluye las ocho revisiones funcionales y el puente aditivo de guías de QA.
-- No vuelve a importar bases, usuarios, clientes, movimientos ni históricos.
-- Requiere base QA preparada; si falta un prerrequisito, aborta sin tocar filas.
-- Quien la ejecute tras autorización debe comprobar destino y poner
-- alemsi.v1_consolidation_approval = 'approved-qa-only' en la MISMA sesión.
-- No usar esta configuración en producción.
begin;
do $preflight$
begin
 if current_setting('alemsi.v1_consolidation_approval',true)
    is distinct from 'approved-qa-only' then
  raise exception 'Migración en pausa: requiere aprobación separada y sesión QA verificada';
 end if;
 if to_regclass('supabase_migrations.schema_migrations') is null
    or not exists (select 1 from supabase_migrations.schema_migrations
      where version='20261210013102' and name='alemsi_v1_qa_operational_schema_without_real_seeds')
    or to_regclass('public.delivery_routes') is null
    or to_regclass('public.inventory_movements') is null
    or to_regclass('public.user_profiles') is null
    or to_regprocedure('public.register_receipt_v2(jsonb,jsonb)') is null
    or to_regprocedure('public.regularize_dispatch_pending_v2(uuid,text,text,uuid)') is null then
  raise exception 'La base no tiene el esquema operacional de QA requerido';
 end if;
 if to_regclass('public.receipts_one_document_per_order_v2') is not null then
  raise exception 'El índice anterior impide dos facturas; se requiere una decisión aparte, no se altera automáticamente';
 end if;
end
$preflight$;


-- Exclusivo para actualizar la base histórica de QA; producción no requiere este puente.
alter table public.dispatches
 add column if not exists contract_id uuid references public.contracts(id),
 add column if not exists internal_number text,
 add column if not exists observations text,
 add column if not exists recipient_rut text,
 add column if not exists recipient_role text,
 add column if not exists recipient_phone text,
 add column if not exists recipient_signature text,
 add column if not exists created_by uuid references auth.users(id),
 add column if not exists delivered_by uuid references auth.users(id),
 add column if not exists prepared_at timestamp with time zone,
 add column if not exists ready_at timestamp with time zone,
 add column if not exists in_transit_at timestamp with time zone,
 add column if not exists cancelled_at timestamp with time zone,
 add column if not exists cancellation_reason text,
 add column if not exists document_url text,
 add column if not exists document_id text,
 add column if not exists email_status text not null default 'Pendiente integración'::text,
 add column if not exists email_sent_at timestamp with time zone,
 add column if not exists storage_status text not null default 'Pendiente integración'::text,
 add column if not exists updated_at timestamp with time zone not null default now();

-- Revisión integrable 20261209162000_allow_assigned_gerencia_delivery

-- A Gerencia user can register delivery only when assigned to an active route for this dispatch.
-- Keep the existing route guard, inventory, signature, audit and idempotency behavior.
CREATE OR REPLACE FUNCTION public.register_dispatch_delivery_v2(p_dispatch_id uuid, p_lines jsonb, p_recipient_name text, p_recipient_rut text, p_recipient_role text, p_observations text, p_signature text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();v_role text;v_d public.dispatches%rowtype;v_line jsonb;v_id uuid;v_qty numeric;v_required numeric;v_pending numeric;v_final text;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null then raise exception 'Sesión no válida';end if;
 perform pg_advisory_xact_lock(726411030);
 select * into v_d from public.dispatches where id=p_dispatch_id for update;
 if v_d.id is null or v_d.status<>'En tránsito' then raise exception 'La guía debe estar en tránsito y no puede confirmarse dos veces';end if;
 if not exists(select 1 from public.delivery_route_dispatches x join public.delivery_routes r on r.id=x.route_id where x.dispatch_id=p_dispatch_id and r.status in ('En tránsito','Parcialmente entregada') and (r.delivery_assignee_id=u or v_role in ('Admin Total','Admin','Bodega'))) then raise exception 'La guía no pertenece a una ruta iniciada o autorizada';end if;
 if v_role not in ('Admin Total','Admin','Bodega','Supervisora','Gerencia') then raise exception 'Sin autorización de entrega';end if;
 if nullif(btrim(p_recipient_name),'') is null or nullif(btrim(p_recipient_rut),'') is null or nullif(btrim(p_signature),'') is null then raise exception 'Receptor, RUT y firma obligatorios';end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Líneas inválidas';end if;
 if jsonb_array_length(p_lines)=0 or jsonb_array_length(p_lines)<>(select count(*) from public.dispatch_lines where dispatch_id=p_dispatch_id) or jsonb_array_length(p_lines)<>(select count(distinct x->>'line_id') from jsonb_array_elements(p_lines) x) then raise exception 'Registra todas las líneas sin duplicados';end if;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  v_id:=(v_line->>'line_id')::uuid;v_qty:=(v_line->>'delivered_qty')::numeric;
  select required_qty into v_required from public.dispatch_lines where id=v_id and dispatch_id=p_dispatch_id;
  if v_required is null or v_qty is null or v_qty::text in ('NaN','Infinity','-Infinity') or v_qty<0 or v_qty>v_required then raise exception 'Cantidad entregada inválida';end if;
  if not exists(select 1 from public.inventory_movements where dispatch_line_id=v_id and movement_type='dispatch' and signed_quantity=-v_required) then raise exception 'No existe salida física verificada para la guía';end if;
  update public.dispatch_lines set delivered_qty=v_qty,pending_qty=v_required-v_qty where id=v_id;
 end loop;
 select coalesce(sum(pending_qty),0) into v_pending from public.dispatch_lines where dispatch_id=p_dispatch_id;
 if v_pending>0 and nullif(btrim(p_observations),'') is null then raise exception 'Indica el motivo de la diferencia';end if;
 v_final:=case when v_pending>0 then 'Entrega parcial' when nullif(btrim(p_observations),'') is not null then 'Entrega con observaciones' else 'Entregado conforme' end;
 -- No stock credit here: the vehicle already took the full quantity.
 update public.dispatches set status=v_final,recipient_name=btrim(p_recipient_name),recipient_rut=btrim(p_recipient_rut),recipient_role=nullif(btrim(p_recipient_role),''),recipient_signature=p_signature,observations=concat_ws(' · ',nullif(v_d.observations,''),nullif(btrim(p_observations),'')),delivered_by=u,delivered_at=now(),updated_at=now() where id=p_dispatch_id;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation) values(u,'Despachos','Registró entrega verificada','dispatches',p_dispatch_id,jsonb_build_object('status',v_final,'pending_units',v_pending),p_observations);
 perform public.alemsi_update_route_progress(p_dispatch_id);
 return v_final;
end $function$;

-- Revisión integrable 20261209165500_dispatch_vehicle_carryover

-- Same-vehicle carryover; normal signatures and the existing outflow remain in v2.
create or replace function public.list_delivery_carryover_v1(p_dispatch_id uuid)
returns table(line_id uuid, available numeric)
language sql stable security definer set search_path = ''
as $$
 with target as (
  select d.*, r.id as route_id, x.delivery_order
  from public.dispatches d
  join public.delivery_route_dispatches x on x.dispatch_id=d.id
  join public.delivery_routes r on r.id=x.route_id
  join public.user_profiles p on p.id=auth.uid() and p.active
  where d.id=p_dispatch_id and d.status='En tránsito'
    and d.campaign_id is not null and d.contract_id is not null
    and r.status in ('En tránsito','Parcialmente entregada')
    and p.role in ('Admin Total','Admin','Bodega','Supervisora','Gerencia')
    and r.delivery_assignee_id=p.id
 ),
 carried as (
  select t.id as target_id, sl.material_id,sum(sl.pending_qty) as qty
  from target t
  join public.delivery_route_dispatches sx on sx.route_id=t.route_id and sx.delivery_order<t.delivery_order
  join public.dispatches sd on sd.id=sx.dispatch_id and sd.installation_id<>t.installation_id
   and sd.contract_id=t.contract_id and sd.campaign_id=t.campaign_id and sd.status='Entrega parcial' and sd.delivered_at is not null
  join public.dispatch_lines sl on sl.dispatch_id=sd.id and sl.pending_qty>0
  where exists(select 1 from public.inventory_movements m where m.dispatch_line_id=sl.id
   and m.movement_type='dispatch' and m.signed_quantity=-sl.required_qty)
  group by t.id,sl.material_id
 ),
 limits as (
  select t.id, t.installation_id, t.campaign_id, t.contract_id, tl.id as line_id, tl.material_id,
   least(c.qty,
    coalesce((select max(cm.authorized_qty) from public.contract_materials cm
     where cm.contract_id=t.contract_id and cm.installation_id=t.installation_id and cm.material_id=tl.material_id and cm.authorized),0),
    coalesce((select max(sl.shortage_qty) from public.surveys s
     join public.survey_lines sl on sl.survey_id=s.id and sl.material_id=tl.material_id
     where s.campaign_id=t.campaign_id and s.installation_id=t.installation_id),0)
    ) as provisional,
   c.qty as carried_qty
  from target t join public.dispatch_lines tl on tl.dispatch_id=t.id
   join carried c on c.target_id=t.id and c.material_id=tl.material_id
   join public.campaigns cp on cp.id=t.campaign_id and cp.status='Abierta'
   join public.installations i on i.id=t.installation_id and i.active and i.contract_id=t.contract_id
   join public.contracts ct on ct.id=t.contract_id and ct.active
   join public.materials m on m.id=tl.material_id and m.active
  where (select count(*) from public.dispatch_lines dl where dl.dispatch_id=t.id and dl.material_id=tl.material_id)=1
 ), capped as (
  select l.line_id, greatest(0,least(l.carried_qty,l.provisional,
   least(
    coalesce((select max(cm.authorized_qty) from public.contract_materials cm
     where cm.contract_id=l.contract_id and cm.installation_id=l.installation_id and cm.material_id=l.material_id and cm.authorized),0),
    coalesce((select max(sl.shortage_qty) from public.surveys s
     join public.survey_lines sl on sl.survey_id=s.id and sl.material_id=l.material_id
     where s.campaign_id=l.campaign_id and s.installation_id=l.installation_id),0)
   )-coalesce((select sum(case when dd.delivered_at is not null then dl.delivered_qty else dl.required_qty end)
    from public.dispatches dd join public.dispatch_lines dl on dl.dispatch_id=dd.id and dl.material_id=l.material_id
    where dd.campaign_id=l.campaign_id and dd.installation_id=l.installation_id and dd.status not in ('Anulado','Rechazado/No entregado')),0)
  )) as available from limits l
 )
 select capped.line_id, floor(capped.available) from capped where capped.available>=1;
$$;

create or replace function public.register_dispatch_delivery_carryover_v1(p_dispatch_id uuid,p_lines jsonb,p_recipient_name text,p_recipient_rut text,p_recipient_role text,p_observations text,p_signature text,p_carryover_reason text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
 u uuid:=auth.uid(); d public.dispatches%rowtype; v_route_id uuid; v_stop_order integer;
 payload jsonb='[]'::jsonb; transfers jsonb='[]'::jsonb; entry jsonb; v_line record; donor record;
 wanted numeric; remaining numeric; taken numeric; permitted numeric;
 status_result text; transfer_net numeric:=0; price numeric; site_budget numeric; used_net numeric;
 source_id uuid;
begin
 if nullif(btrim(p_carryover_reason),'') is null or length(p_carryover_reason)>500 then
  raise exception 'Indica el motivo interno del uso de sobrante.';
 end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Líneas inválidas'; end if;
 -- Serializes with normal delivery and physical returns.
 perform pg_catalog.pg_advisory_xact_lock(726411030);
 select * into d from public.dispatches where id=p_dispatch_id for update;
 select r.id, x.delivery_order into v_route_id,v_stop_order
 from public.delivery_route_dispatches x join public.delivery_routes r on r.id=x.route_id
 join public.user_profiles p on p.id=u and p.active
 where x.dispatch_id=p_dispatch_id and r.delivery_assignee_id=u
 and r.status in ('En tránsito','Parcialmente entregada')
 and p.role in ('Admin Total','Admin','Bodega','Supervisora','Gerencia')
 order by r.id limit 1 for update of r;
 if v_route_id is null or d.status is distinct from 'En tránsito' then
  raise exception 'Solo puedes usar sobrantes para una guía activa de tu ruta.';
 end if;
 for entry in select value from jsonb_array_elements(p_lines) loop
  select l.*,m.current_net_price into v_line from public.dispatch_lines l
   join public.materials m on m.id=l.material_id
   where l.dispatch_id=p_dispatch_id and l.id=(entry->>'line_id')::uuid;
  wanted:=(entry->>'delivered_qty')::numeric;
  if v_line.id is null or wanted is null or wanted::text in ('NaN','Infinity','-Infinity') or wanted<0 or trunc(wanted)<>wanted then raise exception 'Cantidad entregada inválida'; end if;
  remaining:=greatest(wanted-v_line.required_qty,0);
  if remaining>0 then
   select a.available into permitted from public.list_delivery_carryover_v1(p_dispatch_id) a where a.line_id=v_line.id;
   if remaining>coalesce(permitted,0) then raise exception 'El excedente supera el sobrante disponible o el máximo autorizado para esta instalación.'; end if;
   price:=v_line.current_net_price;
   if price is null or price<=0 then raise exception 'Falta el costo neto del material para autorizar el sobrante.'; end if;
   transfer_net:=transfer_net+remaining*price;
   for donor in
    select sl.id,sl.dispatch_id,sl.pending_qty,sd.installation_id
    from public.delivery_route_dispatches sx
    join public.dispatches sd on sd.id=sx.dispatch_id and sd.installation_id<>d.installation_id
     and sd.contract_id=d.contract_id and sd.campaign_id=d.campaign_id and sd.status='Entrega parcial' and sd.delivered_at is not null
    join public.dispatch_lines sl on sl.dispatch_id=sd.id and sl.material_id=v_line.material_id and sl.pending_qty>0
    where sx.route_id=v_route_id and sx.delivery_order<v_stop_order
     and exists(select 1 from public.inventory_movements m where m.dispatch_line_id=sl.id and m.movement_type='dispatch' and m.signed_quantity=-sl.required_qty)
    order by sx.delivery_order,sl.id for update of sl
   loop
    taken:=least(remaining,donor.pending_qty);
    update public.dispatch_lines set pending_qty=pending_qty-taken where id=donor.id;
    transfers:=transfers||jsonb_build_array(jsonb_build_object('source_dispatch_id',donor.dispatch_id,'source_installation_id',donor.installation_id,'source_line_id',donor.id,'target_line_id',v_line.id,'material_id',v_line.material_id,'quantity',taken));
    remaining:=remaining-taken;
    exit when remaining=0;
   end loop;
   if remaining>0 then raise exception 'El sobrante ya no está disponible.'; end if;
  end if;
  payload:=payload||jsonb_build_array(jsonb_build_object('line_id',v_line.id,'delivered_qty',least(wanted,v_line.required_qty)));
 end loop;
 if jsonb_array_length(transfers)=0 then raise exception 'No hay sobrantes para registrar.'; end if;
 select min(allocated_net) into site_budget from public.contract_budget_allocations where contract_id=d.contract_id and installation_id=d.installation_id;
 if site_budget is not null then
  if exists(select 1 from public.dispatches dd join public.dispatch_lines dl on dl.dispatch_id=dd.id join public.materials m on m.id=dl.material_id where dd.campaign_id=d.campaign_id and dd.installation_id=d.installation_id and dd.status not in ('Anulado','Rechazado/No entregado') and (m.current_net_price is null or m.current_net_price<=0)) then
   raise exception 'Faltan costos para validar el presupuesto de la instalación.';
  end if;
  select coalesce(sum(m.current_net_price*(case when dd.delivered_at is not null then dl.delivered_qty else dl.required_qty end)),0)
   into used_net from public.dispatches dd join public.dispatch_lines dl on dl.dispatch_id=dd.id join public.materials m on m.id=dl.material_id
   where dd.campaign_id=d.campaign_id and dd.installation_id=d.installation_id and dd.status not in ('Anulado','Rechazado/No entregado');
  if used_net+transfer_net>site_budget then raise exception 'El sobrante supera el presupuesto asignado de la instalación.'; end if;
 end if;
 status_result:=public.register_dispatch_delivery_v2(p_dispatch_id,payload,p_recipient_name,p_recipient_rut,p_recipient_role,p_observations,p_signature);
 -- Amounts and signature are customer-visible; origin and reason are internal only.
 for entry in select value from jsonb_array_elements(p_lines) loop
  wanted:=(entry->>'delivered_qty')::numeric;
  update public.dispatch_lines set required_qty=wanted,delivered_qty=wanted
   where id=(entry->>'line_id')::uuid and dispatch_id=p_dispatch_id and required_qty<wanted;
 end loop;
 for source_id in select distinct (e->>'source_dispatch_id')::uuid from jsonb_array_elements(transfers) e loop
  update public.dispatches sd set status='Entrega parcial regularizada',updated_at=now()
   where sd.id=source_id and sd.status='Entrega parcial' and not exists(select 1 from public.dispatch_lines sl where sl.dispatch_id=sd.id and sl.pending_qty>0);
 end loop;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation)
 values(u,'Despachos','Utilizó sobrante del vehículo','dispatches',p_dispatch_id,jsonb_build_object('route_id',v_route_id,'transfers',transfers),btrim(p_carryover_reason));
 return status_result;
end
$$;

revoke all on function public.list_delivery_carryover_v1(uuid) from public,anon;
grant execute on function public.list_delivery_carryover_v1(uuid) to authenticated;
revoke all on function public.register_dispatch_delivery_carryover_v1(uuid,jsonb,text,text,text,text,text,text) from public,anon;
grant execute on function public.register_dispatch_delivery_carryover_v1(uuid,jsonb,text,text,text,text,text,text) to authenticated;

-- Revisión integrable 20261209175500_business_centers_master

-- Additive: current client labels stay untouched until an authorized user selects a center.
create or replace function public.is_business_center_rut(p_rut text) returns boolean
language plpgsql immutable strict set search_path = '' as $$
declare digits text; weight integer:=2; n integer:=0; i integer; check_digit integer;
begin
 if p_rut !~ '^[1-9][0-9]{0,7}-[0-9K]$' then return false; end if;
 digits:=split_part(p_rut,'-',1);
 for i in reverse length(digits)..1 loop
  n:=n+substring(digits from i for 1)::integer*weight;
  weight:=case when weight=7 then 2 else weight+1 end;
 end loop;
 check_digit:=11-(n % 11);
 return split_part(p_rut,'-',2)=case check_digit when 11 then '0' when 10 then 'K' else check_digit::text end;
end;
$$;

create table if not exists public.business_centers(
 id uuid primary key default gen_random_uuid(),
 name text not null check (name=btrim(name) and char_length(name) between 2 and 120),
 rut text not null unique check (public.is_business_center_rut(rut)),
 created_at timestamptz not null default now()
);
alter table public.business_centers enable row level security;
revoke all on table public.business_centers from anon,authenticated;
grant select, insert on table public.business_centers to authenticated;
do $policy$
begin
 if not exists (select 1 from pg_policies where schemaname='public' and tablename='business_centers' and policyname='business_centers_admin_read') then
  create policy business_centers_admin_read on public.business_centers for select to authenticated
 using (public.current_app_role() in ('Admin Total','Gerencia','Admin'));
 end if;
end
$policy$;
do $policy$
begin
 if not exists (select 1 from pg_policies where schemaname='public' and tablename='business_centers' and policyname='business_centers_manager_create') then
  create policy business_centers_manager_create on public.business_centers for insert to authenticated
 with check (public.current_app_role() in ('Admin Total','Gerencia'));
 end if;
end
$policy$;
alter table public.clients add column if not exists business_center_id uuid references public.business_centers(id);
create index if not exists clients_business_center_idx on public.clients(business_center_id) where business_center_id is not null;

-- Revisión integrable 20261209180500_receipt_buyer_center

-- Staged rollout: current Preview opts in with the recipient key; legacy clients can still receive.
-- Do not enforce this on old deploys until their UI supports the recipient field.
alter table public.receipts add column if not exists billing_recipient_rut text;
alter table public.receipts add column if not exists purchasing_center_id uuid references public.business_centers(id);

create or replace function public.receipt_known_buyer_v1(p_rut text) returns boolean
language sql stable security definer set search_path = ''
as $$
 select coalesce(public.current_app_role() in ('Admin Total','Admin','Bodega'),false)
  and exists(select 1 from public.business_centers c where c.rut=p_rut);
$$;
revoke all on function public.receipt_known_buyer_v1(text) from public,anon;
grant execute on function public.receipt_known_buyer_v1(text) to authenticated;

create or replace function public.enforce_receipt_billing_center_v1() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare center_id uuid;
begin
 if tg_op='UPDATE' then
  if old.inventory_posted then
   if new.billing_recipient_rut is distinct from old.billing_recipient_rut
     or new.purchasing_center_id is distinct from old.purchasing_center_id
     or new.document_type is distinct from old.document_type then
    raise exception 'El RUT receptor de una factura ingresada no se puede cambiar.';
   end if;
   return new;
  end if;
 end if;
 if coalesce(new.document_type,'Factura')='Factura' and new.billing_recipient_rut is not null then
  select c.id into center_id from public.business_centers c where c.rut=new.billing_recipient_rut for key share;
  if center_id is null then raise exception 'El RUT receptor de la factura no pertenece a un centro de negocio registrado.'; end if;
  new.purchasing_center_id:=center_id;
 else
  new.billing_recipient_rut:=null;
  new.purchasing_center_id:=null;
 end if;
 return new;
end;
$$;
revoke all on function public.enforce_receipt_billing_center_v1() from public,anon,authenticated;
create or replace trigger receipt_billing_center_v1 before insert or update of billing_recipient_rut,purchasing_center_id,document_type,inventory_posted
on public.receipts for each row execute function public.enforce_receipt_billing_center_v1();

CREATE OR REPLACE FUNCTION public.register_receipt_v2(p_document jsonb, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_user uuid:=auth.uid(); v_role text; v_id uuid; v_po uuid:=nullif(p_document->>'purchase_order_id','')::uuid;
 v_supplier uuid:=nullif(p_document->>'supplier_id','')::uuid; v_line jsonb; v_pol record;
 v_net numeric:=(p_document->>'document_net')::numeric; v_vat numeric:=(p_document->>'vat_amount')::numeric;
 v_total numeric:=(p_document->>'document_total')::numeric; v_sum numeric:=0; v_qty numeric; v_price numeric;
 v_rut text; v_existing public.receipts%rowtype; v_payload jsonb;
 v_shipping text:=coalesce(p_document->>'shipping_condition','Incluido');
 v_freight numeric:=coalesce((p_document->>'freight_net')::numeric,0);
begin
 select role into v_role from public.user_profiles where id=v_user and active;
 if v_user is null or v_role is null or v_role not in ('Admin Total','Admin','Bodega','Finanzas','Gerencia') then raise exception 'No autorizado'; end if;
 if v_po is not null and v_role not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado para recepción contra OC'; end if;
 if p_document ? 'billing_recipient_rut' and p_document->>'document_type'='Factura'
  and nullif(btrim(p_document->>'billing_recipient_rut'),'') is null then
  raise exception 'Confirma el RUT receptor que figura en la factura.';
 end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Detalle inválido'; end if;
 if jsonb_array_length(p_lines) not between 1 and 500 then raise exception 'Detalle vacío o excesivo'; end if;
 if v_net is null or v_vat is null or v_total is null or least(v_net,v_vat,v_total)<0 or
    v_net::text in ('NaN','Infinity','-Infinity') or v_vat::text in ('NaN','Infinity','-Infinity') or
    v_total::text in ('NaN','Infinity','-Infinity') or abs(v_net+v_vat-v_total)>1 then raise exception 'Importes inválidos'; end if;
 if coalesce(p_document->>'document_type','') not in ('Factura','Boleta','Guía de despacho','Otro') or
    nullif(btrim(p_document->>'document_folio'),'') is null or length(btrim(p_document->>'document_folio'))>100 or
    coalesce(p_document->>'document_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Documento incompleto'; end if;
 if v_shipping not in ('Incluido','Por pagar','Retiro') or v_freight<0 or v_freight::text in ('NaN','Infinity','-Infinity') or
  (v_shipping='Por pagar' and v_freight<=0) then raise exception 'Flete inválido'; end if;
 if v_po is not null then select supplier_id into v_supplier from public.purchase_orders where id=v_po; end if;
 select upper(regexp_replace(rut,'[^0-9kK]','','g')) into v_rut from public.suppliers where id=v_supplier and active;
 if v_rut is null then raise exception 'Proveedor inactivo o inexistente'; end if;
 if nullif(btrim(coalesce(p_document->>'supplier_rut','')),'') is not null and
  upper(regexp_replace(p_document->>'supplier_rut','[^0-9kK]','','g'))<>v_rut then
  raise exception 'El RUT del emisor de la factura no corresponde al proveedor de la OC'; end if;
 v_payload:=jsonb_build_object('document',p_document,'lines',p_lines);
 perform pg_advisory_xact_lock(hashtextextended(v_rut||':'||(p_document->>'document_type')||':'||upper(btrim(p_document->>'document_folio')),0));
 select * into v_existing from public.receipts where issuer_rut=v_rut and document_type=p_document->>'document_type' and upper(btrim(document_folio))=upper(btrim(p_document->>'document_folio'));
 if found then
  if v_existing.registration_payload=v_payload then return v_existing.id; end if;
  raise exception 'Documento ya registrado con contenido diferente';
 end if;
 if v_po is not null then
  -- Bodega may read an OC, but cannot UPDATE it; an advisory lock preserves RLS.
  perform pg_advisory_xact_lock(hashtextextended(v_po::text,0));
  select supplier_id into v_supplier from public.purchase_orders where id=v_po and status not in
   ('Cerrada','Cerrada incompleta','Anulada','Cancelada','Finalizada','Recepcionada');
  if not found then raise exception 'OC cerrada o inexistente'; end if;
  if exists(select 1 from public.receipts where purchase_order_id=v_po) then raise exception 'La OC ya tiene documento'; end if;
 elsif length(btrim(coalesce(p_document->>'no_oc_reason','')))<8 then raise exception 'Justificación sin OC obligatoria'; end if;
 if not exists(select 1 from public.suppliers where id=v_supplier and active) then raise exception 'Proveedor inactivo o inexistente'; end if;
 if exists(select 1 from jsonb_array_elements(p_lines) l group by
  coalesce(l->>'purchase_order_line_id',l->>'material_id') having count(*)>1) then raise exception 'Líneas duplicadas'; end if;
 for v_line in select * from jsonb_array_elements(p_lines) loop
  v_qty:=(v_line->>'received_qty')::numeric; v_price:=(v_line->>'actual_unit_net')::numeric;
  if v_qty is null or v_price is null or v_qty<=0 or v_price<0 or v_qty::text in ('NaN','Infinity','-Infinity') or v_price::text in ('NaN','Infinity','-Infinity') then raise exception 'Cantidad o precio inválido'; end if;
  if not exists(select 1 from public.materials where id=(v_line->>'material_id')::uuid and active) then raise exception 'Material inactivo o inexistente'; end if;
  if v_po is not null then
   if nullif(v_line->>'purchase_order_line_id','') is not null then
    select * into v_pol from public.purchase_order_lines where id=(v_line->>'purchase_order_line_id')::uuid and purchase_order_id=v_po;
    if not found or v_pol.material_id is distinct from (v_line->>'material_id')::uuid then raise exception 'Material ajeno a OC'; end if;
   elsif length(btrim(coalesce(v_line->>'difference_note','')))<8 then
    raise exception 'Producto adicional requiere identificación y explicación';
   end if;
  end if;
  v_sum:=v_sum+v_qty*v_price;
 end loop;
 if abs(v_sum-v_net)>1 then raise exception 'Neto de líneas no coincide con factura'; end if;
 insert into public.receipts(billing_recipient_rut,registration_payload,purchase_order_id,supplier_id,document_type,document_folio,document_date,document_net,document_total,
 invoice_number,invoice_date,invoice_net,vat_amount,no_oc_reason,status,reconciliation_status,inventory_posted,received_by,received_at,shipping_condition,freight_net)
 values(nullif(btrim(p_document->>'billing_recipient_rut'),''),null,v_po,v_supplier,p_document->>'document_type',btrim(p_document->>'document_folio'),(p_document->>'document_date')::date,v_net,v_total,
 case when p_document->>'document_type'='Factura' then btrim(p_document->>'document_folio') end,(p_document->>'document_date')::date,v_net,v_vat,
 p_document->>'no_oc_reason','Pendiente cotejo','Pendiente cotejo',false,v_user,now(),v_shipping,case when v_shipping='Por pagar' then v_freight else 0 end) returning id into v_id;
 insert into public.receipt_lines(receipt_id,purchase_order_line_id,material_id,received_qty,actual_unit_net,line_net)
 select v_id,case when v_po is not null then (l->>'purchase_order_line_id')::uuid end,(l->>'material_id')::uuid,
 (l->>'received_qty')::numeric,(l->>'actual_unit_net')::numeric,(l->>'received_qty')::numeric*(l->>'actual_unit_net')::numeric
 from jsonb_array_elements(p_lines) l;
 update public.receipts set registration_payload=v_payload where id=v_id;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data)
 select v_user,coalesce(full_name,email),'Recepción','Registrar documento pendiente de cotejo','receipts',v_id,p_document
 from public.user_profiles where id=v_user;
 return v_id;
end $function$;

-- Revisión integrable 20261209182000_allow_empty_business_centers

create or replace function public.receipt_known_buyer_v1(p_rut text) returns boolean
language sql stable security definer set search_path = ''
as $$
 select coalesce(public.current_app_role() in ('Admin Total','Admin','Bodega'),false)
  and coalesce(public.is_business_center_rut(p_rut),false)
  and (not exists(select 1 from public.business_centers) or exists(select 1 from public.business_centers c where c.rut=p_rut));
$$;
revoke all on function public.receipt_known_buyer_v1(text) from public,anon;
grant execute on function public.receipt_known_buyer_v1(text) to authenticated;

create or replace function public.enforce_receipt_billing_center_v1() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare center_id uuid;
begin
 if tg_op='UPDATE' then
  if old.inventory_posted then
   if new.billing_recipient_rut is distinct from old.billing_recipient_rut
     or new.purchasing_center_id is distinct from old.purchasing_center_id
     or new.document_type is distinct from old.document_type then
    raise exception 'El RUT receptor de una factura ingresada no se puede cambiar.';
   end if;
   return new;
  end if;
 end if;
 if coalesce(new.document_type,'Factura')='Factura' and new.billing_recipient_rut is not null then
  if not public.is_business_center_rut(new.billing_recipient_rut) then raise exception 'El RUT receptor de la factura no es válido.'; end if;
  lock table public.business_centers in share mode;
  select c.id into center_id from public.business_centers c where c.rut=new.billing_recipient_rut;
  if center_id is null and exists(select 1 from public.business_centers) then raise exception 'El RUT receptor de la factura no pertenece a un centro de negocio registrado.'; end if;
  new.purchasing_center_id:=center_id;
 else
  new.billing_recipient_rut:=null;
  new.purchasing_center_id:=null;
 end if;
 return new;
end;
$$;

-- Revisión integrable 20261209234000_receipt_installments

-- Opt-in partial purchase receipts. Apply only in QA until operator acceptance.
-- Old clients preserve one-document behavior. A split order is serialized and
-- can have at most one receipt pending posting; identity/folio uniqueness stays.

alter table public.receipts add column if not exists receipt_installment boolean not null default false;

create unique index if not exists receipts_one_legacy_document_per_order_v3
 on public.receipts(purchase_order_id) where purchase_order_id is not null and not receipt_installment;
create unique index if not exists receipts_one_unposted_document_per_order_v3
 on public.receipts(purchase_order_id) where purchase_order_id is not null and not inventory_posted;

create or replace function public.guard_receipt_installment_v1() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if new.receipt_installment is distinct from old.receipt_installment or
     (new.purchase_order_id is distinct from old.purchase_order_id and (old.purchase_order_id is not null or new.purchase_order_id is not null)) then
   raise exception 'No se puede reclasificar la orden de un documento registrado';
  end if;
  return new;
 end if;
 if new.receipt_installment and (new.purchase_order_id is null or public.current_app_role() is distinct from 'Admin Total') then
  raise exception 'Recepción parcial no autorizada';
 end if;
 if new.purchase_order_id is null then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.purchase_order_id::text,0));
 if exists(select 1 from public.receipts where purchase_order_id=new.purchase_order_id
      and (not receipt_installment or not inventory_posted or not new.receipt_installment)) then
  raise exception 'La OC ya tiene documento pendiente o no admite otra recepción';
 end if;
 return new;
end $$;
revoke all on function public.guard_receipt_installment_v1() from public,anon,authenticated;
create or replace trigger receipt_installment_guard_v1 before insert or update of receipt_installment,purchase_order_id
 on public.receipts for each row execute function public.guard_receipt_installment_v1();

CREATE OR REPLACE FUNCTION public.register_receipt_v2(p_document jsonb, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_user uuid:=auth.uid(); v_role text; v_id uuid; v_po uuid:=nullif(p_document->>'purchase_order_id','')::uuid;
 v_supplier uuid:=nullif(p_document->>'supplier_id','')::uuid; v_line jsonb; v_pol record;
 v_net numeric:=(p_document->>'document_net')::numeric; v_vat numeric:=(p_document->>'vat_amount')::numeric;
 v_total numeric:=(p_document->>'document_total')::numeric; v_sum numeric:=0; v_qty numeric; v_price numeric;
 v_rut text; v_existing public.receipts%rowtype; v_payload jsonb; v_installment boolean:=false;
 v_shipping text:=coalesce(p_document->>'shipping_condition','Incluido');
 v_freight numeric:=coalesce((p_document->>'freight_net')::numeric,0);
begin
 select role into v_role from public.user_profiles where id=v_user and active;
 if v_user is null or v_role is null or v_role not in ('Admin Total','Admin','Bodega','Finanzas','Gerencia') then raise exception 'No autorizado'; end if;
 if v_po is not null and v_role not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado para recepción contra OC'; end if;
 if p_document ? 'billing_recipient_rut' and p_document->>'document_type'='Factura'
  and nullif(btrim(p_document->>'billing_recipient_rut'),'') is null then
  raise exception 'Confirma el RUT receptor que figura en la factura.';
 end if;
 if p_document ? 'keep_purchase_order_open' and jsonb_typeof(p_document->'keep_purchase_order_open') is distinct from 'boolean' then raise exception 'Decisión de saldo inválida'; end if;
 if coalesce(p_document->'keep_purchase_order_open'='true'::jsonb,false) and (v_po is null or v_role<>'Admin Total') then raise exception 'Recepción parcial no autorizada'; end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Detalle inválido'; end if;
 if jsonb_array_length(p_lines) not between 1 and 500 then raise exception 'Detalle vacío o excesivo'; end if;
 if v_net is null or v_vat is null or v_total is null or least(v_net,v_vat,v_total)<0 or
    v_net::text in ('NaN','Infinity','-Infinity') or v_vat::text in ('NaN','Infinity','-Infinity') or
    v_total::text in ('NaN','Infinity','-Infinity') or abs(v_net+v_vat-v_total)>1 then raise exception 'Importes inválidos'; end if;
 if coalesce(p_document->>'document_type','') not in ('Factura','Boleta','Guía de despacho','Otro') or
    nullif(btrim(p_document->>'document_folio'),'') is null or length(btrim(p_document->>'document_folio'))>100 or
    coalesce(p_document->>'document_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Documento incompleto'; end if;
 if v_shipping not in ('Incluido','Por pagar','Retiro') or v_freight<0 or v_freight::text in ('NaN','Infinity','-Infinity') or
  (v_shipping='Por pagar' and v_freight<=0) then raise exception 'Flete inválido'; end if;
 if v_po is not null then select supplier_id into v_supplier from public.purchase_orders where id=v_po; end if;
 select upper(regexp_replace(rut,'[^0-9kK]','','g')) into v_rut from public.suppliers where id=v_supplier and active;
 if v_rut is null then raise exception 'Proveedor inactivo o inexistente'; end if;
 if nullif(btrim(coalesce(p_document->>'supplier_rut','')),'') is not null and
  upper(regexp_replace(p_document->>'supplier_rut','[^0-9kK]','','g'))<>v_rut then
  raise exception 'El RUT del emisor de la factura no corresponde al proveedor de la OC'; end if;
 v_payload:=jsonb_build_object('document',p_document,'lines',p_lines);
 perform pg_advisory_xact_lock(hashtextextended(v_rut||':'||(p_document->>'document_type')||':'||upper(btrim(p_document->>'document_folio')),0));
 select * into v_existing from public.receipts where issuer_rut=v_rut and document_type=p_document->>'document_type' and upper(btrim(document_folio))=upper(btrim(p_document->>'document_folio'));
 if found then
  if v_existing.registration_payload=v_payload then return v_existing.id; end if;
  raise exception 'Documento ya registrado con contenido diferente';
 end if;
 if v_po is not null then
  -- Bodega may read an OC, but cannot UPDATE it; an advisory lock preserves RLS.
  perform pg_advisory_xact_lock(hashtextextended(v_po::text,0));
  select supplier_id into v_supplier from public.purchase_orders where id=v_po and status not in
   ('Cerrada','Cerrada incompleta','Anulada','Cancelada','Finalizada','Recepcionada');
  if not found then raise exception 'OC cerrada o inexistente'; end if;
  if exists(select 1 from public.receipts where purchase_order_id=v_po and (not inventory_posted or not receipt_installment)) then
   raise exception 'La OC ya tiene documento pendiente o no admite otra recepción';
  end if;
  v_installment:=coalesce(p_document->'keep_purchase_order_open'='true'::jsonb,false)
   or exists(select 1 from public.receipts where purchase_order_id=v_po and receipt_installment and inventory_posted);
  if v_installment and v_role<>'Admin Total' then raise exception 'Recepción parcial no autorizada'; end if;
 elsif length(btrim(coalesce(p_document->>'no_oc_reason','')))<8 then raise exception 'Justificación sin OC obligatoria'; end if;
 if not exists(select 1 from public.suppliers where id=v_supplier and active) then raise exception 'Proveedor inactivo o inexistente'; end if;
 if exists(select 1 from jsonb_array_elements(p_lines) l group by
  coalesce(l->>'purchase_order_line_id',l->>'material_id') having count(*)>1) then raise exception 'Líneas duplicadas'; end if;
 for v_line in select * from jsonb_array_elements(p_lines) loop
  v_qty:=(v_line->>'received_qty')::numeric; v_price:=(v_line->>'actual_unit_net')::numeric;
  if v_qty is null or v_price is null or v_qty<=0 or v_price<0 or v_qty::text in ('NaN','Infinity','-Infinity') or v_price::text in ('NaN','Infinity','-Infinity') then raise exception 'Cantidad o precio inválido'; end if;
  if not exists(select 1 from public.materials where id=(v_line->>'material_id')::uuid and active) then raise exception 'Material inactivo o inexistente'; end if;
  if v_po is not null then
   if nullif(v_line->>'purchase_order_line_id','') is not null then
    select * into v_pol from public.purchase_order_lines where id=(v_line->>'purchase_order_line_id')::uuid and purchase_order_id=v_po;
    if not found or v_pol.material_id is distinct from (v_line->>'material_id')::uuid then raise exception 'Material ajeno a OC'; end if;
   elsif length(btrim(coalesce(v_line->>'difference_note','')))<8 then
    raise exception 'Producto adicional requiere identificación y explicación';
   end if;
  end if;
  v_sum:=v_sum+v_qty*v_price;
 end loop;
 if abs(v_sum-v_net)>1 then raise exception 'Neto de líneas no coincide con factura'; end if;
 insert into public.receipts(receipt_installment,billing_recipient_rut,registration_payload,purchase_order_id,supplier_id,document_type,document_folio,document_date,document_net,document_total,
 invoice_number,invoice_date,invoice_net,vat_amount,no_oc_reason,status,reconciliation_status,inventory_posted,received_by,received_at,shipping_condition,freight_net)
 values(v_installment,nullif(btrim(p_document->>'billing_recipient_rut'),''),null,v_po,v_supplier,p_document->>'document_type',btrim(p_document->>'document_folio'),(p_document->>'document_date')::date,v_net,v_total,
 case when p_document->>'document_type'='Factura' then btrim(p_document->>'document_folio') end,(p_document->>'document_date')::date,v_net,v_vat,
 p_document->>'no_oc_reason','Pendiente cotejo','Pendiente cotejo',false,v_user,now(),v_shipping,case when v_shipping='Por pagar' then v_freight else 0 end) returning id into v_id;
 insert into public.receipt_lines(receipt_id,purchase_order_line_id,material_id,received_qty,actual_unit_net,line_net)
 select v_id,case when v_po is not null then (l->>'purchase_order_line_id')::uuid end,(l->>'material_id')::uuid,
 (l->>'received_qty')::numeric,(l->>'actual_unit_net')::numeric,(l->>'received_qty')::numeric*(l->>'actual_unit_net')::numeric
 from jsonb_array_elements(p_lines) l;
 update public.receipts set registration_payload=v_payload where id=v_id;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data)
 select v_user,coalesce(full_name,email),'Recepción','Registrar documento pendiente de cotejo','receipts',v_id,p_document
 from public.user_profiles where id=v_user;
 return v_id;
end $function$;

create or replace function public.reconcile_receipt_v2(p_receipt_id uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 v_user uuid:=auth.uid(); v_role text; r public.receipts%rowtype; l record; po public.purchase_orders%rowtype;
 v_diff boolean:=false; v_status text; v_order_status text; v_outstanding numeric:=0;
 v_stock numeric; v_old numeric; v_weighted numeric; v_count integer; v_order_id uuid; v_keep_open boolean:=false;
begin
 select role into v_role from public.user_profiles where id=v_user and active;
 if v_user is null or v_role is null or v_role not in ('Admin Total','Gerencia','Finanzas') then raise exception 'No autorizado para cotejar'; end if;
 select purchase_order_id into v_order_id from public.receipts where id=p_receipt_id;
 if not found then raise exception 'Documento no encontrado'; end if;
 if v_order_id is not null then perform pg_advisory_xact_lock(hashtextextended(v_order_id::text,0)); end if;
 select * into r from public.receipts where id=p_receipt_id for update;
 if not found then raise exception 'Documento no encontrado'; end if;
 if r.inventory_posted then
  select status into v_order_status from public.purchase_orders where id=r.purchase_order_id;
  return jsonb_build_object('ok',true,'status',r.reconciliation_status,'purchaseOrderId',r.purchase_order_id,'orderStatus',v_order_status,'alreadyPosted',true);
 end if;
 select count(*) into v_count from public.receipt_lines where receipt_id=r.id;
 if v_count=0 then raise exception 'Documento sin productos recibidos'; end if;
 if r.document_net<0 or r.vat_amount<0 or r.document_total<0 or r.document_net::text in ('NaN','Infinity','-Infinity') or
  r.vat_amount::text in ('NaN','Infinity','-Infinity') or r.document_total::text in ('NaN','Infinity','-Infinity') then raise exception 'Importes inválidos'; end if;
 if exists(select 1 from public.receipt_lines rl join public.inventory_movements im on im.receipt_line_id=rl.id where rl.receipt_id=r.id) then raise exception 'Movimientos previos: requiere regularización'; end if;
 if r.purchase_order_id is not null then
  select * into po from public.purchase_orders where id=r.purchase_order_id for update;
  if not found or po.status in ('Anulada','Cancelada','Cerrada','Cerrada incompleta','Finalizada','Recepcionada') then raise exception 'OC cerrada o inexistente'; end if;
  if exists(select 1 from public.receipts other where other.purchase_order_id=po.id and other.id<>r.id
     and (not other.inventory_posted or not other.receipt_installment or not r.receipt_installment)) then
   raise exception 'OC con documento previo incompatible: requiere revisión';
  end if;
  v_keep_open:=r.receipt_installment and coalesce(r.registration_payload->'document'->'keep_purchase_order_open'='true'::jsonb,false);
  if exists(select 1 from public.receipt_lines rl left join public.purchase_order_lines pol on pol.id=rl.purchase_order_line_id
    where rl.receipt_id=r.id and rl.purchase_order_line_id is not null and (pol.id is null or pol.purchase_order_id<>po.id or pol.material_id is distinct from rl.material_id)) then raise exception 'Material o cantidad ajena a OC'; end if;
  if exists(select 1 from public.receipt_lines where receipt_id=r.id and purchase_order_line_id is null) then v_diff:=true; end if;
  with previous as (
   select x.purchase_order_line_id,sum(x.received_qty) as qty
   from public.receipt_lines x join public.receipts rr on rr.id=x.receipt_id
   where rr.purchase_order_id=po.id and rr.id<>r.id and rr.inventory_posted
   group by x.purchase_order_line_id
  ), comparison as (
   select pol.ordered_qty,pol.unit_net_price,coalesce(pr.qty,0) as before_qty,
    coalesce(rl.received_qty,0) as now_qty,rl.actual_unit_net as now_price
   from public.purchase_order_lines pol
   left join previous pr on pr.purchase_order_line_id=pol.id
   left join public.receipt_lines rl on rl.purchase_order_line_id=pol.id and rl.receipt_id=r.id
   where pol.purchase_order_id=po.id
  )
  select coalesce(sum(greatest(ordered_qty-before_qty-now_qty,0)),0),
   v_diff or coalesce(bool_or(before_qty+now_qty<>ordered_qty or (now_qty>0 and now_price<>unit_net_price)),false)
    or abs(coalesce(sum(greatest(ordered_qty-before_qty,0)*unit_net_price),0)-r.document_net)>1
   into v_outstanding,v_diff from comparison;
 elsif length(btrim(coalesce(r.no_oc_reason,'')))<8 then raise exception 'Justificación sin OC obligatoria'; end if;
 if exists(select 1 from public.receipt_lines where receipt_id=r.id and
  (received_qty<=0 or actual_unit_net<0 or received_qty::text in ('NaN','Infinity','-Infinity') or actual_unit_net::text in ('NaN','Infinity','-Infinity') or abs(line_net-received_qty*actual_unit_net)>1)) then raise exception 'Líneas inválidas'; end if;
 if abs(r.document_net+r.vat_amount-r.document_total)>1 then raise exception 'Totales no coinciden'; end if;
 if abs((select sum(received_qty*actual_unit_net) from public.receipt_lines where receipt_id=r.id)-r.document_net)>1 then
  raise exception 'Neto de líneas no coincide con factura';
 end if;
 -- Stable lock order serializes price updates between receipts of the same materials.
 perform m.id from public.materials m where m.id in (select material_id from public.receipt_lines where receipt_id=r.id) order by m.id for update;
 v_status:=case when r.purchase_order_id is null then 'Confirmada sin OC' when v_diff then 'Con diferencia' else 'Conforme' end;
 update public.receipts set inventory_posted=true,reconciliation_status=v_status,status=v_status,reconciled_by=v_user,reconciled_at=now() where id=r.id;
 if not found then raise exception 'No se pudo confirmar el documento'; end if;
 for l in select * from public.receipt_lines where receipt_id=r.id order by material_id,id loop
  select current_net_price into v_old from public.materials where id=l.material_id;
  if not found then raise exception 'Material no encontrado'; end if;
  select greatest(coalesce(sum(signed_quantity),0),0) into v_stock from public.inventory_movements where material_id=l.material_id;
  v_weighted:=(v_stock*v_old+l.received_qty*l.actual_unit_net)/(v_stock+l.received_qty);
  insert into public.inventory_movements(material_id,receipt_line_id,movement_type,quantity,signed_quantity,created_by,observation)
   values(l.material_id,l.id,'receipt',l.received_qty,l.received_qty,v_user,'Documento '||coalesce(r.document_folio,'sin folio'));
  update public.materials set current_net_price=round(v_weighted,4),price_review_required=false,
   price_source_note='Promedio ponderado actualizado con documento '||coalesce(r.document_folio,'validado'),updated_at=now() where id=l.material_id;
  if not found then raise exception 'No se pudo actualizar el precio del material'; end if;
 end loop;
 if r.purchase_order_id is not null then
  v_order_status:=case when v_outstanding>0 and v_keep_open then po.status when v_outstanding>0 then 'Cerrada incompleta' else 'Cerrada' end;
  update public.purchase_orders set status=v_order_status where id=po.id;
  if not found then raise exception 'No se pudo cerrar la OC'; end if;
 end if;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data)
 select v_user,coalesce(full_name,email),'Finanzas','Cotejar documento y cargar inventario','receipts',r.id,
  jsonb_build_object('status',v_status,'inventory_posted',true,'outstanding',v_outstanding) from public.user_profiles where id=v_user;
 return jsonb_build_object('ok',true,'status',v_status,'purchaseOrderId',r.purchase_order_id,'orderStatus',v_order_status,'outstanding',v_outstanding,'keptOpen',v_keep_open and v_outstanding>0,'alreadyPosted',false);
end $$;

create or replace function public.confirm_receipt_once_v3(p_document jsonb,p_lines jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 v_user uuid:=auth.uid(); v_role text; v_id uuid; v_result jsonb;
begin
 select role into v_role from public.user_profiles where id=v_user and active;
 if v_user is null or v_role is distinct from 'Admin Total' then
  raise exception 'Confirmación única habilitada exclusivamente para Admin Total en el piloto aislado';
 end if;
 -- Both operations execute in the same transaction. Any failure rolls back receipt, movements, prices and PO state.
 if p_document ? 'pending_resolution' and jsonb_typeof(p_document->'pending_resolution')<>'array' then
  raise exception 'Decisiones de saldo inválidas';
 end if;
 if exists(select 1 from jsonb_array_elements(coalesce(p_document->'pending_resolution','[]'::jsonb)) x
  where coalesce(x->>'decision','') not in ('acumular','mismo','otro')
     or coalesce(x->>'purchase_order_line_id','') !~ '^[0-9a-fA-F-]{36}$') then
  raise exception 'El destino de los faltantes es inválido';
 end if;
 if coalesce(p_document->'keep_purchase_order_open'='true'::jsonb,false) and
    jsonb_array_length(coalesce(p_document->'pending_resolution','[]'::jsonb))>0 then
  raise exception 'Elige conservar el saldo en esta OC o derivarlo a otra compra, no ambos';
 end if;
 v_id:=public.register_receipt_v2(p_document,p_lines);
 v_result:=public.reconcile_receipt_v2(v_id);
 if not coalesce((v_result->>'alreadyPosted')::boolean,false) and
    jsonb_array_length(coalesce(p_document->'pending_resolution','[]'::jsonb))>0 then
   if exists(select 1 from jsonb_array_elements(p_document->'pending_resolution') x
    where not exists(select 1 from public.purchase_order_lines pol
      join public.receipts r on pol.purchase_order_id=r.purchase_order_id
      where r.id=v_id and pol.id=(x->>'purchase_order_line_id')::uuid)) then
    raise exception 'Saldo ajeno a la OC';
   end if;
   insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data)
   select v_user,coalesce(full_name,email),'Recepción','Destino de faltantes de factura','receipts',v_id,
     jsonb_build_object('pending_resolution',p_document->'pending_resolution')
   from public.user_profiles where id=v_user;
 end if;
 return v_result||jsonb_build_object('id',v_id);
end $$;
revoke all on function public.confirm_receipt_once_v3(jsonb,jsonb) from public,anon;
grant execute on function public.confirm_receipt_once_v3(jsonb,jsonb) to authenticated;

-- Revisión integrable 20261210001000_dispatch_finance_snapshots

-- Immutable cost attribution for new confirmations only. Do not backfill historical guides
-- from today's product catalog or recalculate stock. This is an operational snapshot.
create table if not exists public.dispatch_line_finance_snapshots (
 dispatch_line_id uuid primary key references public.dispatch_lines(id),
 client_id uuid not null references public.clients(id),
 business_center_id uuid references public.business_centers(id),
 business_center_name text,
 quantity numeric not null check (quantity >= 0 and quantity::text not in ('NaN','Infinity','-Infinity')),
 unit text,
 unit_net numeric check (unit_net > 0 and unit_net::text not in ('NaN','Infinity','-Infinity')),
 cost_version integer not null check(cost_version=1),
 confirmed_at timestamptz not null,
 check ((business_center_id is null) = (business_center_name is null))
);
alter table public.dispatch_line_finance_snapshots enable row level security;
revoke all on public.dispatch_line_finance_snapshots from public,anon,authenticated;
grant select on public.dispatch_line_finance_snapshots to authenticated;
do $policy$
begin
 if not exists (select 1 from pg_policies where schemaname='public' and tablename='dispatch_line_finance_snapshots' and policyname='dispatch_cost_finance_select') then
  create policy dispatch_cost_finance_select on public.dispatch_line_finance_snapshots
 for select to authenticated using (public.current_app_role() in ('Admin Total','Gerencia','Admin','Finanzas'));
 end if;
end
$policy$;

create or replace function public.capture_dispatch_finance_snapshot_v1() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.delivered_at is not null or new.delivered_at is null
  or new.status not in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado','Entregado') then
  return new;
 end if;
 insert into public.dispatch_line_finance_snapshots
  (dispatch_line_id,client_id,business_center_id,business_center_name,quantity,unit,unit_net,cost_version,confirmed_at)
 select l.id,c.client_id,b.id,b.name,l.delivered_qty,nullif(btrim(m.unit),''),
  case when m.current_net_price>0 and m.current_net_price::text not in ('NaN','Infinity','-Infinity') then m.current_net_price end,
  1,new.delivered_at
 from public.dispatch_lines l
 join public.materials m on m.id=l.material_id
 join public.contracts c on c.id=new.contract_id
 join public.clients cl on cl.id=c.client_id
 left join public.business_centers b on b.id=cl.business_center_id
 where l.dispatch_id=new.id and l.delivered_qty is not null
 on conflict (dispatch_line_id) do nothing;
 return new;
end;
$$;
revoke all on function public.capture_dispatch_finance_snapshot_v1() from public,anon,authenticated;
create or replace trigger capture_dispatch_finance_snapshot
 after update of delivered_at,status on public.dispatches
 for each row execute function public.capture_dispatch_finance_snapshot_v1();

-- Revisión integrable 20261210213000_delivery_signed_outbox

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

commit;
