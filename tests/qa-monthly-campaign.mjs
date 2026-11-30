import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {nextSupplyDate,isDirectPlan} from "../src/lib/campaign-plan.ts";
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
test("recurrencia por fecha real y fin de mes",()=>{assert.equal(nextSupplyDate("2026-02-20",4),"2026-06-20");assert.equal(nextSupplyDate("2026-01-31",1),"2026-02-28");assert.equal(isDirectPlan('{"quantityBasis":"monthly","mode":"direct"}'),true)});
test("motor PostgreSQL único: plan congelado, directo, conteo, exclusión y duplicidad",async()=>{
 const db=new PGlite();try{
 await db.exec(`
 create schema auth;create role anon;create role authenticated;create role service_role;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function auth.role() returns text language sql as $$select current_setting('test.role',true)$$;
 create table public.user_profiles(id uuid primary key,role text,active boolean);
 create function public.is_app_manager() returns boolean language sql as $$select exists(select 1 from public.user_profiles where id=auth.uid() and active and role in ('Admin Total','Admin','Gerencia'))$$;
 create table public.contracts(id uuid primary key,active boolean);
 create table public.installations(id uuid primary key,contract_id uuid references contracts(id),active boolean);
 create table public.materials(id uuid primary key,current_net_price numeric not null,active boolean);
 create table public.contract_materials(id uuid primary key default gen_random_uuid(),contract_id uuid,installation_id uuid,material_id uuid,authorized_qty numeric,authorized boolean,coverage_status text,updated_at timestamptz default now());
 create table public.campaigns(id uuid primary key default gen_random_uuid(),contract_id uuid,label text,status text,created_by uuid);
 create table public.campaign_installations(campaign_id uuid references campaigns(id),installation_id uuid,status text,completed_at timestamptz,supervisor_id uuid,survey_token_hash text,survey_token_used_at timestamptz,survey_token_expires_at timestamptz,primary key(campaign_id,installation_id));
 create table public.surveys(id uuid primary key default gen_random_uuid(),campaign_id uuid,installation_id uuid,supervisor_id uuid,status text,logistics_note text,confirmed_at timestamptz,shortage_net numeric default 0,unique(campaign_id,installation_id));
 create table public.survey_lines(id uuid primary key default gen_random_uuid(),survey_id uuid references surveys(id),material_id uuid,authorized_qty numeric,physical_remainder numeric,shortage_qty numeric,unit_net_price numeric not null,line_net numeric,observation text);
 create table public.supply_allocations(survey_line_id uuid);
 create table public.local_purchase_requests(survey_id uuid);
 create table public.dispatches(installation_id uuid,campaign_id uuid,observations text,status text);
 create table public.user_installation_access(user_id uuid,installation_id uuid,active boolean,can_survey boolean);
 create table public.activity_log(actor_id uuid,actor_name text,module text,action text,entity_table text,entity_id uuid,old_data jsonb,new_data jsonb,observation text);
 `);
 await db.exec(await readFile(new URL("../supabase/migrations/20261129023000_integrated_monthly_campaign.sql",import.meta.url),"utf8"));
 await db.exec(await readFile(new URL("../supabase/migrations/20261130120000_sync_monthly_campaign_plan.sql",import.meta.url),"utf8"));
 const q=(sql,p=[])=>db.query(sql,p);
 await q("insert into user_profiles values ($1,'Admin',true),($2,'Supervisora',true)",[id(1),id(9)]);
 await q("select set_config('test.uid',$1,false)",[id(1)]);
 await q("insert into contracts values ($1,true)",[id(2)]);
 await q("insert into installations values ($1,$3,true),($2,$3,true),($4,$3,true)",[id(3),id(4),id(2),id(8)]);
 await q("insert into materials values ($1,100,true),($2,20,true)",[id(5),id(6)]);
 await q("insert into contract_materials(contract_id,installation_id,material_id,authorized_qty,authorized,coverage_status) values ($1,null,$2,5,true,'included'),($1,null,$3,2,true,'included'),($1,$4,$3,0,false,'not_included'),($1,$5,$2,3,true,'included')",[id(2),id(5),id(6),id(3),id(4)]);
 const make=async(mode,sites)=> (await q("select create_monthly_campaign_v1($1::jsonb,$2::uuid[]) id",[JSON.stringify({name:"Demo",months:4,mode}),sites])).rows[0].id;
 const direct=await make("direct",[id(3)]);
 const dr=(await q("select s.status,l.authorized_qty,l.shortage_qty,l.unit_net_price from surveys s join survey_lines l on l.survey_id=s.id where s.campaign_id=$1",[direct])).rows;
 assert.equal(dr.length,1);assert.equal(dr[0].status,"Confirmada");assert.equal(Number(dr[0].authorized_qty),20);assert.equal(Number(dr[0].shortage_qty),20);
 await assert.rejects(make("survey",[id(3)]),/otra campaña abierta/);
 const counted=await make("survey",[id(4)]);
 assert.equal((await q("select status from surveys where campaign_id=$1",[counted])).rows[0].status,"Borrador");
 await q("update materials set current_net_price=900 where id=$1",[id(5)]);
 const lines=[{material_id:id(5),physical_remainder:2},{material_id:id(6),physical_remainder:9}];
 await assert.rejects(q("select confirm_monthly_requirement_v1($1,$2,$3::jsonb)",[counted,id(4),JSON.stringify([lines[0],lines[0]])]),/no coincide/);
 await q("select confirm_monthly_requirement_v1($1,$2,$3::jsonb)",[counted,id(4),JSON.stringify(lines)]);
 const cr=(await q("select l.material_id,l.authorized_qty,l.shortage_qty,l.unit_net_price from survey_lines l join surveys s on s.id=l.survey_id where s.campaign_id=$1 order by l.material_id",[counted])).rows;
 assert.equal(Number(cr[0].authorized_qty),12);assert.equal(Number(cr[0].shortage_qty),10);assert.equal(Number(cr[0].unit_net_price),100);assert.equal(Number(cr[1].shortage_qty),0);
 await assert.rejects(q("select confirm_monthly_requirement_v1($1,$2,$3::jsonb)",[direct,id(3),JSON.stringify([])]),/no habilitada/);

 // A third material authorized after creation must reach the open direct campaign.
 await q("insert into materials values ($1,30,true)",[id(7)]);
 await q("insert into contract_materials(contract_id,installation_id,material_id,authorized_qty,authorized,coverage_status) values ($1,$2,$3,2,true,'included')",[id(2),id(3),id(7)]);
 const sync=async(c)=>(await q("select sync_monthly_campaign_plan_v1(null,$1) r",[c])).rows[0].r;
 assert.equal((await sync(direct)).updated,1);
 const newLine=(await q("select l.authorized_qty,l.shortage_qty,l.unit_net_price from survey_lines l join surveys s on s.id=l.survey_id where s.campaign_id=$1 and l.material_id=$2",[direct,id(7)])).rows[0];
 assert.equal(Number(newLine.authorized_qty),8);assert.equal(Number(newLine.shortage_qty),8);assert.equal(Number(newLine.unit_net_price),30);
 assert.equal((await sync(direct)).unchanged,1);
 assert.equal(Number((await q("select l.unit_net_price from survey_lines l join surveys s on s.id=l.survey_id where s.campaign_id=$1 and l.material_id=$2",[direct,id(5)])).rows[0].unit_net_price),100);
 await q("insert into contract_materials(contract_id,installation_id,material_id,authorized_qty,authorized,coverage_status) values ($1,$2,$3,2,true,'included')",[id(2),id(4),id(7)]);
 assert.equal((await sync(counted)).blocked,1);
 await q("insert into supply_allocations select l.id from survey_lines l join surveys s on s.id=l.survey_id where s.campaign_id=$1 limit 1",[direct]);
 await q("update contract_materials set authorized_qty=3 where material_id=$1 and installation_id=$2",[id(7),id(3)]);
 assert.equal((await sync(direct)).blocked,1);
 await q("update campaigns set status='Cerrada' where id=$1",[direct]);
 assert.equal((await sync(direct)).updated,0);

 await make("direct",[id(3)]);
 await assert.rejects(q("update campaigns set status='Abierta' where id=$1",[direct]),/No se puede reabrir/);
 await q("update contract_materials set authorized=false where installation_id is null");
 const n=Number((await q("select count(*) n from campaigns")).rows[0].n);
 await assert.rejects(make("direct",[id(8)]),/sin materiales/);
 assert.equal(Number((await q("select count(*) n from campaigns")).rows[0].n),n);
 }finally{await db.close()}
});

