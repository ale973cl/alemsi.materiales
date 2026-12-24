import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {validateReceiptDraft} from '../src/lib/receipt-validation.ts';
import {receiptTransactionsEnabled,receiptConfirmationStatus,receiptConfirmationForRole} from '../src/lib/receipt-transactions.ts';
import {detectReceiptMime,inspectReceiptFile,MAX_RECEIPT_FILE_BYTES,prepareReceiptUpload,readReceiptAnalysisResponse} from '../src/lib/receipt-file.ts';
const id=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const line={material_id:id(10),received_qty:2,actual_unit_net:100};
const draft={documentType:'Factura',folio:'123',date:'2026-11-17',net:200,vat:38,total:238,lines:[line],withOrder:false,reason:'Compra urgente'};
test('validación manual y OCR rechaza errores antes de persistir',()=>{
 assert.equal(validateReceiptDraft(draft).length,1);
 for(const change of [{date:'2026-02-30'},{total:239.1},{net:NaN},{lines:[line,line]},{lines:[{...line,received_qty:-1}]},{lines:[{...line,actual_unit_net:Infinity}]},{lines:[{...line,received_qty:'2'}]},{lines:[]},{reason:'x'}])assert.throws(()=>validateReceiptDraft({...draft,...change}));
});
test('V2 en Production requiere activación y coincidencia exacta del proyecto',()=>{
 assert.equal(receiptTransactionsEnabled({}),false);
 assert.equal(receiptTransactionsEnabled({ALEMSI_RECEIPT_V2:'1',VERCEL_ENV:'production'}),false);
 assert.equal(receiptTransactionsEnabled({ALEMSI_RECEIPT_V2:'1',VERCEL_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://vxqxbjkttymgvyskzheu.supabase.co',ALEMSI_RECEIPT_TEST_SUPABASE_REF:'vxqxbjkttymgvyskzheu'}),true);
});
test('PostgreSQL: registro, RUT único, cotejo, reintento, permisos y rollback',async t=>{
 const db=new PGlite();
 try{
 await db.exec(await readFile(new URL('./fixtures/receipt-schema.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261118011206_receipt_integrity_v2.sql',import.meta.url),'utf8'));
 await db.query(`insert into user_profiles values ($1,'Finanzas',true,'QA','qa@example.test'),($2,'Bodega',true,'QA','qa@example.test'),($3,'Supervisora',true,'QA','qa@example.test'),($4,'Gerencia',true,'QA','qa@example.test')`,[id(1),id(2),id(3),id(4)]);
 await db.query(`insert into suppliers values ($1,'Ficticio','76.123.456-0',true),($2,'Mismo emisor','76123456-0',true)`,[id(20),id(21)]);
 await db.query(`insert into materials(id) values ($1),($2)`,[id(10),id(11)]);
 const login=async n=>{await db.exec('reset role');await db.query(`select set_config('test.uid',$1,false)`,[id(n)]);await db.exec('set role authenticated');};
 const document={supplier_id:id(20),document_type:'Factura',document_folio:'ABC-123',document_date:'2026-11-17',document_net:200,vat_amount:38,document_total:238,no_oc_reason:'Compra urgente'};
 const register=async(d=document,lines=[line])=>(await db.query('select register_receipt_v2($1::jsonb,$2::jsonb) id',[JSON.stringify(d),JSON.stringify(lines)])).rows[0].id;
 const reconcile=async r=>(await db.query('select reconcile_receipt_v2($1) result',[r])).rows[0].result;
 const count=async table=>Number((await db.query(`select count(*) n from ${table}`)).rows[0].n);
 await login(1);
 let receipt;
 await t.test('registro no genera stock y rechaza duplicado entre proveedores con igual RUT',async()=>{
  receipt=await register();assert.equal(await count('inventory_movements'),0);
  assert.equal(await register(),receipt);
  await assert.rejects(register({...document,supplier_id:id(21),document_folio:' abc-123 '}),/contenido diferente/i);
  assert.equal(await count('receipts'),1);
 });
 await t.test('no acepta mismo documento con cantidades distintas ni stock antes del cotejo',async()=>{
  await assert.rejects(register({...document,document_net:300,vat_amount:57,document_total:357},[{...line,received_qty:3}]),/contenido diferente/);
  await login(2);
  const rl=(await db.query('select id from receipt_lines where receipt_id=$1',[receipt])).rows[0].id;
  await assert.rejects(db.query(`insert into inventory_movements(material_id,receipt_line_id,movement_type,quantity,signed_quantity,created_by) values($1,$2,'receipt',2,2,$3)`,[id(10),rl,id(2)]),/validada/);
  await assert.rejects(db.query('update receipts set inventory_posted=true where id=$1',[receipt]),/Solo Finanzas/);
  await login(1);
 });
 await t.test('cotejo financiero produce un único movimiento y conserva precio',async()=>{
  assert.equal((await reconcile(receipt)).status,'Confirmada sin OC');
  assert.equal(await count('inventory_movements'),1);
  assert.equal(Number((await db.query('select current_net_price from materials where id=$1',[id(10)])).rows[0].current_net_price),100);
  assert.equal((await reconcile(receipt)).alreadyPosted,true);assert.equal(await count('inventory_movements'),1);
 });
 await t.test('documento confirmado y líneas quedan protegidos',async()=>{
  await assert.rejects(db.query('update receipts set document_net=1 where id=$1',[receipt]),/regularización/);
  await assert.rejects(db.query('update receipt_lines set received_qty=999 where receipt_id=$1',[receipt]),/confirmado/);
 });
 await t.test('fallo al guardar líneas revierte cabecera y auditoría',async()=>{
  await db.exec('reset role');
  await db.exec(`create function test_fail_line() returns trigger language plpgsql as $$ begin raise exception 'fallo simulado'; end $$; create trigger test_fail_line before insert on receipt_lines for each row execute function test_fail_line();`);
  await login(1);const before=await count('receipts');
  await assert.rejects(register({...document,document_folio:'FAIL-LINE'}),/fallo simulado/);
  assert.equal(await count('receipts'),before);
  await db.exec('reset role');await db.exec('drop trigger test_fail_line on receipt_lines');await login(1);
 });
 await t.test('fallo en último paso del cotejo revierte stock, precio y estado',async()=>{
  const r=await register({...document,document_folio:'FAIL-AUDIT',document_net:400,vat_amount:76,document_total:476},[{...line,actual_unit_net:200}]);
  await db.exec('reset role');await db.exec(`create function test_fail_audit() returns trigger language plpgsql as $$ begin raise exception 'auditoría fallida'; end $$; create trigger test_fail_audit before insert on activity_log for each row execute function test_fail_audit();`);
  await login(1);const before=await count('inventory_movements');
  await assert.rejects(reconcile(r),/auditoría fallida/);
  assert.equal(await count('inventory_movements'),before);
  assert.equal(Number((await db.query('select current_net_price from materials where id=$1',[id(10)])).rows[0].current_net_price),100);
  assert.equal((await db.query('select inventory_posted from receipts where id=$1',[r])).rows[0].inventory_posted,false);
  await db.exec('reset role');await db.exec('drop trigger test_fail_audit on activity_log');await login(1);
  assert.equal((await reconcile(r)).alreadyPosted,false);
 });
 await t.test('Bodega recibe, Finanzas coteja; perfil ajeno y usuario inactivo se rechazan',async()=>{
  await login(2);const r=await register({...document,document_folio:'BODEGA'});
  await assert.rejects(reconcile(r),/No autorizado/);
  await login(3);await assert.rejects(register({...document,document_folio:'DENIED'}),/No autorizado/);
  await login(1);await reconcile(r);
  await db.exec('reset role');await db.query('update user_profiles set active=false where id=$1',[id(3)]);
  await login(3);await assert.rejects(reconcile(r),/No autorizado/);
 });
 await t.test('Gerencia registra y coteja con RLS sin privilegios elevados',async()=>{
  await login(4);const r=await register({...document,document_folio:'GERENCIA'});assert.equal((await reconcile(r)).ok,true);
 });
 await t.test('OC parcial cierra incompleta y rechaza material/cantidad ajenos',async()=>{
  await db.exec('reset role');
  await db.query(`insert into purchase_orders values ($1,$2,'Emitida',400)`,[id(30),id(20)]);
  await db.query(`insert into purchase_order_lines values ($1,$2,$3,4,100)`,[id(31),id(30),id(10)]);
  await login(2);
  const doc={...document,purchase_order_id:id(30),document_folio:'OC-1',document_net:400,vat_amount:76,document_total:476};
  await assert.rejects(register(doc,[{...line,material_id:id(11),purchase_order_line_id:id(31)}]),/ajeno/);
  const r=await register(doc,[{...line,purchase_order_line_id:id(31)}]);
  await login(1);const result=await reconcile(r);assert.equal(result.status,'Con diferencia');assert.equal(result.orderStatus,'Cerrada incompleta');assert.equal(Number(result.outstanding),2);
 });
 await t.test('reintento multílínea es estable y una edición del borrador lo invalida',async()=>{
  await login(1);
  const doc={...document,document_folio:'MULTI'};
  const lines=[{...line,received_qty:1},{...line,material_id:id(11),received_qty:1}];
  const r=await register(doc,lines);assert.equal(await register(doc,lines),r);
  await db.query('update receipt_lines set actual_unit_net=101 where receipt_id=$1 and material_id=$2',[r,id(11)]);
  await assert.rejects(register(doc,lines),/contenido diferente/);
 });
 await t.test('anónimo no puede ejecutar ninguna RPC del piloto',async()=>{
  await db.exec('reset role');await db.exec('set role anon');
  await assert.rejects(register({...document,document_folio:'ANON'}),/permission denied/);
  await assert.rejects(reconcile(receipt),/permission denied/);
 });
 }finally{await db.close();}
});


test('V3: factura manda, una confirmación atómica, diferencias y duplicados',async t=>{
 const db=new PGlite();
 try{
  await db.exec(await readFile(new URL('./fixtures/receipt-schema.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261118011206_receipt_integrity_v2.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261123120000_confirm_receipt_once_v3.sql',import.meta.url),'utf8'));
  await db.query("insert into user_profiles values ($1,'Admin Total',true,'Administrador','admin@ejemplo.test'),($2,'Bodega',true,'Operador','bodega@ejemplo.test')",[id(8),id(9)]);
  await db.query("insert into suppliers values ($1,'Proveedor ficticio','76.123.456-0',true)",[id(20)]);
  await db.query('insert into materials(id) values ($1),($2)',[id(10),id(11)]);
  const login=async n=>{await db.exec('reset role');await db.query("select set_config('test.uid',$1,false)",[id(n)]);await db.exec('set role authenticated')};
  const count=async table=>Number((await db.query('select count(*) n from '+table)).rows[0].n);
  const po=async n=>{await db.exec('reset role');await db.query("insert into purchase_orders values ($1,$2,'Emitida',400)",[id(n),id(20)]);await db.query('insert into purchase_order_lines values ($1,$2,$3,4,100)',[id(n+1),id(n),id(10)]);await login(8);return id(n+1)};
  const confirm=async(doc,lines)=>(await db.query('select public.confirm_receipt_once_v3($1::jsonb,$2::jsonb) result',[JSON.stringify(doc),JSON.stringify(lines)])).rows[0].result;
  const document=(poId,folio,net,resolution=[])=>({purchase_order_id:poId,supplier_rut:'76123456-0',document_type:'Factura',document_folio:folio,document_date:'2026-11-23',document_net:net,vat_amount:Math.round(net*.19),document_total:net+Math.round(net*.19),pending_resolution:resolution});
  await t.test('excedente: factura 6 vs OC 4, entra 6 sin tope',async()=>{
   const pol=await po(40),d=document(id(40),'V3-EXCEDENTE',600),lines=[{purchase_order_line_id:pol,material_id:id(10),received_qty:6,actual_unit_net:100}];
   const result=await confirm(d,lines);assert.equal(result.status,'Con diferencia');assert.equal(Number(result.outstanding),0);
   assert.equal(Number((await db.query('select sum(quantity) qty from inventory_movements')).rows[0].qty),6);
   const retry=await confirm(d,lines);assert.equal(retry.id,result.id);assert.equal(retry.alreadyPosted,true);assert.equal(await count('inventory_movements'),1);
  });
  await t.test('faltante: factura 2 vs OC 4, conserva destino del saldo',async()=>{
   const pol=await po(50),resolution=[{purchase_order_line_id:pol,missing_qty:2,decision:'otro'}],result=await confirm(document(id(50),'V3-FALTANTE',200,resolution),[{purchase_order_line_id:pol,material_id:id(10),received_qty:2,actual_unit_net:100}]);
   assert.equal(result.orderStatus,'Cerrada incompleta');assert.equal(Number(result.outstanding),2);
   await db.exec('reset role'); // Fixture grants INSERT but no SELECT on activity_log to authenticated.
   assert.equal(Number((await db.query("select count(*) n from activity_log where action='Destino de faltantes de factura'")).rows[0].n),1);
   await login(8);
  });
  await t.test('conforme: factura 4 vs OC 4 registra directamente',async()=>{
   const pol=await po(60),result=await confirm(document(id(60),'V3-CONFORME',400),[{purchase_order_line_id:pol,material_id:id(10),received_qty:4,actual_unit_net:100}]);
   assert.equal(result.status,'Conforme');assert.equal(result.orderStatus,'Cerrada');
  });
  await t.test('producto extra de factura identificado en maestro ingresa a inventario',async()=>{
   const pol=await po(70),result=await confirm(document(id(70),'V3-EXTRA',500),[
    {purchase_order_line_id:pol,material_id:id(10),received_qty:4,actual_unit_net:100},
    {purchase_order_line_id:null,material_id:id(11),received_qty:1,actual_unit_net:100,difference_note:'Producto adicional facturado identificado'}]);
   assert.equal(result.status,'Con diferencia');assert.equal(Number((await db.query('select count(*) n from receipt_lines where receipt_id=$1',[result.id])).rows[0].n),2);
  });
  await t.test('proveedor ajeno, material no identificado y folio repetido no duplican stock',async()=>{
   const pol=await po(80),d=document(id(80),'V3-DUP',400),lines=[{purchase_order_line_id:pol,material_id:id(10),received_qty:4,actual_unit_net:100}];
   const before=await count('inventory_movements');
   await assert.rejects(confirm({...d,supplier_rut:'99.999.999-9'},lines),/RUT del emisor/);
   await assert.rejects(confirm(d,[{purchase_order_line_id:null,material_id:id(11),received_qty:4,actual_unit_net:100}]),/explicación/);
   assert.equal(await count('inventory_movements'),before);
   await confirm(d,lines);
   await assert.rejects(confirm({...d,document_net:500,vat_amount:95,document_total:595},lines),/contenido diferente/);
  });
  await t.test('perfil Bodega no puede ejecutar confirmación financiera sin permiso',async()=>{
   const pol=await po(90);await login(9);
   await assert.rejects(confirm(document(id(90),'V3-BODEGA',400),[{purchase_order_line_id:pol,material_id:id(10),received_qty:4,actual_unit_net:100}]),/exclusivamente para Admin Total/);
   await login(8);
  });
  await t.test('fallo transaccional revierte factura, stock, precio y OC',async()=>{
   const pol=await po(100);await db.exec('reset role');await db.exec("create function test_v3_abort() returns trigger language plpgsql as $$ begin raise exception 'fallo final simulado'; end $$; create trigger test_v3_abort before insert on inventory_movements for each row execute function test_v3_abort();");await login(8);
   const before=await count('receipts'),stock=await count('inventory_movements');
   await assert.rejects(confirm(document(id(100),'V3-ROLLBACK',400),[{purchase_order_line_id:pol,material_id:id(10),received_qty:4,actual_unit_net:100}]),/fallo final simulado/);
   assert.equal(await count('receipts'),before);assert.equal(await count('inventory_movements'),stock);
   assert.equal((await db.query('select status from purchase_orders where id=$1',[id(100)])).rows[0].status,'Emitida');
   await db.exec('reset role');await db.exec('drop trigger test_v3_abort on inventory_movements');
  });
 }finally{await db.close()}
});

test('archivo real: PDF con MIME vacío/binario se acepta, HTML renombrado se rechaza',async()=>{
 const pdf=new Blob(['%PDF-1.4\\n1 0 obj\\n<<>>\\nendobj'],{type:'application/octet-stream'});
 assert.equal(await inspectReceiptFile(pdf),'application/pdf');
 assert.equal(detectReceiptMime(Uint8Array.from([255,216,255,224,0,16])),'image/jpeg');
 assert.equal(detectReceiptMime(Uint8Array.from([137,80,78,71,13,10,26,10])),'image/png');
 assert.equal(detectReceiptMime(Uint8Array.from([82,73,70,70,4,0,0,0,87,69,66,80])),'image/webp');
 assert.equal(detectReceiptMime(Uint8Array.from([0,1,2,3,4,5])),null);
 await assert.rejects(inspectReceiptFile(new Blob(['<html>no es PDF</html>'],{type:'application/pdf'})),/contenido no corresponde/i);
 await assert.rejects(inspectReceiptFile(new Blob([],{type:'application/pdf'})),/vacío/i);
 await assert.rejects(inspectReceiptFile(new Blob([new Uint8Array(MAX_RECEIPT_FILE_BYTES+1)],{type:'application/pdf'})),/4 MB/);
});

test('V3 opera en Preview y producción solo en la base autorizada',()=>{
 const match={ALEMSI_RECEIPT_V2:'1',ALEMSI_RECEIPT_V3:'1',VERCEL_ENV:'preview',NEXT_PUBLIC_SUPABASE_URL:'https://vxqxbjkttymgvyskzheu.supabase.co',ALEMSI_RECEIPT_TEST_SUPABASE_REF:'vxqxbjkttymgvyskzheu'};
 assert.equal(receiptConfirmationStatus(match).enabled,true);
 assert.equal(receiptConfirmationStatus({...match,VERCEL_ENV:'production'}).enabled,true);
 assert.equal(receiptConfirmationStatus({...match,ALEMSI_RECEIPT_TEST_SUPABASE_REF:'otra-base'}).enabled,false);
 assert.equal(receiptConfirmationStatus({...match,ALEMSI_RECEIPT_V3:'0'}).enabled,false);
 assert.equal(receiptConfirmationStatus({...match,NEXT_PUBLIC_SUPABASE_URL:'invalid'}).enabled,false);
 assert.equal(receiptConfirmationStatus({...match,NEXT_PUBLIC_SUPABASE_URL:match.NEXT_PUBLIC_SUPABASE_URL+'.example.com'}).enabled,false);
 assert.equal(receiptConfirmationForRole('Bodega',match).mode,'partial_draft');
 assert.equal(receiptConfirmationForRole('Admin',match).mode,'partial_draft');
 assert.equal(receiptConfirmationForRole('Admin Total',match).mode,'confirm');
 assert.equal(receiptConfirmationForRole('Finanzas',match).enabled,false);
});

import {paymentDueDate,validateReceiptPayment,editReceiptNet,editReceiptVat,emptyReceiptAmountDraft} from "../src/lib/receipt-method.ts";
test("condición de pago y vencimiento comercial se conservan sin inventar fecha SII",()=>{assert.equal(paymentDueDate("2026-11-30","Crédito",30),"2026-12-30");assert.equal(paymentDueDate("2026-11-30","Contado",30),"2026-11-30");assert.equal(validateReceiptPayment("2026-11-30","Crédito",30,"2027-01-15").payment_due,"2027-01-15");assert.equal(validateReceiptPayment("2026-11-30","Sin confirmar",0,"").payment_due,null);assert.throws(()=>validateReceiptPayment("2026-11-30","Crédito",-1,""));});
test("recepción manual y Gemini son excluyentes y comparten confirmación",async()=>{for(const name of ["ConnectedReceiptModule","ReceiptNoOcPanel"]){const s=await readFile(new URL("../src/components/modules/"+name+".tsx",import.meta.url),"utf8");assert.match(s,/method==="gemini"&&<InvoiceReader compact/);assert.match(s,/method&&\(method==="manual"\|\|readReady\)/);assert.match(s,/ReceiptPaymentFields/);}});

test('cotejo previo distingue RUT ajeno, documento duplicado y folio nuevo',async()=>{
 const {receiptDocumentCheck}=await import('../src/lib/receipt-document-check.ts');
 const known=[{issuer_rut:'78519120K',document_type:'Factura',document_folio:'900004'}];
 assert.equal(receiptDocumentCheck('78.519.120-K','79.722.860-5','Factura','900004',known),'wrong-supplier');
 assert.equal(receiptDocumentCheck('78.519.120-k','78519120K','Factura',' 900004 ',known),'duplicate');
 assert.equal(receiptDocumentCheck('78.519.120-K','78519120K','Factura','900009',known),null);
 assert.equal(receiptDocumentCheck('79.722.860-5','797228605','Factura','900004',known),null);
 assert.equal(receiptDocumentCheck('','78519120K','Factura','900004',known),'missing-issuer');
 assert.equal(receiptDocumentCheck('78519120K','78519120K','Factura','',known),'missing-folio');
});

test('carga móvil: conserva el PDF con firma válida y respeta el presupuesto multipart',async()=>{
 const bytes=new Uint8Array(MAX_RECEIPT_FILE_BYTES);
 bytes.set(Buffer.from('%PDF-1.4\n'));
 const input=new File([bytes],'factura.pdf',{type:'application/octet-stream'});
 const ready=await prepareReceiptUpload(input,()=>assert.fail('un PDF no se convierte'));
 assert.equal(ready.mime,'application/pdf');assert.equal(ready.optimized,false);assert.equal(ready.file.size,input.size);
 const form=new FormData();form.set('receipt_id',id(900)); form.set('file',ready.file);
 assert.ok((await new Response(form).arrayBuffer()).byteLength<4_500_000);
 await assert.rejects(prepareReceiptUpload(new File([bytes,'x'],'exceso.pdf')),/PDF supera 4 MB/);
});
test('carga móvil optimiza fotos grandes y HEIC decodificable, y no envía formatos rechazados',async()=>{
 const jpeg=Uint8Array.from([255,216,255,224,0,16]);
 const jpegSmall=new File([jpeg],'camera.jpg',{type:'image/jpeg'});
 assert.equal((await prepareReceiptUpload(jpegSmall,()=>assert.fail('foto pequeña no debe perder calidad'))).optimized,false);
 const big=new File([jpeg,new Uint8Array(MAX_RECEIPT_FILE_BYTES)],'camera.JPG',{type:'image/jpeg'});
 const ready=await prepareReceiptUpload(big,async()=>jpegSmall);
 assert.equal(ready.file.name,'camera-optimizada.jpg');assert.equal(ready.mime,'image/jpeg');assert.equal(ready.optimized,true);
 const heic=new File([Uint8Array.from([0,0,0,24]),Buffer.from('ftypheic000000000000')],'camera.HEIC',{type:'image/heic'});
 assert.equal((await prepareReceiptUpload(heic,async()=>jpegSmall)).optimized,true);
 await assert.rejects(prepareReceiptUpload(new File(['<html>'],'falso.jpg'),()=>assert.fail('no decodificar contenido desconocido')),/No se pudo abrir esta foto/);
 await assert.rejects(prepareReceiptUpload(heic,async()=>{throw Error('HEIC no disponible')}),/HEIC no disponible/);
});
test('errores de lectura: 413 y respuesta no JSON muestran mensajes útiles',async()=>{
 await assert.rejects(readReceiptAnalysisResponse(new Response('<html>413</html>',{status:413})),/límite de carga/i);
 await assert.rejects(readReceiptAnalysisResponse(new Response('<html>502</html>',{status:502})),/ingreso manual/i);
 await assert.rejects(readReceiptAnalysisResponse(Response.json({error:'Servicio de lectura temporalmente limitado'},{status:429})),/temporalmente limitado/i);
 assert.deepEqual(await readReceiptAnalysisResponse(Response.json({extracted:{lines:[]},ok:true})),{extracted:{lines:[]},ok:true});
});

test('OC parcial optativa: dos folios suman una vez y no reabren históricos',async()=>{
 const db=new PGlite();
 try{
  await db.exec(await readFile(new URL('./fixtures/receipt-schema.sql',import.meta.url),'utf8'));
  await db.exec("create table clients(id uuid primary key,business_center text);");
  for(const name of ['20261118011206_receipt_integrity_v2','20261123120000_confirm_receipt_once_v3','20261209175500_business_centers_master','20261209180500_receipt_buyer_center','20261209182000_allow_empty_business_centers','20261210014908_recepcion_multi_factura_tramo_a'])
   await db.exec(await readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8'));
  await db.query("insert into user_profiles values ($1,'Admin Total',true,'Operador QA','qa@example.test')",[id(1)]);
  await db.query("insert into suppliers values ($1,'Proveedor QA','76.123.456-0',true)",[id(2)]);
  await db.query("insert into materials(id) values ($1),($2)",[id(3),id(4)]);
  for(const i of [20,30,40]){
   await db.query("insert into purchase_orders values($1,$2,'Emitida',600)",[id(i),id(2)]);
   await db.query("insert into purchase_order_lines values($1,$2,$3,4,100),($4,$2,$5,2,100)",[id(i+1),id(i),id(3),id(i+2),id(4)]);
  }
  await db.query("select set_config('test.uid',$1,false)",[id(1)]);await db.exec('set role authenticated');
  const line=(i,qty,material=3)=>({purchase_order_line_id:id(i),material_id:id(material),received_qty:qty,actual_unit_net:100});
  const document=(po,folio,lines,extra={})=>{const n=lines.reduce((a,l)=>a+l.received_qty*l.actual_unit_net,0);return{purchase_order_id:id(po),supplier_rut:'76.123.456-0',billing_recipient_rut:'1-9',document_type:'Factura',document_date:'2026-12-09',document_folio:folio,document_net:n,vat_amount:n*.19,document_total:n*1.19,...extra}};
  const confirm=async(d,l)=>(await db.query('select public.confirm_receipt_once_v3($1::jsonb,$2::jsonb) result',[JSON.stringify(d),JSON.stringify(l)])).rows[0].result;
  const posted=async()=>Number((await db.query('select coalesce(sum(signed_quantity),0) qty from inventory_movements')).rows[0].qty);
  const firstLines=[line(21,1),line(22,2,4)], first=document(20,'PRIMERA',firstLines,{keep_purchase_order_open:true});
  const p1=await confirm(first,firstLines);
  assert.equal(p1.keptOpen,true);assert.equal(p1.orderStatus,'Emitida');assert.equal(Number(p1.outstanding),3);assert.equal(await posted(),3);
  const secondLines=[line(21,3)];const second=document(20,'SEGUNDA',secondLines);
  await assert.rejects(confirm({...second,document_folio:'PRIMERA'},secondLines),/contenido diferente/i);
  await assert.rejects(confirm({...second,supplier_rut:'1-9'},secondLines),/emisor/i);
  await assert.rejects(confirm({...second,billing_recipient_rut:'1-8'},secondLines),/receptor.*válido/i);
  assert.equal(await posted(),3);
  const p2=await confirm(second,secondLines);
  assert.equal(p2.orderStatus,'Cerrada');assert.equal(p2.status,'Conforme');assert.equal(Number(p2.outstanding),0);
  assert.equal((await confirm(first,firstLines)).id,p1.id);assert.equal((await confirm(second,secondLines)).id,p2.id);assert.equal(await posted(),6);
  await assert.rejects(confirm({...second,document_folio:'TERCERA'},secondLines),/OC cerrada/i);
  const oldLines=[line(31,2)];const legacy=await confirm(document(30,'DERIVADA',oldLines,{pending_resolution:[{purchase_order_line_id:id(31),decision:'otro'}]}),oldLines);
  assert.equal(legacy.orderStatus,'Cerrada incompleta');assert.equal(Number(legacy.outstanding),4);
  await assert.rejects(confirm(document(30,'NO-REABRE',oldLines,{keep_purchase_order_open:true}),oldLines),/OC cerrada/i);
  const pick=[line(41,1)];
  await assert.rejects(confirm(document(40,'CONFLICTO',pick,{keep_purchase_order_open:true,pending_resolution:[{purchase_order_line_id:id(41),decision:'otro'}]}),pick),/no ambos/i);
  assert.equal(await posted(),8);
 }finally{await db.close();}
});

test('Operaciones (Admin) recibe sola: stock inmediato, firmado y Gerencia informada',async()=>{
 const db=new PGlite();
 try{
  await db.exec(await readFile(new URL('./fixtures/receipt-schema.sql',import.meta.url),'utf8'));
  await db.exec("create table clients(id uuid primary key,business_center text);");
  // Tabla mínima para compilar la función de Toma Física incluida en la migración.
  await db.exec("create table inventory_count_tasks(id uuid primary key default gen_random_uuid(),assigned_to uuid not null,created_by uuid not null,created_at timestamptz not null default now(),status text not null default 'assigned',rows jsonb not null,reason text,submitted_at timestamptz,approved_by uuid,approved_at timestamptz,rejection_reason text,code_hash text,code_by uuid,code_until timestamptz,attempts integer not null default 0);");
  for(const name of ['20261118011206_receipt_integrity_v2','20261123120000_confirm_receipt_once_v3','20261209175500_business_centers_master','20261209180500_receipt_buyer_center','20261209182000_allow_empty_business_centers','20261210014908_recepcion_multi_factura_tramo_a','20261210022403_recepcion_parcial_perfiles_operativos','20261214110000_operaciones_confirma_recepcion','20261214200000_operaciones_sin_oc_no_carga_stock','20261216120000_todos_reciben_sin_oc_codigo_movimiento'])
   await db.exec(await readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8'));
  await db.query("insert into user_profiles values ($1,'Admin',true,'Operaciones QA','ops@example.test'),($2,'Bodega',true,'Bodega QA','bod@example.test')",[id(1),id(9)]);
  await db.query("insert into suppliers values ($1,'Proveedor QA','76.123.456-0',true)",[id(2)]);
  await db.query("insert into materials(id) values ($1),($2)",[id(3),id(4)]);
  for(const i of [50,60,70]){
   await db.query("insert into purchase_orders values($1,$2,'Emitida',600)",[id(i),id(2)]);
   await db.query("insert into purchase_order_lines values($1,$2,$3,4,100),($4,$2,$5,2,100)",[id(i+1),id(i),id(3),id(i+2),id(4)]);
  }
  const as=async u=>{await db.exec('reset role');await db.query("select set_config('test.uid',$1,false)",[id(u)]);await db.exec('set role authenticated');};
  const line=(i,qty,material=3)=>({purchase_order_line_id:id(i),material_id:id(material),received_qty:qty,actual_unit_net:100});
  const document=(po,folio,lines)=>{const n=lines.reduce((a,l)=>a+l.received_qty*l.actual_unit_net,0);return{purchase_order_id:id(po),supplier_rut:'76.123.456-0',billing_recipient_rut:'1-9',document_type:'Factura',document_date:'2026-12-14',document_folio:folio,document_net:n,vat_amount:n*.19,document_total:n*1.19,shipping_condition:'Incluido',freight_net:0,keep_purchase_order_open:true}};
  const register=async(d,l)=>(await db.query('select public.register_receipt_partial_draft_v1($1::jsonb,$2::jsonb) id',[JSON.stringify(d),JSON.stringify(l)])).rows[0].id;
  const reconcile=async r=>(await db.query('select public.reconcile_receipt_v2($1) result',[r])).rows[0].result;
  const posted=async()=>Number((await db.query('select coalesce(sum(signed_quantity),0) qty from inventory_movements')).rows[0].qty);
  await as(1);
  // Recepción completa por Operaciones: antes fallaba («Indica una OC con saldo parcial…»).
  const full=[line(51,4),line(52,2,4)];
  const r1=await reconcile(await register(document(50,'OPS-COMPLETA',full),full));
  assert.equal(r1.ok,true);assert.equal(r1.orderStatus,'Cerrada');assert.equal(r1.status,'Conforme');assert.equal(await posted(),6);
  // Parcial con saldo en la misma OC y segunda factura que la completa.
  const p1=[line(61,3)];
  const r2=await reconcile(await register(document(60,'OPS-P1',p1),p1));
  assert.equal(r2.orderStatus,'Emitida');assert.equal(Number(r2.outstanding),3);assert.equal(await posted(),9);
  const p2=[line(61,1),line(62,2,4)];
  const r3=await reconcile(await register(document(60,'OPS-P2',p2),p2));
  assert.equal(r3.orderStatus,'Cerrada');assert.equal(r3.status,'Conforme');assert.equal(await posted(),12);
  // Reintento no duplica stock.
  assert.equal((await reconcile(await register(document(60,'OPS-P2',p2),p2))).alreadyPosted,true);assert.equal(await posted(),12);
  // Bodega sigue sin cargar stock; Operaciones sí puede cargar lo que quedó pendiente.
  await as(9);
  const pending=await register(document(70,'BOD-1',[line(71,2)]),[line(71,2)]);
  await assert.rejects(reconcile(pending),/No autorizado para cotejar/);
  assert.equal(await posted(),12);
  await as(1);
  // Un UPDATE directo no puede marcar el documento como cargado sin pasar por la confirmación.
  await assert.rejects(db.query('update receipts set inventory_posted=true where id=$1',[pending]),/Solo Operaciones/);
  assert.equal((await reconcile(pending)).ok,true);assert.equal(await posted(),14);
  // Sin OC, Operaciones también carga stock (DECISIONES 2026-12-16: todos reciben sin OC).
  const noOc={supplier_id:id(2),document_type:'Factura',document_folio:'OPS-SIN-OC',document_date:'2026-12-14',document_net:200,vat_amount:38,document_total:238,no_oc_reason:'Compra urgente sin OC'};
  const withoutOc=(await db.query('select public.register_receipt_v2($1::jsonb,$2::jsonb) id',[JSON.stringify(noOc),JSON.stringify([{material_id:id(3),received_qty:2,actual_unit_net:100}])])).rows[0].id;
  assert.equal((await reconcile(withoutOc)).status,'Confirmada sin OC');
  assert.equal(await posted(),16);
  await db.exec('reset role');
  const log=(await db.query("select actor_id,module,action,new_data from activity_log where entity_table='receipts' and new_data ? 'informar_gerencia' order by action")).rows;
  assert.equal(log.length,5);
  for(const row of log){assert.equal(row.actor_id,id(1));assert.equal(row.module,'Recepción');assert.equal(row.new_data.actor_role,'Admin');assert.equal(row.new_data.informar_gerencia,true);}
  assert.ok(log.some(row=>row.new_data.diferencia_factura===true),'el parcial queda marcado como diferencia factura vs OC');
  const sinOc=(await db.query('select inventory_posted,movement_code,received_by,reconciled_by,no_oc_reason from receipts where id=$1',[withoutOc])).rows[0];
  assert.equal(sinOc.inventory_posted,true);assert.match(sinOc.movement_code,/^MOV-\d{4}-\d{6}$/);assert.equal(sinOc.reconciled_by,id(1));assert.equal(sinOc.no_oc_reason,'Compra urgente sin OC');
 }finally{await db.close();}
});

test('Toma Física: el listado no usa el alias t que choca con la variable de la función',async()=>{
 for(const path of ['../supabase/setup/inventory-count-tasks.sql','../supabase/migrations/20261214110000_operaciones_confirma_recepcion.sql']){
  const sql=await readFile(new URL(path,import.meta.url),'utf8');
  assert.doesNotMatch(sql,/from public\.inventory_count_tasks t left join/);
  assert.match(sql,/from public\.inventory_count_tasks ict left join public\.user_profiles p on p\.id=ict\.assigned_to/);
 }
});

test('La migración 20261216120000 quita el bloqueo sin OC de las dos confirmaciones',async()=>{
 const sql=await readFile(new URL('../supabase/migrations/20261216120000_todos_reciben_sin_oc_codigo_movimiento.sql',import.meta.url),'utf8');
 assert.doesNotMatch(sql,/raise exception 'Recepción sin OC: Operaciones no carga stock sin OC'/);
 assert.equal(sql.split("if v_role='Bodega' and r.purchase_order_id is not null then raise exception").length-1,2);
 assert.match(sql,/create or replace function public\.receive_without_order_v1/);
});

test('Todos reciben sin OC: código de movimiento, quién y por qué en cada recepción',async()=>{
 const db=new PGlite();
 try{
  await db.exec(await readFile(new URL('./fixtures/receipt-schema.sql',import.meta.url),'utf8'));
  await db.exec("create table clients(id uuid primary key,business_center text);");
  await db.exec("create table inventory_count_tasks(id uuid primary key default gen_random_uuid(),assigned_to uuid not null,created_by uuid not null,created_at timestamptz not null default now(),status text not null default 'assigned',rows jsonb not null,reason text,submitted_at timestamptz,approved_by uuid,approved_at timestamptz,rejection_reason text,code_hash text,code_by uuid,code_until timestamptz,attempts integer not null default 0);");
  // Orden real de la rama: 20261214200000 (bloqueo) y luego 20261216120000, que lo reemplaza.
  for(const name of ['20261118011206_receipt_integrity_v2','20261123120000_confirm_receipt_once_v3','20261209175500_business_centers_master','20261209180500_receipt_buyer_center','20261209182000_allow_empty_business_centers','20261210014908_recepcion_multi_factura_tramo_a','20261210022403_recepcion_parcial_perfiles_operativos','20261214110000_operaciones_confirma_recepcion','20261214200000_operaciones_sin_oc_no_carga_stock','20261216120000_todos_reciben_sin_oc_codigo_movimiento'])
   await db.exec(await readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8'));
  const roles=['Admin Total','Admin','Gerencia','Finanzas','Bodega'];
  for(const [i,r] of roles.entries())await db.query("insert into user_profiles values ($1,$2,true,$3,'qa@example.test')",[id(100+i),r,'QA-ALEMSI '+r]);
  await db.query("insert into user_profiles values ($1,'Bodega',false,'QA-ALEMSI inactivo','x@example.test')",[id(199)]);
  await db.query("insert into suppliers values ($1,'QA-ALEMSI Proveedor','76.123.456-0',true)",[id(2)]);
  await db.query("insert into materials(id) values ($1)",[id(3)]);
  await db.query("insert into purchase_orders values($1,$2,'Emitida',200)",[id(50),id(2)]);
  await db.query("insert into purchase_order_lines values($1,$2,$3,2,100)",[id(51),id(50),id(3)]);
  const as=async u=>{await db.exec('reset role');await db.query("select set_config('test.uid',$1,false)",[id(u)]);await db.exec('set role authenticated');};
  const doc=(folio,extra={})=>({supplier_id:id(2),supplier_rut:'76.123.456-0',document_type:'Factura',document_folio:folio,document_date:'2026-12-16',document_net:200,vat_amount:38,document_total:238,no_oc_reason:'QA-ALEMSI compra urgente sin OC',...extra});
  const lines=[{material_id:id(3),received_qty:2,actual_unit_net:100}];
  const receive=async(d,l=lines)=>(await db.query('select public.receive_without_order_v1($1::jsonb,$2::jsonb) result',[JSON.stringify(d),JSON.stringify(l)])).rows[0].result;
  const posted=async()=>Number((await db.query('select coalesce(sum(signed_quantity),0) q from inventory_movements')).rows[0].q);
  const codes=new Set();
  for(const [i,role] of roles.entries()){
   await as(100+i);
   const before=await posted();
   const submitted=doc('QA-ALEMSI-MOV-'+i,{movement_code:'MOV-FALSO',...(i===0?{purchase_order_reference:'OC externa QA 0042'}:{})});
   const r=await receive(submitted);
   assert.equal(r.ok,true,role);assert.equal(r.status,'Confirmada sin OC',role);
   assert.match(r.movementCode,/^MOV-\d{4}-\d{6}$/,role);assert.notEqual(r.movementCode,'MOV-FALSO');
   assert.equal(r.receivedBy,id(100+i),role);assert.equal(r.reason,'QA-ALEMSI compra urgente sin OC',role);
   assert.equal(await posted(),before+2,role+': el stock sube una vez');
   // Reintento con el mismo documento: no duplica stock ni cambia el código.
   const again=await receive(submitted);
   assert.equal(again.alreadyPosted,true,role);assert.equal(again.movementCode,r.movementCode,role);assert.equal(await posted(),before+2,role);
   codes.add(r.movementCode);
   await db.exec('reset role');
   const row=(await db.query('select movement_code,received_by,reconciled_by,no_oc_reason,purchase_order_id,inventory_posted from receipts where id=$1',[r.id])).rows[0];
   assert.deepEqual(row,{movement_code:r.movementCode,received_by:id(100+i),reconciled_by:id(100+i),no_oc_reason:'QA-ALEMSI compra urgente sin OC',purchase_order_id:null,inventory_posted:true},role);
   const ref=(await db.query("select registration_payload->'document'->>'purchase_order_reference' ref from receipts where id=$1",[r.id])).rows[0].ref;
   assert.equal(ref,i===0?'OC externa QA 0042':null,role+': se conserva referencia opcional sin crear vínculo');
   const log=(await db.query("select actor_id,actor_name,new_data from activity_log where entity_id=$1 and action='Recepción sin OC con código de movimiento'",[r.id])).rows;
   assert.equal(log.length,1,role+': una sola línea de bitácora pese al reintento');
   assert.equal(log[0].actor_id,id(100+i));assert.equal(log[0].actor_name,'QA-ALEMSI '+role);
   assert.equal(log[0].new_data.movement_code,r.movementCode);assert.equal(log[0].new_data.actor_role,role);assert.equal(log[0].new_data.no_oc_reason,'QA-ALEMSI compra urgente sin OC');
   const conf=(await db.query("select new_data from activity_log where entity_id=$1 and new_data ? 'informar_gerencia' and new_data ? 'inventory_posted'",[r.id])).rows[0].new_data;
   assert.equal(conf.movement_code,r.movementCode);assert.equal(conf.received_by,id(100+i));
  }
  assert.equal(codes.size,roles.length,'cada recepción tiene su propio código');
  // El código no se puede cambiar después.
  const anyId=(await db.query('select id from receipts limit 1')).rows[0].id;
  await assert.rejects(db.query("update receipts set movement_code='MOV-0000-000000' where id=$1",[anyId]),/requiere regularización|no se puede modificar/);
  // Límites: motivo corto, documento con OC, usuario inactivo y anónimo.
  await as(104);
  const stock=await posted();
  await assert.rejects(receive(doc('QA-ALEMSI-CORTO',{no_oc_reason:'corto'})),/Justificación sin OC obligatoria/);
  await assert.rejects(receive(doc('QA-ALEMSI-CON-OC',{purchase_order_id:id(50)})),/no debe indicar orden de compra/);
  // Bodega sigue sin cargar stock de un documento con OC.
  const withOc=(await db.query('select public.register_receipt_partial_draft_v1($1::jsonb,$2::jsonb) id',[JSON.stringify({...doc('QA-ALEMSI-BOD-OC'),no_oc_reason:undefined,purchase_order_id:id(50),keep_purchase_order_open:true,shipping_condition:'Incluido',freight_net:0}),JSON.stringify([{purchase_order_line_id:id(51),material_id:id(3),received_qty:2,actual_unit_net:100}])])).rows[0].id;
  await assert.rejects(db.query('select public.reconcile_receipt_v2($1)',[withOc]),/No autorizado para cotejar/);
  await db.exec('reset role');
  assert.match((await db.query('select movement_code from receipts where id=$1',[withOc])).rows[0].movement_code,/^MOV-\d{4}-\d{6}$/,'también con OC');
  await assert.rejects(db.query("update receipts set movement_code='MOV-0000-000000' where id=$1",[withOc]),/no se puede modificar/);
  await as(104);
  await as(199);
  await assert.rejects(receive(doc('QA-ALEMSI-INACTIVO')),/No autorizado para recibir sin OC/);
  await db.exec('reset role');await db.exec('set role anon');
  await assert.rejects(receive(doc('QA-ALEMSI-ANON')),/permission denied/);
  await db.exec('reset role');
  assert.equal(await posted(),stock,'los rechazos no mueven stock');
 }finally{await db.close();}
});

test('Gemini bloquea los datos cotejados y deja corregir sólo discrepancias',async()=>{
 const {receiptReadLocks,receiptLineLocks}=await import('../src/lib/receipt-read-locks.ts');
 const valid={supplier_rut:'79.722.860-5',document_type:'Factura',folio:'96201205',date:'2026-12-20',net:29480,vat:5601,total:35081};
 assert.deepEqual(receiptReadLocks(valid),{issuer:true,recipient:false,type:true,folio:true,date:true,totals:true});
 assert.equal(receiptReadLocks({...valid,date:'2026-02-30'}).date,false);
 assert.equal(receiptReadLocks({...valid,total:null}).totals,false);
 assert.equal(receiptReadLocks({...valid,vat:100}).totals,false);
 assert.deepEqual(receiptLineLocks({quantity:7,line_net:7280},7,1040),{quantity:true,price:true});
 assert.deepEqual(receiptLineLocks({quantity:6,unit_net:1040},7,1040),{quantity:false,price:true});
 assert.deepEqual(receiptLineLocks({quantity:7,unit_net:1044},7,1040),{quantity:true,price:false});
 assert.deepEqual(receiptLineLocks({quantity:null,unit_net:null}),{quantity:false,price:false});
});

test('Compras conserva la OC y la referencia manual nunca sustituye ese vínculo',async()=>{
 const file=async p=>readFile(new URL(p,import.meta.url),'utf8');
 const purchase=await file('../src/components/modules/PurchaseOrdersModule.tsx');
 assert.match(purchase,/vista=recepcion&oc="\+encodeURIComponent\(o.id\)/);
 const panel=await file('../src/components/modules/ReceiptNoOcPanel.tsx');
 assert.match(panel,/method==="manual"&&ocReference.trim\(\)/);
 assert.match(panel,/Referencia de OC \(opcional\)/);
 assert.doesNotMatch(panel,/purchase_order_id:/);
 const action=await file('../src/app/receipt-no-oc-actions.ts');
 assert.match(action,/orderReference\?\{purchase_order_reference:orderReference\}:\{\}/);
 assert.match(action,/orden vinculada debe recibirse por el flujo con OC/);
});

test('Compras y Recepción ofrecen registro con OC sólo a los perfiles admitidos',async()=>{
 const {canRegisterReceiptWithOrder}=await import('../src/lib/receipt-transactions.ts');
 assert.deepEqual(['Admin Total','Admin','Gerencia','Finanzas','Bodega'].map(canRegisterReceiptWithOrder),[true,true,false,false,true]);
 const env={ALEMSI_RECEIPT_V2:'1',ALEMSI_RECEIPT_V3:'1',NEXT_PUBLIC_SUPABASE_URL:'https://vxqxbjkttymgvyskzheu.supabase.co',ALEMSI_RECEIPT_TEST_SUPABASE_REF:'vxqxbjkttymgvyskzheu'};
 assert.match(receiptConfirmationForRole('Bodega',env).reason,/pendiente de cotejo/);
 const action=await readFile(new URL('../src/app/receipt-actions.ts',import.meta.url),'utf8');
 assert.ok(action.indexOf('if(profile.role==="Bodega"){')<action.indexOf('supabase.rpc("reconcile_receipt_v2"'));
});

test('La guía firmada y su exportación nunca reemplazan un cero por cantidad pedida',async()=>{
 const {dispatchGuideQuantity}=await import('../src/lib/dispatch-guide-quantity.ts');
 assert.equal(dispatchGuideQuantity({required_qty:7,delivered_qty:0},true),0);
 assert.equal(dispatchGuideQuantity({required_qty:7,delivered_qty:null},true),0);
 assert.equal(dispatchGuideQuantity({required_qty:7,delivered_qty:'3'},true),3);
 assert.equal(dispatchGuideQuantity({required_qty:7,delivered_qty:0},false),7);
 const route=await readFile(new URL('../src/app/api/reports/deliveries-zip/route.ts',import.meta.url),'utf8');
 const screen=await readFile(new URL('../src/app/despachos/[id]/guia/page.tsx',import.meta.url),'utf8');
 assert.match(route,/quantity:dispatchGuideQuantity\(l,true\)/);
 assert.match(screen,/dispatchGuideQuantity\(l,Boolean\(d.delivered_at\)\)/);
});

test("montos manuales con y sin OC: IVA, edición y reinicio sin ceros en el borrador",()=>{
 const draft=editReceiptNet(emptyReceiptAmountDraft,"465",true);
 assert.deepEqual(draft,{net:"465",vat:"88",total:"553"});
 assert.deepEqual(editReceiptVat(draft,"0"),{net:"465",vat:"0",total:"465"});
 assert.deepEqual(editReceiptVat(draft,""),{net:"465",vat:"",total:"465"});
 assert.deepEqual(editReceiptNet(draft,"",true),{net:"",vat:"",total:""});
 assert.deepEqual(editReceiptNet(draft,"0",true),{net:"0",vat:"0",total:"0"});
 assert.deepEqual(editReceiptNet(emptyReceiptAmountDraft,"465",false),{net:"465",vat:"",total:""});
 assert.deepEqual(editReceiptNet(emptyReceiptAmountDraft,"465",true),draft);
});

test("tres hojas de una factura se conservan en un solo PDF con orden de páginas",async()=>{const {prepareReceiptPhotoPages,receiptPdfPageCount}=await import("../src/lib/receipt-file.ts");const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGVEAAAAASUVORK5CYII=","base64");const photos=[1,2,3].map(i=>new File([png],`hoja-${i}.png`,{type:"image/png"}));const result=await prepareReceiptPhotoPages(photos);assert.equal(result.mime,"application/pdf");assert.equal(await receiptPdfPageCount(result.file),3);});
