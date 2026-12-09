-- Staged rollout: current Preview opts in with the recipient key; legacy clients can still receive.
-- Do not enforce this on old deploys until their UI supports the recipient field.
alter table public.receipts add column billing_recipient_rut text;
alter table public.receipts add column purchasing_center_id uuid references public.business_centers(id) on delete restrict;

create function public.receipt_known_buyer_v1(p_rut text) returns boolean
language sql stable security definer set search_path = ''
as $$
 select coalesce(public.current_app_role() in ('Admin Total','Admin','Bodega'),false)
  and exists(select 1 from public.business_centers c where c.rut=p_rut);
$$;
revoke all on function public.receipt_known_buyer_v1(text) from public,anon;
grant execute on function public.receipt_known_buyer_v1(text) to authenticated;

create function public.enforce_receipt_billing_center_v1() returns trigger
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
create trigger receipt_billing_center_v1 before insert or update of billing_recipient_rut,purchasing_center_id,document_type,inventory_posted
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
