import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {PDFDocument} from "pdf-lib";
import {validatePaperPdf} from "../src/lib/dispatch-paper-pdf.ts";
import {eligiblePaperEvidence,canManagePaperEvidence,paperEvidencePath} from "../src/lib/dispatch-paper-evidence.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
const marker="RECEPCION SIN FIRMA DIGITAL", delivered={status:"Entregado conforme",delivered_at:"2026-12-23T05:00:00Z",recipient_signature:null,observations:"CAMPAÑA: ejemplo · "+marker};
test("el respaldo exige entrega recibida sin firma, rol autorizado y folio UUID",()=>{
 assert.equal(eligiblePaperEvidence(delivered),true);
 for(const d of [{...delivered,delivered_at:null},{...delivered,recipient_signature:"firma"},{...delivered,status:"En tránsito"},{...delivered,status:"Rechazado/No entregado"},{...delivered,observations:"texto "+marker}])assert.equal(eligiblePaperEvidence(d),false);
 for(const role of ["Admin Total","Gerencia","Admin","Bodega"])assert.equal(canManagePaperEvidence(role),true);
 for(const role of ["Finanzas","Supervisora","Operaciones","anon",null])assert.equal(canManagePaperEvidence(role),false);
 assert.equal(paperEvidencePath(id(1)),id(1)+"/signed.pdf");
 assert.equal(paperEvidencePath("../"+id(1)),null);
});
test("PDF real y máximo 4 MB; rechazo de formato falso y PDF corrupto",async()=>{
 const pdf=await PDFDocument.create();pdf.addPage();const bytes=await pdf.save();
 await validatePaperPdf(bytes);
 await assert.rejects(validatePaperPdf(new Uint8Array()),/4 MB/);
 await assert.rejects(validatePaperPdf(new Uint8Array(4*1024*1024+1)),/4 MB/);
 await assert.rejects(validatePaperPdf(new TextEncoder().encode("<html>no PDF</html>")),/no corresponde/);
 await assert.rejects(validatePaperPdf(new TextEncoder().encode("%PDF-1.7\ncorrupt")),/dañado/);
});
test("bucket privado, permiso por rol/folio, autor real, auditoría idempotente y stock inalterado",async()=>{
 const db=new PGlite();try{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;create schema storage;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
 grant usage on schema auth,storage to authenticated,anon;
 create table public.user_profiles(id uuid primary key,role text,active boolean);
 create table public.dispatches(id uuid primary key,status text,delivered_at timestamptz,recipient_signature text,observations text);
 create table public.inventory_movements(id integer primary key,quantity int);
 create table public.delivery_route_dispatches(dispatch_id uuid,route_id uuid);
 create table public.activity_log(actor_id uuid,module text,action text,entity_table text,entity_id uuid,new_data jsonb);
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text,owner_id text,created_at timestamptz,metadata jsonb,unique(bucket_id,name));
 alter table storage.objects enable row level security;
 grant select,insert,update,delete on storage.objects to authenticated,anon;
 grant select on public.user_profiles,public.dispatches to authenticated;
 `);
 await db.exec(read("supabase/migrations/20261223123000_dispatch_paper_evidence.sql"));
 const q=(s,p=[])=>db.query(s,p);
 await q("insert into user_profiles values($1,'Gerencia',true),($2,'Admin',true),($3,'Bodega',true),($4,'Finanzas',true),($5,'Supervisora',true),($6,'Gerencia',false)",[1,2,3,4,5,6].map(id));
 await q("insert into dispatches values($1,'Entregado conforme',now(),null,$5),($2,'En tránsito',null,null,$5),($3,'Entregado conforme',now(),'firma',$5),($4,'Entrega parcial',now(),null,$5)",[id(11),id(12),id(13),id(14),marker]);
 await q("insert into inventory_movements values(1,8)");
 await q("insert into delivery_route_dispatches values($1,$2)",[id(14),id(99)]);
 const routeBefore=(await q("select * from delivery_route_dispatches")).rows;
 const before=(await q("select * from dispatches order by id")).rows;
 const bucket=(await q("select public,file_size_limit,allowed_mime_types from storage.buckets")).rows[0];
 assert.equal(bucket.public,false);assert.equal(Number(bucket.file_size_limit),4194304);assert.deepEqual(bucket.allowed_mime_types,["application/pdf"]);
 const actor=async n=>{await db.exec("reset role;set role authenticated");await q("select set_config('qa.uid',$1,false)",[id(n)])};
 const add=(n,owner)=>q("insert into storage.objects values('dispatch-paper-evidence',$1,$2,now(),'{\"size\":1024,\"mimetype\":\"application/pdf\"}'::jsonb)",[id(n)+"/signed.pdf",id(owner)]);
 const register=n=>q("select public.register_dispatch_paper_evidence_v1($1) as inserted",[id(n)]);
 for(const n of [4,5,6]){await actor(n);await assert.rejects(add(11,n),/row-level security/);await assert.rejects(register(11),/No autorizado/)}
 await actor(1);await assert.rejects(add(12,1),/row-level security/);await assert.rejects(add(13,1),/row-level security/);await assert.rejects(register(11),/Falta un PDF/);
 await assert.rejects(add(11,2),/row-level security/);
 await add(11,1);
 await assert.rejects(register(14),/Falta un PDF/);
 await assert.rejects(q("insert into storage.objects values('dispatch-paper-evidence',$1,$2,now(),'{}'::jsonb)",[id(11)+"/../"+id(14)+"/signed.pdf",id(1)]),/row-level security/);
 assert.equal((await register(11)).rows[0].inserted,true);
 assert.equal((await register(11)).rows[0].inserted,false);
 const evidence=(await q("select * from public.dispatch_paper_evidence")).rows[0];assert.equal(evidence.uploaded_by,id(1));assert.equal(evidence.dispatch_id,id(11));assert.equal(evidence.registered_by,id(1));assert.equal(evidence.byte_size,1024);
 await actor(2);assert.equal((await q("select name from storage.objects")).rows.length,1);assert.equal((await register(11)).rows[0].inserted,false);
 await actor(3);await add(14,3);assert.equal((await register(14)).rows[0].inserted,true);
 assert.equal((await q("update storage.objects set metadata='{}' where name=$1 returning name",[id(11)+"/signed.pdf"])).rows.length,0);
 assert.equal((await q("delete from storage.objects where name=$1 returning name",[id(11)+"/signed.pdf"])).rows.length,0);
 await actor(4);assert.equal((await q("select * from storage.objects")).rows.length,0);assert.equal((await q("select * from public.dispatch_paper_evidence")).rows.length,0);
 await db.exec("reset role;set role anon");await assert.rejects(register(11),/permission denied/);await db.exec("reset role");
 assert.equal((await q("select count(*)::int as n from public.activity_log")).rows[0].n,2);
 assert.deepEqual((await q("select * from dispatches order by id")).rows,before);
 assert.deepEqual((await q("select * from inventory_movements")).rows,[{id:1,quantity:8}]);
 assert.deepEqual((await q("select * from delivery_route_dispatches")).rows,routeBefore);
 }finally{await db.close()}
});
test("API valida PDF, no sustituye originales ni modifica la recepción y descarga con URL temporal",()=>{
 const route=read("src/app/api/reports/dispatch-paper-evidence/route.ts"),ui=read("src/components/modules/DispatchDeliveryModule.tsx");
 assert.match(route,/await validatePaperPdf\(bytes\)/);assert.match(route,/upsert:false/);assert.match(route,/createSignedUrl\(ctx\.path!,60/);
 assert.match(route,/register_dispatch_paper_evidence_v1/);assert.doesNotMatch(route,/\.update\(|\.delete\(|register_direct_campaign_delivery/);
 assert.match(ui,/Respaldo escaneado/);assert.match(ui,/g\.paper_eligible/);
});
