import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {checkReceiptOrderBuyer} from "../src/lib/receipt-order-buyer.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
test("RUT válido de otro centro no es conciliación; RUT correcto sí",()=>{
 const context={status:"expected",expected_rut:"1-9",center_name:"Centro A"};
 assert.equal(checkReceiptOrderBuyer(context,"1-9"),null);
 assert.equal(checkReceiptOrderBuyer(context,"01-9"),null);
 assert.match(checkReceiptOrderBuyer(context,"2-7"),/empresa adjudicada/);
 assert.equal(checkReceiptOrderBuyer({status:"free"},"2-7"),null);
 assert.match(checkReceiptOrderBuyer(null,"1-9"),/No se pudo verificar/);
 assert.equal(checkReceiptOrderBuyer({status:"ambiguous",message:"Múltiples centros"},"1-9"),"Múltiples centros");
});
test("DB: OC de un centro, consolidada mismo centro, centro ambiguo/ausente y libre; sin cambios históricos/stock",async()=>{
 const db=new PGlite();try{
 await db.exec(`
create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
create table public.user_profiles(id uuid primary key,role text,active boolean);
create function public.current_app_role() returns text language sql stable security definer as $$select role from public.user_profiles where id=auth.uid() and active$$;
create table public.business_centers(id uuid primary key,rut text,name text);
create table public.clients(id uuid primary key,business_center_id uuid);
create table public.contracts(id uuid primary key,client_id uuid);
create table public.campaigns(id uuid primary key,contract_id uuid);
create table public.supply_runs(id uuid primary key,contract_id uuid,campaign_id uuid);
create table public.purchase_orders(id uuid primary key,supply_run_id uuid,order_type text);
create table public.purchase_order_lines(id uuid primary key,purchase_order_id uuid,supply_line_id uuid);
create table public.installations(id uuid primary key,contract_id uuid);
create table public.supply_allocations(supply_line_id uuid,installation_id uuid);
create table public.receipts(id uuid primary key,purchase_order_id uuid,document_type text,billing_recipient_rut text,inventory_posted boolean default false);
create table public.inventory_movements(id int primary key,qty int);
grant select,insert,update on public.receipts to authenticated;
grant usage on schema auth to authenticated,anon;
`);
 const q=(s,p=[])=>db.query(s,p);
 await q("insert into user_profiles values($1,'Admin Total',true),($2,'Admin',true),($3,'Bodega',true),($4,'Finanzas',true),($5,'Admin',false)",[1,2,3,4,5].map(id));
 await q("insert into business_centers values($1,'1-9','Centro A'),($2,'2-7','Centro B')",[id(6),id(7)]);
 await q("insert into clients values($1,$5),($2,$6),($3,$5),($4,null)",[11,12,13,14,6,7].map(id));
 await q("insert into contracts values($1,$5),($2,$6),($3,$7),($4,$8)",[21,22,23,24,11,12,13,14].map(id));
 await q("insert into campaigns values($1,$3),($2,$4)",[31,32,21,22].map(id));
 await q("insert into supply_runs values($1,$6,$7),($2,null,null),($3,null,null),($4,$8,null),($5,$6,$9)",[41,42,43,44,45,21,31,24,32].map(id));
 await q("insert into purchase_orders values($1,$7,'Abastecimiento'),($2,$8,'Abastecimiento'),($3,$9,'Abastecimiento'),($4,$10,'Abastecimiento'),($5,$11,'Abastecimiento'),($6,null,'Libre')",[51,52,53,54,55,56,41,42,43,44,45].map(id));
 await q("insert into installations values($1,$4),($2,$5),($3,$6)",[71,72,73,21,22,23].map(id));
 await q("insert into purchase_order_lines values($1,$3,$5),($2,$4,$6)",[61,62,52,53,81,82].map(id));
 await q("insert into supply_allocations values($1,$3),($1,$4),($2,$3),($2,$5)",[81,82,71,72,73].map(id));
 await q("insert into receipts values($1,$2,'Factura','2-7',true)",[id(99),id(51)]);
 await q("insert into inventory_movements values(1,55)");
 await db.exec(read("supabase/migrations/20261223124000_receipt_order_buyer_context.sql"));
 const actor=async n=>{await db.exec("reset role;set role authenticated");await q("select set_config('qa.uid',$1,false)",[id(n)])};
 const ctx=async n=>(await q("select public.receipt_order_buyer_context_v1($1) as ctx",[id(n)])).rows[0].ctx;
 const insert=(n,po,rut,doc="Factura")=>q("insert into receipts(id,purchase_order_id,document_type,billing_recipient_rut) values($1,$2,$3,$4)",[id(n),po==null?null:id(po),doc,rut]);
 for(const n of [1,2,3]){await actor(n);assert.deepEqual(await ctx(51),{status:"expected",expected_rut:"1-9",center_name:"Centro A"});assert.equal((await ctx(53)).expected_rut,"1-9")}
 await actor(4);await assert.rejects(ctx(51),/No autorizado/);
 await actor(5);await assert.rejects(ctx(51),/No autorizado/);
 await actor(1);
 assert.equal((await ctx(52)).status,"ambiguous");assert.equal((await ctx(54)).status,"missing");assert.equal((await ctx(55)).status,"ambiguous");assert.equal((await ctx(56)).status,"free");
 await assert.rejects(q("select public.receipt_order_buyer_context_internal_v1($1)",[id(51)]),/permission denied/);
 await assert.rejects(insert(100,51,"2-7"),/empresa adjudicada/);
 await assert.rejects(insert(100,51,null),/empresa adjudicada/);
 await insert(100,51,"1-9");
 await insert(101,53,"1-9");
 await assert.rejects(insert(102,52,"1-9"),/más de una empresa/);
 await assert.rejects(insert(102,54,"1-9"),/no tiene una empresa/);
 await assert.rejects(insert(102,55,"1-9"),/contradictorios/);
 await insert(103,56,"2-7"); // compra libre
 await insert(104,null,"2-7"); // sin OC
 await insert(105,51,null,"Boleta"); // regla sólo factura
 await assert.rejects(q("update receipts set billing_recipient_rut='2-7' where id=$1",[id(100)]),/empresa adjudicada/);
 await q("update receipts set inventory_posted=true where id=$1",[id(100)]);
 await db.exec("reset role;set role anon");await assert.rejects(ctx(51),/permission denied/);await db.exec("reset role");
 assert.equal((await q("select billing_recipient_rut from receipts where id=$1",[id(99)])).rows[0].billing_recipient_rut,"2-7");
 assert.deepEqual((await q("select * from inventory_movements")).rows,[{id:1,qty:55}]);
 }finally{await db.close()}
});
test("cliente/buscador y acción de servidor comparan la OC antes del RPC de recepción",()=>{
 const ui=read("src/components/modules/ConnectedReceiptModule.tsx"),action=read("src/app/receipt-actions.ts"),api=read("src/app/api/receipts/context/route.ts"),buyer=read("src/lib/receipt-business-center.ts");
 assert.match(action,/verifyReceiptBuyer\(supabase,documentType,formData.get\("billing_recipient_rut"\),purchaseOrderId\)/);
 assert.match(buyer,/receipt_order_buyer_context_v1/);
 assert.match(buyer,/checkReceiptOrderBuyer\(context,recipientRut\)/);
 assert.match(api,/buyer_order_id/);
 assert.match(ui,/Empresa receptora de esta OC/);
 assert.match(ui,/checkReceiptOrderBuyer\(buyerContext,billingRecipientRut\)/);
 assert.match(ui,/normalizeBusinessCenterRut\(billingRecipientRut\)===buyerContext.expected_rut/);
});
