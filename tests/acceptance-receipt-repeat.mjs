import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const read=(path)=>readFile(new URL(path,import.meta.url),'utf8');

test('100 lotes sintéticos: dos folios, saldo, reintentos y Kardex (D09–D10 parcial)', async t=>{
 const db=new PGlite();
 try {
  await db.exec(await read('./fixtures/receipt-schema.sql'));
  await db.exec('create table clients(id uuid primary key,business_center text);');
  for(const m of ['20261118011206_receipt_integrity_v2','20261123120000_confirm_receipt_once_v3','20261209175500_business_centers_master','20261209180500_receipt_buyer_center','20261209182000_allow_empty_business_centers','20261210014908_recepcion_multi_factura_tramo_a','20261210022403_recepcion_parcial_perfiles_operativos'])
   await db.exec(await read('../supabase/migrations/'+m+'.sql'));
  const q=(sql,params=[])=>db.query(sql,params);
  await q("insert into user_profiles values ($1,'Admin Total',true,'Operador QA','qa@example.invalid')",[id(1)]);
  await q("insert into suppliers values ($1,'Proveedor QA','76.123.456-0',true)",[id(2)]);
  await q('insert into materials(id) values ($1)',[id(3)]);
  for(let i=0;i<100;i++){
   const [po,line]=[1000+i*2,1001+i*2].map(id);
   const ordered=3+(i%7),price=100+i*100;
   await q("insert into purchase_orders values($1,$2,'Emitida',$3)",[po,id(2),ordered*price]);
   await q('insert into purchase_order_lines values($1,$2,$3,$4,$5)',[line,po,id(3),ordered,price]);
  }
  await q("select set_config('test.uid',$1,false)",[id(1)]);await db.exec('set role authenticated');
  let cumulative=0;
  for(let i=0;i<100;i++) await t.test('lote '+String(i+1).padStart(3,'0'),async()=>{
   const [po,line]=[1000+i*2,1001+i*2].map(id);
   const ordered=3+(i%7),partial=1+(i%(ordered-1)),pending=ordered-partial,price=100+i*100;
   const post=async(part,amount,keep,rut='76.123.456-0')=>{
    const n=amount*price,vat=Math.round(n*.19);
    const doc={purchase_order_id:po,supplier_rut:rut,billing_recipient_rut:'1-9',document_type:'Factura',document_date:'2026-12-09',document_folio:'QA-REPETICION-'+i+'-'+part,document_net:n,vat_amount:vat,document_total:n+vat,keep_purchase_order_open:keep};
    const lines=[{purchase_order_line_id:line,material_id:id(3),received_qty:amount,actual_unit_net:price}];
    return (await q('select public.confirm_receipt_once_v3($1::jsonb,$2::jsonb) result',[JSON.stringify(doc),JSON.stringify(lines)])).rows[0].result;
   };
   const qty=async()=>Number((await q('select coalesce(sum(signed_quantity),0) qty from inventory_movements')).rows[0].qty);
   assert.equal(await qty(),cumulative,'Kardex anterior');
   const first=await post(1,partial,true);
   assert.equal(first.orderStatus,'Emitida');assert.equal(Number(first.outstanding),pending);
   assert.equal(await qty(),cumulative+partial);
   assert.equal((await post(1,partial,true)).id,first.id);
   await assert.rejects(post(2,pending,false,'1-9'),/emisor/i);
   await assert.rejects(post(1,pending+1,false),/contenido diferente/i);
   assert.equal(await qty(),cumulative+partial,'reintento/rechazo no mueve stock');
   const second=await post(2,pending,false);
   assert.equal(second.orderStatus,'Cerrada');assert.equal(Number(second.outstanding),0);
   assert.equal((await post(2,pending,false)).id,second.id);
   assert.notEqual(first.id,second.id);
   cumulative+=ordered;
   assert.equal(await qty(),cumulative);
   assert.equal(Number((await q('select count(*) n from inventory_movements')).rows[0].n),(i+1)*2);
  });
 }finally{await db.close()}
});
