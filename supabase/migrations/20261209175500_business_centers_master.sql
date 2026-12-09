-- Additive: current client labels stay untouched until an authorized user selects a center.
create function public.is_business_center_rut(p_rut text) returns boolean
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

create table public.business_centers(
 id uuid primary key default gen_random_uuid(),
 name text not null check (name=btrim(name) and char_length(name) between 2 and 120),
 rut text not null unique check (public.is_business_center_rut(rut)),
 created_at timestamptz not null default now()
);
alter table public.business_centers enable row level security;
revoke all on table public.business_centers from anon,authenticated;
grant select, insert on table public.business_centers to authenticated;
create policy business_centers_admin_read on public.business_centers for select to authenticated
 using (public.current_app_role() in ('Admin Total','Gerencia','Admin'));
create policy business_centers_manager_create on public.business_centers for insert to authenticated
 with check (public.current_app_role() in ('Admin Total','Gerencia'));
alter table public.clients add column business_center_id uuid references public.business_centers(id) on delete restrict;
create index clients_business_center_idx on public.clients(business_center_id) where business_center_id is not null;
