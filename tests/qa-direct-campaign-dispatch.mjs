import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");

test("guía directa: mismo motor, saldo completo, salida única y entrega pendiente",async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
create role anon;create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
create table public.user_profiles(id uuid primary key,role text,active boolean);
create table public.campaigns(id uuid primary key,status text);
create table public.surveys(id uuid primary key,campaign_id uuid,installation_id uuid,status text);
create table public.survey_lines(survey_id uuid,material_id uuid,shortage_qty numeric);
create table public.dispatches(id uuid default gen_random_uuid() primary key,campaign_id uuid,installation_id uuid,status text,observations text,dispatched_at timestamptz,updated_at timestamptz,delivered_at timestamptz,recipient_signature text);
create table public.dispatch_lines(id uuid default gen_random_uuid() primary key,dispatch_id uuid,material_id uuid,required_qty numeric,delivered_qty numeric default 0,pending_qty numeric default 0);
create table public.inventory_movements(material_id uuid,dispatch_line_id uuid,movement_type text,quantity numeric,signed_quantity numeric,created_by uuid,observation text);
create table public.activity_log(actor_id uuid,module text,action text,entity_table text,entity_id uuid,new_data jsonb);
create function public.create_dispatch_v1(site uuid,lines jsonb,obs text) returns uuid language plpgsql as $$
declare d uuid;
begin
 insert into public.dispatches(installation_id,status,observations) values(site,'Borrador',obs) returning id into d;
 insert into public.dispatch_lines(dispatch_id,material_id,required_qty) select d,(e->>'material_id')::uuid,(e->>'quantity')::numeric from jsonb_array_elements(lines) e;
 return d;
end $$;
`);
  const existing=read("supabase/migrations/20261130043000_delivery_integrity_v2.sql");
  await db.exec(existing.slice(0,existing.indexOf("create or replace function public.assign_delivery_route_v2")));
  await db.exec(read("supabase/migrations/20261222140000_issue_direct_campaign_dispatch.sql"));
  const q=(s,p=[])=>db.query(s,p);
  await q("insert into user_profiles values($1,'Bodega',true),($2,'Finance',true)",[id(1),id(2)]);
  await q("insert into campaigns values($1,'Abierta')",[id(3)]);
  await q("insert into surveys values($1,$3,$4,'Confirmada'),($2,$3,$5,'Confirmada')",[id(4),id(5),id(3),id(6),id(7)]);
  await q("insert into survey_lines values($1,$3,2),($1,$4,1),($2,$3,3)",[id(4),id(5),id(8),id(9)]);
  await q("insert into inventory_movements(material_id,signed_quantity) values($1,5),($2,1)",[id(8),id(9)]);
  await q("insert into dispatches(id,status) values($1,'En preparación')",[id(30)]);
  await q("insert into dispatch_lines(dispatch_id,material_id,required_qty) values($1,$2,2)",[id(30),id(8)]);
  const actor=n=>q("select set_config('qa.uid',$1,false)",[id(n)]);
  const obs=`CAMPAÑA:${id(3)} · Preparación · PREPARACIÓN FÍSICA CONFIRMADA · GUÍA DIRECTA DE CAMPAÑA`;
  const issue=(request,survey,lines,comment=obs)=>q("select public.issue_direct_campaign_dispatch_v1($1,$2,$3::jsonb,$4) as id",[id(request),id(survey),JSON.stringify(lines.map(([m,n])=>({material_id:id(m),quantity:n}))),comment]);
  await db.exec("set role authenticated");
  await actor(2);await assert.rejects(issue(20,4,[[8,2],[9,1]]),/No autorizado/);
  await actor(1);await assert.rejects(issue(20,4,[]),/Materiales inválidos/);
  await assert.rejects(issue(20,4,[[8,2]]),/Preparación incompleta/);
  await assert.rejects(issue(20,4,[[8,2],[9,1]],"sin confirmación"),/confirmar físicamente/);
  const created=(await issue(20,4,[[8,2],[9,1]])).rows[0].id;
  assert.equal((await issue(20,4,[[9,1],[8,2]])).rows[0].id,created);
  await assert.rejects(issue(20,4,[[8,1],[9,1]]),/pertenece a otra preparación/);
  await assert.rejects(issue(21,4,[[8,2],[9,1]]),/Preparación incompleta/);
  await assert.rejects(issue(22,5,[[8,3]]),/Stock libre insuficiente/);
  await db.exec("reset role");
  const row=(await q("select status,dispatched_at is not null as salida,delivered_at,recipient_signature from dispatches where id=$1",[created])).rows[0];
  assert.deepEqual(row,{status:"En tránsito",salida:true,delivered_at:null,recipient_signature:null});
  assert.equal((await q("select count(*)::int as n from inventory_movements where movement_type='dispatch'")).rows[0].n,2);
  assert.equal((await q("select sum(signed_quantity)::int as n from inventory_movements where material_id=$1",[id(8)])).rows[0].n,3);
  assert.equal((await q("select status from dispatches where id=$1",[id(30)])).rows[0].status,"En preparación");
  assert.equal((await q("select count(*)::int as n from dispatches")).rows[0].n,2);
 }finally{await db.close();}
});
