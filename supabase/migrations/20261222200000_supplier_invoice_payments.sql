-- Solo facturas y pagos acordados. No habilita el motor económico opcional,
-- no cambia recepción ni inventario y no reescribe documentos existentes.
begin;
create table public.ac_factura_credito (
 factura_id uuid primary key references public.receipts(id) on delete restrict,
 condicion_pago text not null check(condicion_pago in ('Contado','Crédito','Sin Costo')),
 dias_credito integer not null check(dias_credito between 0 and 3650),
 fecha_emision date,
 fecha_recepcion_sii date,
 fecha_vencimiento date generated always as
  (case when fecha_recepcion_sii is not null then
   case when condicion_pago='Crédito' then fecha_recepcion_sii+dias_credito when condicion_pago='Contado' then fecha_recepcion_sii end
   end) stored,
 fecha_limite_reclamo date generated always as (fecha_recepcion_sii+8) stored,
 actualizado_en timestamptz not null default now()
);
create table public.ac_factura_pagos (
 id uuid primary key default gen_random_uuid(),
 factura_id uuid not null references public.receipts(id) on delete restrict,
 monto_clp numeric(16,2) not null check(monto_clp>0),
 fecha_pago date not null,
 referencia text not null check(length(btrim(referencia)) between 1 and 250),
 acreditado boolean not null default true check(acreditado),
 creado_por uuid not null default auth.uid(),
 creado_en timestamptz not null default now()
);
create unique index ac_pago_referencia_unica on public.ac_factura_pagos(factura_id,lower(btrim(referencia)));
alter table public.ac_factura_credito enable row level security;
alter table public.ac_factura_pagos enable row level security;
create function public.alemsi_invoice_finance_role_v1() returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.user_profiles u where u.id=(select auth.uid()) and u.active and u.role::text in ('Admin Total','Gerencia','Admin','Finanzas'));
$$;
revoke all on function public.alemsi_invoice_finance_role_v1() from public,anon;
grant execute on function public.alemsi_invoice_finance_role_v1() to authenticated;
create policy ac_facturas_leer on public.ac_factura_credito for select to authenticated using(public.alemsi_invoice_finance_role_v1() and exists(select 1 from public.receipts r where r.id=factura_id));
create policy ac_facturas_crear on public.ac_factura_credito for insert to authenticated with check(public.alemsi_invoice_finance_role_v1() and exists(select 1 from public.receipts r where r.id=factura_id and lower(coalesce(r.document_type,'')) like '%factura%'));
create policy ac_facturas_editar on public.ac_factura_credito for update to authenticated using(public.alemsi_invoice_finance_role_v1() and exists(select 1 from public.receipts r where r.id=factura_id)) with check(public.alemsi_invoice_finance_role_v1() and exists(select 1 from public.receipts r where r.id=factura_id and lower(coalesce(r.document_type,'')) like '%factura%'));
create policy ac_pagos_leer on public.ac_factura_pagos for select to authenticated using(public.alemsi_invoice_finance_role_v1() and exists(select 1 from public.receipts r where r.id=factura_id));
create policy ac_pagos_crear on public.ac_factura_pagos for insert to authenticated with check(public.alemsi_invoice_finance_role_v1() and creado_por=auth.uid() and exists(select 1 from public.receipts r where r.id=factura_id and lower(coalesce(r.document_type,'')) like '%factura%'));
revoke all on public.ac_factura_credito,public.ac_factura_pagos from public,anon,authenticated;
grant select,insert,update on public.ac_factura_credito to authenticated;
grant select,insert on public.ac_factura_pagos to authenticated;
create schema if not exists alemsi_invoice_private;
revoke all on schema alemsi_invoice_private from public,anon,authenticated;
-- El bloqueo de la factura serializa los abonos concurrentes, sin conceder
-- permiso UPDATE sobre recibos al perfil de Finanzas.
create function alemsi_invoice_private.validate_payment_v1() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_total numeric;v_paid numeric;v_type text;
begin
 if not public.alemsi_invoice_finance_role_v1() or new.creado_por is distinct from auth.uid() then
  raise exception using errcode='42501',message='Sin autorización para registrar pagos';
 end if;
 if new.fecha_pago>(now() at time zone 'America/Santiago')::date then raise exception 'Fecha de pago futura'; end if;
 select r.document_total,r.document_type into v_total,v_type from public.receipts r where r.id=new.factura_id for update;
 if v_total is null or v_total<=0 or lower(coalesce(v_type,'')) not like '%factura%' then raise exception 'Factura sin total válido'; end if;
 select coalesce(sum(p.monto_clp),0) into v_paid from public.ac_factura_pagos p where p.factura_id=new.factura_id and p.acreditado;
 if v_paid+new.monto_clp>v_total then raise exception 'Pago supera el saldo de la factura'; end if;
 return new;
end $$;
revoke all on function alemsi_invoice_private.validate_payment_v1() from public,anon,authenticated;
create trigger alemsi_validate_invoice_payment before insert on public.ac_factura_pagos
 for each row execute function alemsi_invoice_private.validate_payment_v1();
create view public.ac_v_facturas_vencimiento with(security_invoker=true) as
 select r.id as factura_id,r.supplier_id,r.document_folio,r.document_type,r.document_total,
 c.condicion_pago,c.dias_credito,c.fecha_recepcion_sii,c.fecha_vencimiento,c.fecha_limite_reclamo,
 coalesce((select sum(p.monto_clp) from public.ac_factura_pagos p where p.factura_id=r.id and p.acreditado),0) as pagado_acreditado_clp
 from public.receipts r join public.ac_factura_credito c on c.factura_id=r.id;
revoke all on public.ac_v_facturas_vencimiento from public,anon;
grant select on public.ac_v_facturas_vencimiento to authenticated;
commit;
