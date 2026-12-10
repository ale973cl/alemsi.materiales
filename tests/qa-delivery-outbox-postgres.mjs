import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";

const r=p=>readFileSync(new URL("../supabase/migrations/"+p,import.meta.url),"utf8");
const old=r("20261130043000_delivery_integrity_v2.sql");
const fn=name=>old.match(new RegExp("create or replace function public\\."+name+"\\([\\s\\S]*?end \\$\\$;","i"))[0];
const U="00000000-0000-4000-8000-000000000001", R="00000000-0000-4000-8000-000000000002", I="00000000-0000-4000-8000-000000000003", D="00000000-0000-4000-8000-000000000004", L="00000000-0000-4000-8000-000000000005", M="00000000-0000-4000-8000-000000000006", T="00000000-0000-4000-8000-000000000007", T2="00000000-0000-4000-8000-000000000008";

test("outbox, canon de entrega, saldos y lease desde PostgreSQL local aislado",async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;create role service_role;create schema auth;
 create function auth.uid() returns uuid language sql as 'select ''${U}''::uuid';
 create table public.user_profiles(id uuid primary key,role text,active boolean,email text);
 create table public.clients(id uuid,legal_name text);
 create table public.contracts(id uuid,name text,client_id uuid);
 create table public.installations(id uuid primary key,name text,contract_id uuid);
 create table public.dispatches(id uuid primary key,installation_id uuid,status text,internal_number text,guide_number text,
  recipient_name text,recipient_rut text,recipient_role text,recipient_signature text,recipient_email text,observations text,
  delivered_by uuid,delivered_at timestamptz,updated_at timestamptz,document_id text,document_url text, storage_status text,email_status text,email_sent_at timestamptz);
 create table public.dispatch_lines(id uuid primary key,dispatch_id uuid,material_id uuid,required_qty numeric,delivered_qty numeric,pending_qty numeric);
 create table public.delivery_routes(id uuid primary key,status text,delivery_assignee_id uuid,completed_at timestamptz,updated_at timestamptz);
 create table public.delivery_route_dispatches(route_id uuid,dispatch_id uuid);
 create table public.activity_log(actor_id uuid,module text,action text,entity_table text,entity_id uuid,new_data jsonb,observation text);
 create table public.inventory_movements(material_id uuid,dispatch_line_id uuid,movement_type text,quantity numeric,signed_quantity numeric,created_by uuid,observation text);
 create table public.email_module_rules(module text,event_code text,active boolean,to_roles text[],cc_roles text[]);
 create table public.email_queue(id uuid primary key default gen_random_uuid(),email_type text,module text,event_code text,related_table text,related_id uuid,to_addresses text[],cc_addresses text[],subject text,payload jsonb,idempotency_key text,status text,attempts int not null default 0,sent_at timestamptz,last_error text, created_at timestamptz default now());
 create unique index email_queue_idempotency_uq on public.email_queue(idempotency_key) where idempotency_key is not null;
 create table public.email_events(email_queue_id uuid,event_type text,provider_message_id text,detail jsonb);
 insert into public.user_profiles values('${U}','Admin',true,'ops@example.invalid');
 insert into public.email_module_rules values('dispatch','signed_delivery_copy',true,ARRAY['Admin'],ARRAY['Admin']);
 insert into public.installations(id,name) values('${I}','Sede QA');
 insert into public.dispatches(id,installation_id,status,internal_number) values('${D}','${I}','En tránsito','QA-1');
 insert into public.dispatch_lines values('${L}','${D}','${M}',5,0,5);
 insert into public.delivery_routes(id,status,delivery_assignee_id) values('${R}','En tránsito','${U}');
 insert into public.delivery_route_dispatches values('${R}','${D}');
 insert into public.inventory_movements(material_id,dispatch_line_id,movement_type,quantity,signed_quantity) values('${M}','${L}','dispatch',5,-5);
 `);
 await db.exec(fn("alemsi_update_route_progress"));
 await db.exec(fn("regularize_dispatch_pending_v2"));
 await db.exec(fn("start_delivery_route_v2"));
 await db.exec(r("20261209162000_allow_assigned_gerencia_delivery.sql"));
 await db.exec(r("20261210213000_delivery_signed_outbox.sql"));
 const one=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0];
 await assert.rejects(db.query("select public.start_delivery_route_v2($1)",[R]),/Ruta no preparada o no autorizada/);
 assert.equal(await one("select count(*)::int from public.inventory_movements where movement_type='dispatch'"),1);
 const register=(env="preview")=>one("select public.register_dispatch_delivery_outbox_v1($1,$2,'Receptor ficticio','1-9',null,'Saldo QA','firma-simulada','recepcion@example.invalid',$3)",[D,JSON.stringify([{line_id:L,delivered_qty:2}]),env]);
 await db.exec("alter table public.email_queue add constraint qa_force_rollback check (false)");
 await assert.rejects(register(),/qa_force_rollback/);
 assert.equal(await one("select status from public.dispatches"),"En tránsito");
 assert.equal(await one("select status from public.delivery_routes"),"En tránsito");
 assert.equal(await one("select delivered_qty::int from public.dispatch_lines"),0);
 await db.exec("alter table public.email_queue drop constraint qa_force_rollback");
 const saved=await register(); assert.equal(saved.status,"Entrega parcial");
 assert.equal(await one("select status from public.delivery_routes"),"Parcialmente entregada");
 assert.deepEqual(await one("select to_addresses from public.email_queue"),["recepcion@example.invalid"]);
 assert.equal(await one("select count(*)::int from public.claim_signed_delivery_email_v1($1,$2,'production')",[saved.emailJobId,T]),0);
 await assert.rejects(register(),/no puede confirmarse dos veces/);
 assert.equal(await one("select count(*)::int from public.email_queue"),1);
 await db.query("select public.regularize_dispatch_pending_v2($1,'Retorno a bodega','Prueba de retorno',null)",[D]);
 assert.equal(await one("select status from public.delivery_routes"),"Completada");
 assert.equal(await one("select sum(signed_quantity)::int from public.inventory_movements"),-2);
 await assert.rejects(db.query("select public.regularize_dispatch_pending_v2($1,'Retorno a bodega','Prueba de retorno',null)",[D]),/no tiene una entrega parcial/);
 assert.equal(await one("select count(*)::int from public.inventory_movements where movement_type='adjustment'"),1);
 // Model a distinct production job as a fixture; no SMTP or Drive credentials.
 await db.query("update public.email_queue set delivery_environment='production' where id=$1",[saved.emailJobId]);
 const claim=(token)=>one("select count(*)::int from public.claim_signed_delivery_email_v1($1,$2,'production')",[saved.emailJobId,token]);
 assert.equal(await claim(T),1);
 assert.equal(await claim(T2),0);
 await assert.rejects(db.query("select public.finish_signed_delivery_email_v1($1,$2,'sent',null,'guia.pdf')",[saved.emailJobId,T]),/sin PDF/);
 await db.query("select public.finish_signed_delivery_email_v1($1,$2,'retry','Faltó PDF',null)",[saved.emailJobId,T]);
 assert.equal(await one("select status from public.email_queue"),"Pendiente");
 assert.equal(await claim(T2),0);
 await db.exec("update public.email_queue set next_attempt_at=now()");
 assert.equal(await claim(T2),1);
 await db.exec("update public.email_queue set processing_phase='Enviando'");
 await assert.rejects(db.query("select public.finish_signed_delivery_email_v1($1,$2,'sent',null,'guia.pdf')",[saved.emailJobId,T2]),/sin PDF/);
 await db.exec("update public.dispatches set document_id='drive-test',document_url='https://drive.google.com/file/d/qa/view',storage_status='Archivado'");
 assert.equal(await one("select public.finish_signed_delivery_email_v1($1,$2,'sent',null,'guia.pdf')",[saved.emailJobId,T2]),true);
 assert.equal(await one("select status from public.email_queue"),"Enviado");
 assert.equal(await one("select email_status from public.dispatches"),"Enviado");
 assert.equal(await one("select detail->'attachments' from public.email_events where event_type='sent'").then(x=>x[0]),"guia.pdf");
 assert.equal(await claim(T),0);
 // Stale preparation may retry; stale SMTP may have succeeded and cannot resend automatically.
 await db.query("update public.email_queue set status='Procesando', processing_phase='Preparando', processing_token=$1, processing_started_at=now()-interval '16 minutes' where id=$2",[T,saved.emailJobId]);
 assert.equal(await one("select public.recover_signed_delivery_email_v1()"),1);
 assert.equal(await one("select status from public.email_queue"),"Pendiente");
 await db.query("update public.email_queue set status='Procesando', processing_phase='Enviando', processing_token=$1, processing_started_at=now()-interval '16 minutes' where id=$2",[T,saved.emailJobId]);
 assert.equal(await one("select public.recover_signed_delivery_email_v1()"),1);
 assert.equal(await one("select status from public.email_queue"),"Bloqueado");
 assert.equal(await claim(T2),0);
 }finally{await db.close()}
});
