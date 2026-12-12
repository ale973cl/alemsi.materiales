-- Immutable cost attribution for new confirmations only. Do not backfill historical guides
-- from today's product catalog or recalculate stock. This is an operational snapshot.
create table public.dispatch_line_finance_snapshots (
 dispatch_line_id uuid primary key references public.dispatch_lines(id) on delete restrict,
 client_id uuid not null references public.clients(id) on delete restrict,
 business_center_id uuid references public.business_centers(id) on delete restrict,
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
create policy dispatch_cost_finance_select on public.dispatch_line_finance_snapshots
 for select to authenticated using (public.current_app_role() in ('Admin Total','Gerencia','Admin','Finanzas'));

create function public.capture_dispatch_finance_snapshot_v1() returns trigger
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
create trigger capture_dispatch_finance_snapshot
 after update of delivered_at,status on public.dispatches
 for each row execute function public.capture_dispatch_finance_snapshot_v1();
