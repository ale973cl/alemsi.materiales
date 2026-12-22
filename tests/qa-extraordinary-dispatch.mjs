import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
test("extraordinaria: catálogo completo, Gerencia autoriza, emisión y recepción demuestran movimiento único",async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
create table public.user_profiles(id uuid primary key,role text,active boolean,full_name text,email text);
create table public.clients(id uuid primary key,legal_name text,active boolean);create table public.contracts(id uuid primary key,client_id uuid,active boolean,name text,net_budget numeric);create table public.installations(id uuid primary key,contract_id uuid,active boolean,name text,address text);create table public.materials(id uuid primary key,active boolean,name text,unit text,current_net_price numeric);
create table public.campaigns(id uuid primary key,status text,closed_at timestamptz);
create table public.contract_materials(contract_id uuid,installation_id uuid,material_id uuid,authorized boolean,authorized_qty numeric,coverage_status text);create table public.contract_budget_allocations(contract_id uuid,installation_id uuid,allocated_net numeric);
create table public.campaign_installations(campaign_id uuid,installation_id uuid,status text,justification text);
create table public.supply_runs(id uuid primary key,campaign_id uuid);
create table public.purchase_orders(id uuid primary key,supply_run_id uuid,status text,order_type text);
create table public.surveys(id uuid primary key,campaign_id uuid,installation_id uuid,status text,confirmed_at timestamptz);
create table public.survey_lines(survey_id uuid,material_id uuid,shortage_qty numeric);
create table public.dispatches(id uuid default gen_random_uuid() primary key,campaign_id uuid,installation_id uuid,contract_id uuid,created_at timestamptz default now(),created_by uuid,status text,observations text,dispatched_at timestamptz,updated_at timestamptz,delivered_at timestamptz,recipient_signature text,recipient_name text,recipient_rut text,recipient_role text,delivered_by uuid);
create table public.delivery_routes(id uuid primary key,status text);
create table public.delivery_route_dispatches(dispatch_id uuid,route_id uuid);
create table public.dispatch_lines(id uuid default gen_random_uuid() primary key,dispatch_id uuid,material_id uuid,required_qty numeric,delivered_qty numeric default 0,pending_qty numeric default 0,replacement_cancelled_qty numeric not null default 0);
create table public.inventory_movements(id uuid primary key default gen_random_uuid(),material_id uuid,dispatch_line_id uuid,movement_type text,quantity numeric,signed_quantity numeric,created_by uuid,observation text);
create table public.activity_log(actor_id uuid,module text,action text,entity_table text,entity_id uuid,old_data jsonb,new_data jsonb,observation text);
create function public.alemsi_update_route_progress(p_dispatch_id uuid) returns void language plpgsql as $$begin null;end$$;
create function public.create_dispatch_v1(site uuid,lines jsonb,obs text) returns uuid language plpgsql as $$
declare d uuid; r text;
begin
 select role into r from public.user_profiles where id=auth.uid() and active;
 if r is null or r not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado';end if;
 insert into public.dispatches(installation_id,contract_id,created_by,status,observations) select site,i.contract_id,auth.uid(),'Borrador',obs from public.installations i where i.id=site returning id into d;
 insert into public.dispatch_lines(dispatch_id,material_id,required_qty) select d,(e->>'material_id')::uuid,(e->>'quantity')::numeric from jsonb_array_elements(lines) e;
 return d;
end $$;

create function public.transition_dispatch_v1(p_id uuid,p_status text,p_reason text) returns text language plpgsql as $$declare r text;begin select role into r from public.user_profiles where id=auth.uid(); if r not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado';end if;return p_status;end$$;
`);
 const existing=read("supabase/migrations/20261130043000_delivery_integrity_v2.sql");await db.exec(existing.slice(0,existing.indexOf("create or replace function public.assign_delivery_route_v2")));
 // Reproduce the older deployed version using only already-versioned migrations.
 await db.exec(`drop function public.create_dispatch_v1(uuid,jsonb,text);drop function public.transition_dispatch_v1(uuid,text,text);
 alter table public.dispatches add column guide_number text,add column internal_number text,add column recipient_email text,add column recipient_phone text,add column prepared_at timestamptz,add column ready_at timestamptz,add column in_transit_at timestamptz,add column cancelled_at timestamptz,add column cancellation_reason text;
 alter table public.installations add column delivery_contact_name text,add column delivery_email text,add column general_email text,add column delivery_phone text,add column phone text;
 alter table public.activity_log add column actor_name text;
 create sequence public.dispatch_internal_number_seq;
 `);
 const legacyDispatch=read("supabase/migrations/20260906053000_dispatch_delivery_v1.sql");
 await db.exec(legacyDispatch.slice(legacyDispatch.indexOf("create or replace function public.create_dispatch_v1"),legacyDispatch.indexOf("create or replace function public.register_dispatch_delivery_v1")));
 const legacyClose=read("supabase/migrations/20260905_development_workflow_integration.sql");
 await db.exec(legacyClose.slice(legacyClose.indexOf("create or replace function public.validate_campaign_close"),legacyClose.indexOf("drop trigger if exists campaigns_validate_close")));
 await db.exec("create trigger campaigns_validate_close before update on public.campaigns for each row execute function public.validate_campaign_close()");
 await db.exec(read("supabase/migrations/20261222104000_dispatch_campaign_guard_base.sql"));await db.exec(read("supabase/migrations/20261222104500_dispatch_line_resolutions.sql"));await db.exec(read("supabase/migrations/20261222140000_issue_direct_campaign_dispatch.sql"));await db.exec(read("supabase/migrations/20261222141000_register_direct_campaign_delivery.sql"));await db.exec(read("supabase/migrations/20261222173000_extraordinary_dispatch_authorization.sql"));await db.exec(read("supabase/migrations/20261222190000_auto_complete_delivered_campaign.sql"));
 const q=(s,p=[])=>db.query(s,p);
 await q("insert into user_profiles values($1,'Admin',true,'Operaciones','a@x.cl'),($2,'Gerencia',true,'Gerencia A','g@x.cl'),($3,'Admin Total',true,'Soporte','s@x.cl'),($4,'Finanzas',true,'Finanzas','f@x.cl')",[id(1),id(2),id(3),id(4)]);
 await q("insert into clients values($1,'Cliente',true)",[id(5)]);await q("insert into contracts values($1,$2,true,'Contrato',30000)",[id(6),id(5)]);await q("insert into installations(id,contract_id,active,name,address) values($1,$2,true,'Sede','Dirección')",[id(7),id(6)]);await q("insert into materials values($1,true,'Material fuera de matriz','un',null),($2,true,'Otro','un',100)",[id(8),id(9)]);
 await q("insert into inventory_movements(material_id,signed_quantity) values($1,3),($2,1)",[id(8),id(9)]);
 const role=n=>q("select set_config('qa.uid',$1,false)",[id(n)]);
 const request=(n,mat=8,quantity=2)=>q("select public.request_extraordinary_dispatch_v1($1,$2,'Encargado de sede','Necesidad extraordinaria',null,$3::jsonb) id",[id(n),id(7),JSON.stringify([{material_id:id(mat),quantity}])]);
 const decide=(n,approve)=>q("select public.decide_extraordinary_dispatch_v1($1,$2,'Revisión Gerencia')",[id(n),approve]);
 const issue=(n,prepared=true)=>q("select public.issue_extraordinary_dispatch_v1($1,$2) id",[id(n),prepared]);
 await db.exec("set role authenticated");
 await role(4);await assert.rejects(request(20),/Sin permiso/);
 await role(1);await request(20);await request(20);await assert.rejects(request(20,8,3),/otro despacho/);await assert.rejects(issue(20),/requiere autorización/i);
 await assert.rejects(decide(20,true),/Gerencia/);
 await role(2);await request(21,9,1);await assert.rejects(decide(21,true),/propia cuenta/);await decide(20,true);await assert.rejects(issue(20,false),/preparación física/);await assert.rejects(q("select public.create_dispatch_reserved_v1($1,$2::jsonb,$3)",[id(7),JSON.stringify([{material_id:id(8),quantity:2}]),"EXTRAORDINARIO:"+id(20)+" · GUÍA DIRECTA EXTRAORDINARIA"]),/no vinculada a una autorización en emisión/);
 await db.exec("reset role");assert.equal((await q("select count(*)::int n from dispatches")).rows[0].n,0);
 assert.equal((await q("select count(*)::int n from inventory_movements where movement_type='dispatch'")).rows[0].n,0);
 await db.exec("set role authenticated");await role(2);const guide=(await issue(20)).rows[0].id;assert.equal((await issue(20)).rows[0].id,guide);
 await role(3);await decide(21,false);await assert.rejects(issue(21),/requiere autorización/i);
 await role(1);await request(22,8,2);await role(2);await decide(22,true);await assert.rejects(issue(22),/Stock libre insuficiente/);
 await db.exec("reset role");const row=(await q("select status,observations,delivered_at from dispatches where id=$1",[guide])).rows[0];assert.equal(row.status,"En tránsito");assert.equal(row.delivered_at,null);assert.match(row.observations,/Solicitado por: Encargado de sede/);assert.match(row.observations,/Autorizado por: Gerencia A/);assert.equal((await q("select count(*)::int n from inventory_movements where movement_type='dispatch'")).rows[0].n,1);
 const line=(await q("select id,required_qty from dispatch_lines where dispatch_id=$1",[guide])).rows[0];
 await db.exec("set role authenticated");await role(2);const receive=()=>q("select public.register_direct_campaign_delivery_v1($1,$2::jsonb,'Receptor','12345678-5',null,null,null,true) state",[guide,JSON.stringify([{line_id:line.id,delivered_qty:Number(line.required_qty)}])]);
 assert.equal((await receive()).rows[0].state,"Entregado conforme");await assert.rejects(receive(),/dos veces/);await db.exec("reset role");
 assert.equal((await q("select count(*)::int n from inventory_movements where movement_type='dispatch'")).rows[0].n,1);
 assert.equal((await q("select count(*)::int n from extraordinary_dispatch_requests")).rows[0].n,3);
 // The same installation can take a separate normal campaign after the extraordinary guide.
 await q("insert into campaigns values($1,'Abierta',null)",[id(30)]);await q("insert into campaign_installations values($1,$2,'Completada',null)",[id(30),id(7)]);await q("insert into surveys values($1,$2,$3,'Confirmada',now())",[id(31),id(30),id(7)]);await q("insert into survey_lines values($1,$2,1)",[id(31),id(8)]);
 await db.exec("set role authenticated");await role(2);const campaignGuide=(await q("select public.issue_direct_campaign_dispatch_v1($1,$2,$3::jsonb,$4) id",[id(32),id(31),JSON.stringify([{material_id:id(8),quantity:1}]),"CAMPAÑA:"+id(30)+" · PREPARACIÓN FÍSICA CONFIRMADA · GUÍA DIRECTA DE CAMPAÑA"])).rows[0].id;
 await db.exec("reset role");const cl=(await q("select id from dispatch_lines where dispatch_id=$1",[campaignGuide])).rows[0];await db.exec("set role authenticated");await role(2);assert.equal((await q("select public.register_direct_campaign_delivery_v1($1,$2::jsonb,'Receptor','12345678-5',null,null,null,true) status",[campaignGuide,JSON.stringify([{line_id:cl.id,delivered_qty:1}])])).rows[0].status,"Entregado conforme");await db.exec("reset role");assert.equal((await q("select status from campaigns where id=$1",[id(30)])).rows[0].status,"Cerrada");assert.equal((await q("select count(*)::int n from inventory_movements where movement_type='dispatch'")).rows[0].n,2);

 }finally{await db.close();}
});
test("UI completa y autorización antes de emitir",()=>{const ui=read("src/components/modules/ExtraordinaryDispatchWorkspace.tsx");assert.match(ui,/Solicitado por/);assert.match(ui,/Solicitar autorización/);assert.match(ui,/Emitir guía directa/);assert.doesNotMatch(ui,/modalBg/);assert.match(read("src/components/modules/DispatchDeliveryModule.tsx"),/canRequestExtraordinary=canOperate\|\|role==="Gerencia"/);});
