do $test$
declare ua uuid; uf uuid; ug uuid; sid uuid:=gen_random_uuid(); mid uuid:=gen_random_uuid(); oc uuid:=gen_random_uuid(); ln uuid:=gen_random_uuid();
 tag text:='QA-R01-'||substr(gen_random_uuid()::text,1,8); inv jsonb; a jsonb; b jsonb; l jsonb; r jsonb; one_id uuid; two_id uuid; err text; v_role text; d jsonb;
begin
 begin
 select id into strict ua from public.user_profiles where role='Admin' and active;
 select id into strict uf from public.user_profiles where role='Finanzas' and active;
 select id into strict ug from public.user_profiles where role='Gerencia' and active;
 if exists(select 1 from public.suppliers where upper(regexp_replace(rut,'[^0-9kK]','','g'))='789650012') then raise exception 'QA-R01: RUT ficticio ocupado';end if;
 insert into public.suppliers(id,legal_name,rut,active) values(sid,tag,'78965001-2',true);
 insert into public.materials(id,name,unit,family,active,current_net_price) values(mid,tag,'Unidad','Bolsas',true,100);
 insert into public.purchase_orders(id,supplier_id,order_number,status,order_type,total_net) values(oc,sid,tag,'Borrador','Abastecimiento',500);
 insert into public.purchase_order_lines(id,purchase_order_id,material_id,line_type,description,unit,ordered_qty,unit_net_price,line_net) values(ln,oc,mid,'Material',tag,'Unidad',5,100,500);
 inv:=jsonb_build_object('purchase_order_id',oc,'supplier_id',sid,'supplier_rut','78965001-2','billing_recipient_rut',coalesce((select rut from public.business_centers order by id limit 1),'1-9'),'document_type','Factura','document_date',current_date::text,'observation',tag);
 a:=inv||jsonb_build_object('document_folio',tag||'-1','document_net',200,'vat_amount',38,'document_total',238,'keep_purchase_order_open',true);
 b:=inv||jsonb_build_object('document_folio',tag||'-2','document_net',300,'vat_amount',57,'document_total',357);
 l:=jsonb_build_array(jsonb_build_object('purchase_order_line_id',ln,'material_id',mid,'received_qty',2,'actual_unit_net',100));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',ua,'role','authenticated')::text,true);perform set_config('request.jwt.claim.sub',ua::text,true);
 execute 'set local role authenticated';
 one_id:=public.register_receipt_partial_draft_v1(a,l);
 if one_id is null or public.register_receipt_partial_draft_v1(a,l) is distinct from one_id then raise exception 'QA-R01: Admin no conserva el mismo borrador';end if;
 begin perform public.reconcile_receipt_v2(one_id);exception when others then err:=sqlerrm;end;
 if err is null or err not ilike '%no autorizado%' then raise exception 'QA-R01: Admin no debe cotejar, resultado: %',coalesce(err,'cotejó');end if;
 execute 'reset role';
 if exists(select 1 from public.inventory_movements where material_id=mid) then raise exception 'QA-R01: borrador movió stock';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',uf,'role','authenticated')::text,true);perform set_config('request.jwt.claim.sub',uf::text,true);
 execute 'set local role authenticated';
 r:=public.reconcile_receipt_v2(one_id);
 if r->>'keptOpen' is distinct from 'true' or (r->>'outstanding')::numeric<>3 then raise exception 'QA-R01: Finanzas no dejó saldo 3: %',r;end if;
 execute 'reset role';
 -- Esta base no tiene usuario Bodega activo. Solo se emula ese perfil en la
 -- subtransacción; la fila original se restaura por la reversión final.
 update public.user_profiles set role='Bodega' where id=ua and role='Admin';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',ua,'role','authenticated')::text,true);perform set_config('request.jwt.claim.sub',ua::text,true);
 execute 'set local role authenticated';
 if public.current_app_role() is distinct from 'Bodega' then raise exception 'QA-R01: no se pudo emular Bodega';end if;
 l:=jsonb_build_array(jsonb_build_object('purchase_order_line_id',ln,'material_id',mid,'received_qty',3,'actual_unit_net',100));
 two_id:=public.register_receipt_partial_draft_v1(b,l);
 if two_id is null or two_id=one_id then raise exception 'QA-R01: Bodega no creó segundo folio';end if;
 err:=null;begin perform public.confirm_receipt_once_v3(b,l);exception when others then err:=sqlerrm;end;
 if err is null or err not ilike '%Admin Total%' then raise exception 'QA-R01: Bodega no debe confirmar V3, respuesta %',err;end if;
 execute 'reset role';
 if (select sum(signed_quantity) from public.inventory_movements where material_id=mid) is distinct from 2 then raise exception 'QA-R01: el segundo borrador movió stock';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',ug,'role','authenticated')::text,true);perform set_config('request.jwt.claim.sub',ug::text,true);
 execute 'set local role authenticated';
 r:=public.reconcile_receipt_v2(two_id);
 if r->>'orderStatus' is distinct from 'Cerrada' or (r->>'outstanding')::numeric<>0 then raise exception 'QA-R01: Gerencia no cerró OC: %',r;end if;
 r:=public.reconcile_receipt_v2(two_id);
 if r->>'alreadyPosted' is distinct from 'true' then raise exception 'QA-R01: Gerencia repitió el ingreso';end if;
 execute 'reset role';
 if (select count(*) from public.inventory_movements where material_id=mid)<>2 or (select sum(signed_quantity) from public.inventory_movements where material_id=mid) is distinct from 5 then raise exception 'QA-R01: conteo esperado: 2 ingresos, 5 unidades';end if;
 d:=jsonb_build_object('ref',tag,'admin_draft',true,'bodega_draft_emulated',true,'finanzas_cotejo',true,'gerencia_cotejo',true,'una_oc_dos_folios',true,'stock_movimientos',2,'stock_unidades',5,'reintento_mismo_resultado',true);
 raise exception using errcode='R0101',message='QA-R01 rollback intencional';
 exception when sqlstate 'R0101' then null;
 end;
 if exists(select 1 from public.inventory_movements where material_id=mid) or exists(select 1 from public.receipts where document_folio like tag||'-%') or not exists(select 1 from public.user_profiles where id=ua and role='Admin') then raise exception 'QA-R01: reversión incompleta';end if;
 perform set_config('qa.r01.prod.roles',(d||jsonb_build_object('rollback',true))::text,true);
end
$test$;
select current_setting('qa.r01.prod.roles')::jsonb as evidencia;
