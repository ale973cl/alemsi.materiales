-- Entregado por con código corto · 2026-12-16
-- Decisión de Alejandro (llamada 23:47): la cuenta que inicia sesión (por ejemplo Operaciones) puede ser cualquiera;
-- quien entrega se identifica al confirmar la entrega con su código de 4 dígitos (ej. 1234 o 0506, con ceros a la
-- izquierda) y el sistema registra el nombre asociado (conductor o peoneta) como «Entregado por».
-- Cambios (aditivos, seguros de reaplicar):
--  1. delivery_people: código único de 4 dígitos, nombre, función y activo. Lo administran Admin Total, Gerencia y Admin.
--  2. dispatches.delivered_by_code y dispatches.delivered_by_name: quedan en el registro de la entrega y en la guía PDF.
--     delivered_by (usuario de la sesión) se mantiene igual como respaldo de auditoría.
--  3. set_dispatch_deliverer_v1: guarda código y nombre en una guía ya entregada, solo con un código activo.
-- No modifica filas existentes ni las funciones de entrega.
begin;
set local lock_timeout='5s';

create table if not exists public.delivery_people(
 id uuid primary key default gen_random_uuid(),
 code text not null unique check (code ~ '^[0-9]{4}$'),
 full_name text not null check (full_name=btrim(full_name) and char_length(full_name) between 2 and 120),
 role text not null default 'Conductor' check (role in ('Conductor','Peoneta','Otro')),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now()
);
alter table public.delivery_people enable row level security;
revoke all on table public.delivery_people from anon,authenticated;
grant select, insert, update on table public.delivery_people to authenticated;
drop policy if exists delivery_people_read on public.delivery_people;
create policy delivery_people_read on public.delivery_people for select to authenticated
 using (public.current_app_role() in ('Admin Total','Gerencia','Admin','Bodega','Supervisora'));
drop policy if exists delivery_people_manage_insert on public.delivery_people;
create policy delivery_people_manage_insert on public.delivery_people for insert to authenticated
 with check (public.current_app_role() in ('Admin Total','Gerencia','Admin'));
drop policy if exists delivery_people_manage_update on public.delivery_people;
create policy delivery_people_manage_update on public.delivery_people for update to authenticated
 using (public.current_app_role() in ('Admin Total','Gerencia','Admin'))
 with check (public.current_app_role() in ('Admin Total','Gerencia','Admin'));

alter table public.dispatches add column if not exists delivered_by_code text;
alter table public.dispatches add column if not exists delivered_by_name text;

create or replace function public.set_dispatch_deliverer_v1(p_dispatch_id uuid,p_code text) returns text
language plpgsql security definer set search_path='' as $$
declare v_name text; v_status text;
begin
 if public.current_app_role() is null or public.current_app_role() not in ('Admin Total','Admin','Bodega','Supervisora','Gerencia') then
  raise exception 'No autorizado';
 end if;
 select full_name into v_name from public.delivery_people where code=btrim(p_code) and active;
 if v_name is null then raise exception 'Código de entrega no válido o inactivo'; end if;
 select status into v_status from public.dispatches where id=p_dispatch_id for update;
 if v_status is null then raise exception 'Guía no encontrada'; end if;
 if v_status not in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado') then
  raise exception 'La guía aún no tiene una entrega registrada';
 end if;
 update public.dispatches set delivered_by_code=btrim(p_code),delivered_by_name=v_name where id=p_dispatch_id;
 return v_name;
end;
$$;
revoke all on function public.set_dispatch_deliverer_v1(uuid,text) from public,anon;
grant execute on function public.set_dispatch_deliverer_v1(uuid,text) to authenticated;
commit;