import {buildClientFinanceReport} from "../src/lib/finance-client-report.ts";
test("expediente financiero separa instalaciones, conserva precio de plan y referencia de guía y próxima fecha",()=>{const label=JSON.stringify({name:"Demo",quantityBasis:"monthly",months:4,mode:"direct",planningLeadDays:30}),c={id:"c",label,status:"Cerrada",created_at:"2026-02-01"},rows=buildClientFinanceReport([{id:"k",name:"Contrato",net_budget:1000}],[{id:"a",name:"Angol",contract_id:"k"},{id:"b",name:"Temuco",contract_id:"k"}],[{installation_id:"a",status:"Completada",campaigns:c},{installation_id:"b",status:"Completada",campaigns:c}],[{campaign_id:"c",installation_id:"a",status:"Confirmada",survey_lines:[{material_id:"m",authorized_qty:20,shortage_qty:20,unit_net_price:10}]}],[{id:"g",campaign_id:"c",installation_id:"a",guide_number:"GI-001",status:"Entrega parcial",delivered_at:"2026-02-20",dispatch_lines:[{material_id:"m",required_qty:20,delivered_qty:10,materials:{current_net_price:12}}]},{id:"other",campaign_id:"other",installation_id:"b",status:"Entregado conforme",delivered_at:"2026-02-20",dispatch_lines:[{delivered_qty:999,materials:{current_net_price:12}}]}],"2026-06-01");assert.equal(rows.length,1);assert.equal(rows[0].budget,4000);assert.equal(rows[0].projected,null);assert.equal(rows[0].sites[0].projected,200);assert.equal(rows[0].delivered,120);assert.equal(rows[0].sites[0].docs[0].number,"GI-001");assert.equal(rows[0].sites[0].next,"2026-06-20");assert.equal(rows[0].sites[0].days,19);assert.equal(rows[0].sites[1].docs.length,0);});
