import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {calculatePayable,invoicePaymentState} from '../src/lib/ac-invoice-credit.ts';
test('vencimiento comercial registrado sin inventar una recepción SII',()=>{
 const base={paymentTerms:'Crédito',siiReceiptDate:null,commercialDueDate:'2026-12-25',today:'2026-12-22',totalCLP:1000,accreditedCLP:300};
 const p=calculatePayable(base);
 assert.equal(p.remainingDays,3);assert.equal(p.claimDeadline,null);assert.equal(p.outstandingCLP,700);assert.equal(p.state,'Por Vencer');
 assert.equal(calculatePayable({...base,today:'2026-12-27'}).lateDays,2);
 assert.equal(invoicePaymentState(1000,300),'Parcial');assert.equal(invoicePaymentState(1000,1000),'Pagada');
 assert.equal(calculatePayable({...base,siiReceiptDate:'2026-12-22',creditDays:30}).dueDate,'2027-01-21');
});
test('pagos aislados: Finanzas registra; Operaciones no; abono, saldo, duplicado y sobrepago',async()=>{
 const db=new PGlite();
 const a='00000000-0000-0000-0000-000000000001',o='00000000-0000-0000-0000-000000000002',f='00000000-0000-0000-0000-000000000003';
 try{
  await db.exec(`create schema auth;create role authenticated;create role anon;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;create table public.user_profiles(id uuid primary key,active boolean,role text);create table public.receipts(id uuid primary key,supplier_id uuid,document_folio text,document_type text,document_total numeric);grant select on public.user_profiles,public.receipts to authenticated;insert into user_profiles values ('${a}',true,'Finanzas'),('${o}',true,'Operaciones');insert into receipts values ('${f}',null,'123','Factura',1000);`);
  await db.exec(await readFile(new URL('../supabase/migrations/20261222200000_supplier_invoice_payments.sql',import.meta.url),'utf8'));
  await db.exec(`set role authenticated;select set_config('test.uid','${a}',false);`);
  await db.exec(`insert into ac_factura_credito(factura_id,condicion_pago,dias_credito,fecha_emision) values ('${f}','Crédito',30,'2026-12-01');`);
  const pay=(n,ref)=>db.exec(`insert into ac_factura_pagos(factura_id,monto_clp,fecha_pago,referencia) values ('${f}',${n},'2020-01-01','${ref}')`);
  await pay(300,'A');await assert.rejects(()=>pay(300,'A'),/duplicate/);await assert.rejects(()=>pay(701,'B'),/saldo/);await pay(700,'B');
  const q=await db.query('select sum(monto_clp) as total from ac_factura_pagos');assert.equal(Number(q.rows[0].total),1000);
  await assert.rejects(()=>db.exec('delete from ac_factura_pagos'),/permission denied/);
  await db.exec(`select set_config('test.uid','${o}',false);`);assert.equal((await db.query('select * from ac_factura_pagos')).rows.length,0);
  await assert.rejects(()=>pay(1,'C'),/autorización|row-level security/);
 }finally{await db.close()}
});
