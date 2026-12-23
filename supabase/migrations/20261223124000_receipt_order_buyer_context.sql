begin;
-- Buyer must correspond to the adjudicated company of the OC, not any known centre.
-- No rows of purchase orders, receipts or stock are modified by this migration.
create function public.receipt_order_buyer_context_internal_v1(p_purchase_order_id uuid) returns jsonb
language plpgsql stable security invoker set search_path=''
as $$
declare po_type text; run_id uuid; run_contract uuid; campaign_contract uuid;
 n_contracts integer; n_missing integer; n_centers integer; expected_rut text; center_name text;
begin
 select po.order_type,po.supply_run_id,sr.contract_id,ca.contract_id
 into po_type,run_id,run_contract,campaign_contract
 from public.purchase_orders po
 left join public.supply_runs sr on sr.id=po.supply_run_id
 left join public.campaigns ca on ca.id=sr.campaign_id
 where po.id=p_purchase_order_id;
 if not found then return jsonb_build_object('status','missing','message','La OC no existe o no tiene un contexto verificable.');end if;
 if run_contract is not null and campaign_contract is not null and run_contract<>campaign_contract then
  return jsonb_build_object('status','ambiguous','message','La OC tiene contratos de origen contradictorios. Revisa su contexto antes de recibir.');
 end if;
 with contract_ids as (
  select run_contract as id where run_contract is not null
  union select campaign_contract where campaign_contract is not null
  union select i.contract_id from public.purchase_order_lines pl
   join public.supply_allocations a on a.supply_line_id=pl.supply_line_id
   join public.installations i on i.id=a.installation_id
   where pl.purchase_order_id=p_purchase_order_id and i.contract_id is not null
 )
 select count(*),count(*) filter(where bc.id is null),count(distinct bc.id),min(bc.rut),min(bc.name)
 into n_contracts,n_missing,n_centers,expected_rut,center_name
 from contract_ids k left join public.contracts c on c.id=k.id
 left join public.clients cl on cl.id=c.client_id
 left join public.business_centers bc on bc.id=cl.business_center_id;
 if n_contracts=0 and po_type='Libre' and run_id is null then return jsonb_build_object('status','free');end if;
 if n_contracts=0 or n_missing>0 then return jsonb_build_object('status','missing','message','La OC no tiene una empresa adjudicada verificable para todos sus contratos. Completa su contexto antes de recibir.');end if;
 if n_centers<>1 then return jsonb_build_object('status','ambiguous','message','La OC contiene más de una empresa adjudicada. Revisa su contexto de compra antes de recibir.');end if;
 return jsonb_build_object('status','expected','expected_rut',expected_rut,'center_name',center_name);
end;
$$;
revoke all on function public.receipt_order_buyer_context_internal_v1(uuid) from public,anon,authenticated;

create function public.receipt_order_buyer_context_v1(p_purchase_order_id uuid) returns jsonb
language plpgsql stable security definer set search_path=''
as $$
begin
 if auth.uid() is null or not coalesce(public.current_app_role() in ('Admin Total','Admin','Bodega'),false) then
  raise exception 'No autorizado para recepción con OC' using errcode='42501';
 end if;
 return public.receipt_order_buyer_context_internal_v1(p_purchase_order_id);
end;
$$;
revoke all on function public.receipt_order_buyer_context_v1(uuid) from public,anon;
grant execute on function public.receipt_order_buyer_context_v1(uuid) to authenticated;

-- Final guard independent of the UI and RPC entry point, including normal/partial receipts.
-- Existing posted/unchanged records retain original evidence; stock-only updates do not fire this trigger.
create function public.enforce_receipt_order_buyer_v1() returns trigger
language plpgsql security definer set search_path=''
as $$
declare ctx jsonb;
begin
 if tg_op='UPDATE' and new.purchase_order_id is not distinct from old.purchase_order_id
  and new.document_type is not distinct from old.document_type
  and new.billing_recipient_rut is not distinct from old.billing_recipient_rut then return new;end if;
 if new.purchase_order_id is null or coalesce(new.document_type,'Factura')<>'Factura' then return new;end if;
 ctx:=public.receipt_order_buyer_context_internal_v1(new.purchase_order_id);
 if ctx->>'status'='free' then return new;end if;
 if ctx->>'status' is distinct from 'expected' then raise exception '%',coalesce(ctx->>'message','La OC no tiene empresa receptora verificable.');end if;
 if new.billing_recipient_rut is distinct from ctx->>'expected_rut' then
  raise exception 'El RUT receptor de la factura no corresponde a la empresa adjudicada de esta OC (%).',ctx->>'expected_rut';
 end if;
 return new;
end;
$$;
revoke all on function public.enforce_receipt_order_buyer_v1() from public,anon,authenticated;
create trigger receipt_order_buyer_guard_v1
before insert or update of purchase_order_id,document_type,billing_recipient_rut on public.receipts
for each row execute function public.enforce_receipt_order_buyer_v1();
commit;
