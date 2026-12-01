import test from "node:test";import assert from "node:assert/strict";import {readFile} from "node:fs/promises";import {PGlite} from "@electric-sql/pglite";
import {guideBatchTestStatus} from "../src/lib/guide-batch-test-status.ts";
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
test("escrituras OCR QA bloqueadas en producción y en proyecto compartido, incluso con flags",()=>{assert.equal(guideBatchTestStatus({}).enabled,false);const env={VERCEL_ENV:"preview",ALEMSI_GUIDE_TEST_MODE:"1",NEXT_PUBLIC_SUPABASE_URL:"https://vxqxbjkttymgvyskzheu.supabase.co",ALEMSI_GUIDE_TEST_SUPABASE_REF:"vxqxbjkttymgvyskzheu"};assert.equal(guideBatchTestStatus(env).enabled,false);assert.equal(guideBatchTestStatus({...env,NEXT_PUBLIC_SUPABASE_URL:"https://qa.supabase.co",ALEMSI_GUIDE_TEST_SUPABASE_REF:"qa"}).enabled,true);assert.equal(guideBatchTestStatus({...env,VERCEL_ENV:"production"}).enabled,false)});
test("PostgreSQL aislado: guardado de tanda, papelería, folios, reintento y rollback",async()=>{const db=new PGlite();try{
 await db.exec(`
 create schema auth; create role anon;create role authenticated;
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
 create table user_profiles(id uuid primary key,role text,active boolean);
 create table contracts(id uuid primary key,client_id uuid,active boolean);
 create table installations(id uuid primary key,contract_id uuid,active boolean,base_data jsonb default '{}');
 create table materials(id uuid primary key,active boolean);
 create table client_materials(client_id uuid,material_id uuid,authorized boolean);
 create table contract_materials(id uuid primary key default gen_random_uuid(),contract_id uuid,installation_id uuid,material_id uuid,authorized boolean,authorized_qty numeric,source_quantity numeric,source_reference text,period_label text,unique(contract_id,installation_id,material_id));
 create table activity_log(actor_id uuid,module text,action text,entity_table text,entity_id uuid,new_data jsonb,observation text);
 create table inventory_movements(id uuid);
 -- Test double of the existing profile RPC: checks that the batch uses the existing persistence boundary.
 create function public.save_client_profile_material_config(uuid,uuid,uuid,boolean,numeric,text,integer,numeric,numeric,text,text) returns jsonb language plpgsql as $$ begin
 if $3='00000000-0000-0000-0000-000000000099'::uuid then raise exception 'fixture error';end if;
 insert into contract_materials(contract_id,installation_id,material_id,authorized,authorized_qty) values($1,$2,$3,$4,$5);
 return jsonb_build_object('ok',true);end; $$;
 `);
 await db.exec(await readFile(new URL("../supabase/setup/guide-batch-profile-pilot.sql",import.meta.url),"utf8"));
 const q=(s,p=[])=>db.query(s,p);
 await q("insert into user_profiles values($1,'Gerencia',true),($2,'Supervisora',true)",[id(1),id(8)]);await q("select set_config('test.uid',$1,false)",[id(1)]);
 await q("insert into contracts values($1,$2,true)",[id(2),id(7)]);await q("insert into installations(id,contract_id,active) values($1,$3,true),($2,$3,true)",[id(3),id(4),id(2)]);
 await q("insert into materials values($1,true),($2,true),($3,true)",[id(5),id(6),id(99)]);
 const row=(site,mat,folio,qty=2,profile=null)=>({siteId:id(site),materialId:id(mat),monthlyCommercial:qty,sourceCommercial:qty*4,period:"enero – abril",folios:[folio],profile});
 const r1=row(3,5,"G-1",1.5,{kind:"higienico",rollsPerPack:6,deliveryUnit:"rollo"}),r2=row(4,6,"G-2",3);
 const save=async(b,rows)=>(await q("select public.save_guide_batch_profile_pilot($1,$2,$3::jsonb) result",[id(2),id(b),JSON.stringify(rows)])).rows[0].result;
 assert.equal((await save(10,[r1,r2])).saved,2);assert.equal((await save(10,[r1,r2])).idempotent,true);assert.equal((await q("select count(*)::int n from contract_materials")).rows[0].n,2);
 const persisted=(await q("select base_data from installations where id=$1",[id(3)])).rows[0].base_data;assert.equal(persisted.qa_guide_paper_profiles[id(5)].rollsPerPack,6);
 await assert.rejects(save(11,[r1]),/Folio ya guardado/);
 await assert.rejects(save(12,[row(3,6,"G-3"),row(4,99,"G-4")]),/fixture error/);assert.equal((await q("select count(*)::int n from contract_materials")).rows[0].n,2);
 await q("select set_config('test.uid',$1,false)",[id(8)]);await assert.rejects(save(13,[row(3,6,"G-5")]),/No autorizado/);
 assert.equal((await q("select count(*)::int n from inventory_movements")).rows[0].n,0);
 }finally{await db.close()}});
