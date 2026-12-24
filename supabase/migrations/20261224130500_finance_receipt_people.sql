begin;
-- Only returns the names of staff responsible for receipt IDs already accessible
-- to roles that are entitled to consult purchasing documents.
create or replace function public.finance_receipt_people_v1(p_receipt_ids uuid[])
returns table(receipt_id uuid, received_by_name text, reconciled_by_name text)
language sql stable security definer set search_path = ''
as $$
 select r.id, p.full_name::text, q.full_name::text
 from public.receipts r
 left join public.user_profiles p on p.id=r.received_by
 left join public.user_profiles q on q.id=r.reconciled_by
 where auth.uid() is not null
 and exists(select 1 from public.user_profiles me where me.id=auth.uid() and me.active and me.role in ('Admin Total','Admin','Gerencia','Finanzas'))
 and r.id=any(p_receipt_ids);
$$;
revoke all on function public.finance_receipt_people_v1(uuid[]) from public, anon;
grant execute on function public.finance_receipt_people_v1(uuid[]) to authenticated;
commit;
