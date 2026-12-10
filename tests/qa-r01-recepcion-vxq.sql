do $qa$
declare
 u uuid; sid uuid:=gen_random_uuid(); mid uuid:=gen_random_uuid();
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); la uuid:=gen_random_uuid(); lb uuid:=gen_random_uuid();
 tag text:='QA-R01-'||substr(gen_random_uuid()::text,1,12);
 issuer text:='78965001-2'; buyer text; usr_role text;
 basic jsonb; doc jsonb; lines jsonb; retry_doc jsonb; retry_lines jsonb; r jsonb; p1 uuid; p2 uuid; x record;
 inventory_qty numeric; movement_count bigint; err text; evidence jsonb; negative_results jsonb:='{}';
begin
 perform set_config('lock_timeout','3s',true);
 begin
  select id into strict u from (select id from public.user_profiles where active and role='Admin Total' order by id limit 1) p;
  select coalesce((select rut from public.business_centers order by id limit 1),'1-9') into buyer;
  if exists(select 1 from public.suppliers where upper(regexp_replace(rut,'[^0-9kK]','','g'))='789650012') then
   raise exception 'QA-R01: el RUT de prueba está ocupado';
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
  perform set_config('request.jwt.claim.sub',u::text,true);
  insert into public.suppliers(id,legal_name,rut,active) values(sid,tag||' Proveedor',issuer,true);
  insert into public.materials(id,name,unit,family,active,current_net_price) values(mid,tag||' Material','Unidad','Bolsas',true,100);
  insert into public.purchase_orders(id,supplier_id,order_number,status,order_type,total_net)
    values(a,sid,tag||'-OC1','Borrador','Abastecimiento',200),(b,sid,tag||'-OC2','Borrador','Abastecimiento',500);
  insert into public.purchase_order_lines(id,purchase_order_id,material_id,line_type,description,unit,ordered_qty,unit_net_price,line_net)
    values(la,a,mid,'Material',tag,'Unidad',2,100,200),(lb,b,mid,'Material',tag,'Unidad',5,100,500);
  execute 'set local role authenticated';
  if current_user<>'authenticated' or auth.uid() is distinct from u then raise exception 'QA-R01: rol autenticado no simulado';end if;
  basic:=jsonb_build_object('supplier_rut',issuer,'supplier_id',sid,'billing_recipient_rut',buyer,'document_type','Factura','document_date',current_date::text,'observation',tag);
  for x in select * from (values ('CON-OC',a,la,2,false),('SIN-OC',null::uuid,null::uuid,3,false),('PARCIAL-1',b,lb,2,true),('PARCIAL-2',b,lb,3,false)) v(suffix,po,ln,qty,keep_open)
  loop
   lines:=jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('purchase_order_line_id',x.ln,'material_id',mid,'received_qty',x.qty,'actual_unit_net',100)));
   doc:=basic||jsonb_strip_nulls(jsonb_build_object('document_folio',tag||'-'||x.suffix,'purchase_order_id',x.po,'document_net',x.qty*100,'vat_amount',x.qty*19,'document_total',x.qty*119,'no_oc_reason',case when x.po is null then tag||' compra ficticia' end,'keep_purchase_order_open',case when x.keep_open then true end));
   r:=public.confirm_receipt_once_v3(doc,lines);
   if r->>'id' is null then raise exception 'QA-R01: sin recepción %',x.suffix;end if;
   if x.suffix='CON-OC' and r->>'orderStatus' is distinct from 'Cerrada' then raise exception 'QA-R01: OC completa no cerró'; end if;
   if x.suffix='SIN-OC' and r->>'status' is distinct from 'Confirmada sin OC' then raise exception 'QA-R01: sin OC no confirmó'; end if;
   if x.suffix='PARCIAL-1' then
    p1:=(r->>'id')::uuid;
    if r->>'keptOpen' is distinct from 'true' or (r->>'outstanding')::numeric is distinct from 3 or (select status from public.purchase_orders where id=b) is distinct from 'Borrador' then raise exception 'QA-R01: saldo parcial incorrecto';end if;
    err:=null;
    begin
      perform public.confirm_receipt_once_v3(basic||jsonb_build_object('document_folio',tag||'-EXCESO','purchase_order_id',b,'document_net',400,'vat_amount',76,'document_total',476),jsonb_build_array(jsonb_build_object('purchase_order_line_id',lb,'material_id',mid,'received_qty',4,'actual_unit_net',100)));
    exception when others then err:=sqlerrm;
    end;
    if err is null or err !~* 'excede el saldo' then raise exception 'QA-R01: exceso no rechazado: %',coalesce(err,'se guardó');end if;
    negative_results:=negative_results||jsonb_build_object('exceso_saldo',err);
    if exists(select 1 from public.receipts where document_folio=tag||'-EXCESO') then raise exception 'QA-R01: exceso dejó documento';end if;
   end if;
   if x.suffix='PARCIAL-2' then
    p2:=(r->>'id')::uuid;retry_doc:=doc;retry_lines:=lines;
    if (r->>'outstanding')::numeric is distinct from 0 or (select status from public.purchase_orders where id=b) is distinct from 'Cerrada' then raise exception 'QA-R01: segundo folio no cerró la OC';end if;
   end if;
  end loop;
  if p1=p2 then raise exception 'QA-R01: los dos folios se confundieron';end if;
  r:=public.confirm_receipt_once_v3(retry_doc,retry_lines);
  if (r->>'id')::uuid is distinct from p2 or r->>'alreadyPosted' is distinct from 'true' then raise exception 'QA-R01: reintento no idempotente';end if;
  for x in select * from (values
  ('duplicado_cambiado',retry_doc||jsonb_build_object('observation',tag||' cambiado'),'contenido diferente'),
  ('tercera_factura',retry_doc||jsonb_build_object('document_folio',tag||'-TERCERA'),'OC cerrada'),
  ('emisor_incorrecto',retry_doc||jsonb_build_object('document_folio',tag||'-AJENA','supplier_rut','1-9'),'emisor'),
  ('receptor_incorrecto',(retry_doc-'purchase_order_id')||jsonb_build_object('document_folio',tag||'-RECEPTOR','billing_recipient_rut','1-8','no_oc_reason',tag||' compra ficticia'),'receptor|RUT')
  ) c(label,inv,expected) loop
   err:=null;
   begin perform public.confirm_receipt_once_v3(x.inv,retry_lines);exception when others then err:=sqlerrm;end;
   if err is null or err !~* x.expected then raise exception 'QA-R01: rechazo incorrecto para %: %',x.label,coalesce(err,'se guardó');end if;
   negative_results:=negative_results||jsonb_build_object(x.label,err);
  end loop;
  select count(*),coalesce(sum(signed_quantity),0) into movement_count,inventory_qty from public.inventory_movements where material_id=mid;
  if movement_count<>4 or inventory_qty<>10 then raise exception 'QA-R01: stock indebido: % movimientos / % unidades',movement_count,inventory_qty;end if;
  if (select count(*) from public.receipts where document_folio like tag||'-%' and inventory_posted)<>4 then raise exception 'QA-R01: conteo incorrecto de documentos';end if;
  evidence:=jsonb_build_object('qa_ref',tag,'passed',true,'recepciones',4,'movimientos',movement_count,'unidades',inventory_qty,'remanente_primera_factura',3,'remanente_segunda_factura',0,'reintento_mismo_id',true,'rechazos',negative_results);
  raise exception using errcode='R0101',message='QA-R01 reversión de prueba intencional';
 exception when sqlstate 'R0101' then null;
 end;
 if current_user='authenticated' or
    exists(select 1 from public.receipts where document_folio like tag||'-%') or
    exists(select 1 from public.materials m where m.id=mid) or
    exists(select 1 from public.suppliers s where s.id=sid) or
    exists(select 1 from public.purchase_orders po where po.id in (a,b)) or
    exists(select 1 from public.inventory_movements im where material_id=mid) then
    raise exception 'QA-R01: reversión no confirmada';
 end if;
 perform set_config('qa.r01.result',(evidence||jsonb_build_object('rollback',true))::text,true);
end
$qa$;
select current_setting('qa.r01.result')::jsonb as result;
