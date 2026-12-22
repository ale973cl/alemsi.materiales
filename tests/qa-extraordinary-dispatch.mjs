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
create table public.clients(id uuid primary key,legal_name text,active boolean);create table public.contracts(id uuid primary key,client_id uuid,active boolean,name text);create table public.installations(id uuid primary key,contract_id uuid,active boolean,name text,address text);create table public.materials(id uuid primary key,active boolean,name text,unit text,current_net_price numeric);
create table public.campaigns(id uuid primary key,status text);
create table public.surveys(id uuid primary key,campaign_id uuid,installation_id uuid,status text);
create table public.survey_lines(survey_id uuid,material_id uuid,shortage_qty numeric);
create table public.dispatches(id uuid default gen_random_uuid() primary key,campaign_id uuid,installation_id uuid,status text,observations text,dispatched_at timestamptz,updated_at timestamptz,delivered_at timestamptz,recipient_signature text,recipient_name text,recipient_rut text,recipient_role text,delivered_by uuid);
create table public.delivery_routes(id uuid primary key,status text);
create table public.delivery_route_dispatches(dispatch_id uuid,route_id uuid);
create table public.dispatch_lines(id uuid default gen_random_uuid() primary key,dispatch_id uuid,material_id uuid,required_qty numeric,delivered_qty numeric default 0,pending_qty numeric default 0,replacement_cancelled_qty numeric not null default 0);
create table public.inventory_movements(material_id uuid,dispatch_line_id uuid,movement_type text,quantity numeric,signed_quantity numeric,created_by uuid,observation text);
create table public.activity_log(actor_id uuid,module text,action text,entity_table text,entity_id uuid,new_data jsonb,observation text);
create function public.create_dispatch_v1(site uuid,lines jsonb,obs text) returns uuid language plpgsql as $$
declare d uuid; r text;
begin
 select role into r from public.user_profiles where id=auth.uid() and active;
 if r is null or r not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado';end if;
 insert into public.dispatches(installation_id,status,observations) values(site,'Borrador',obs) returning id into d;
 insert into public.dispatch_lines(dispatch_id,material_id,required_qty) select d,(e->>'material_id')::uuid,(e->>'quantity')::numeric from jsonb_array_elements(lines) e;
 return d;
end $$;

create function public.transition_dispatch_v1(p_id uuid,p_status text,p_reason text) returns text language plpgsql as $$declare r text;begin select role into r from public.user_profiles where id=auth.uid(); if r not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado';end if;return p_status;end$$;
`);
 const existing=read("supabase/migrations/20261130043000_delivery_integrity_v2.sql");await db.exec(existing.slice(0,existing.indexOf("create or replace function public.assign_delivery_route_v2")));
 await db.exec(read("supabase/migrations/20261222140000_issue_direct_campaign_dispatch.sql"));await db.exec(read("supabase/migrations/20261222141000_register_direct_campaign_delivery.sql"));await db.exec(read("supabase/migrations/20261222173000_extraordinary_dispatch_authorization.sql"));
 const q=(s,p=[])=>db.query(s,p);
 await q("insert into user_profiles values($1,'Admin',true,'Operaciones','a@x.cl'),($2,'Gerencia',true,'Gerencia A','g@x.cl'),($3,'Admin Total',true,'Soporte','s@x.cl'),($4,'Finanzas',true,'Finanzas','f@x.cl')",[id(1),id(2),id(3),id(4)]);
 await q("insert into clients values($1,'Cliente',true)",[id(5)]);await q("insert into contracts values($1,$2,true,'Contrato')",[id(6),id(5)]);await q("insert into installations values($1,$2,true,'Sede','Dirección')",[id(7),id(6)]);await q("insert into materials values($1,true,'Material fuera de matriz','un',null),($2,true,'Otro','un',100)",[id(8),id(9)]);
 await q("insert into inventory_movements(material_id,signed_quantity) values($1,3),($2,1)",[id(8),id(9)]);
 const role=n=>q("select set_config('qa.uid',$1,false)",[id(n)]);
 const request=(n,mat=8,quantity=2)=>q("select public.request_extraordinary_dispatch_v1($1,$2,'Encargado de sede','Necesidad extraordinaria',null,$3::jsonb) id",[id(n),id(7),JSON.stringify([{material_id:id(mat),quantity}])]);
 const decide=(n,approve)=>q("select public.decide_extraordinary_dispatch_v1($1,$2,'Revisión Gerencia')",[id(n),approve]);
 const issue=(n,prepared=true)=>q("select public.issue_extraordinary_dispatch_v1($1,$2) id",[id(n),prepared]);
 await db.exec("set role authenticated");
 await role(4);await assert.rejects(request(20),/Sin permiso/);
 await role(1);await request(20);await request(20);await assert.rejects(request(20,8,3),/otro despacho/);await assert.rejects(issue(20),/requiere autorización/i);
 await assert.rejects(decide(20,true),/Gerencia/);
 await role(2);await request(21,9,1);await assert.rejects(decide(21,true),/propia cuenta/);await decide(20,true);await assert.rejects(issue(20,false),/preparación física/);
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
 }finally{await db.close();}
});
test("UI completa y autorización antes de emitir",()=>{const ui=read("src/components/modules/ExtraordinaryDispatchWorkspace.tsx");assert.match(ui,/Solicitado por/);assert.match(ui,/Solicitar autorización/);assert.match(ui,/Emitir guía directa/);assert.doesNotMatch(ui,/modalBg/);assert.match(read("src/components/modules/DispatchDeliveryModule.tsx"),/canRequestExtraordinary=canOperate\|\|role==="Gerencia"/);});
