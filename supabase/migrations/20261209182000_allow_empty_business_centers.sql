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
