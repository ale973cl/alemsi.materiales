import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('campaña se completa con entrega confirmada, no antes; OC pendiente, sin firma explícita y reposición incompleta frenan cierre',async()=>{const db=new PGlite();try{
await db.exec(`create role authenticated;create role anon;create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
create table public.user_profiles(id uuid primary key,role text,active boolean);
create table public.campaigns(id uuid primary key,status text,closed_at timestamptz);
create table public.campaign_installations(campaign_id uuid,installation_id uuid,status text);
create table public.surveys(id uuid primary key,campaign_id uuid,installation_id uuid,status text,confirmed_at timestamptz);
create table public.survey_lines(survey_id uuid,material_id uuid,shortage_qty numeric);
create table public.dispatches(id uuid primary key,campaign_id uuid,installation_id uuid,status text,observations text,delivered_at timestamptz,recipient_signature text,delivered_by uuid);
create table public.dispatch_lines(dispatch_id uuid,material_id uuid,required_qty numeric,delivered_qty numeric,pending_qty numeric,replacement_cancelled_qty numeric);
create table public.supply_runs(id uuid primary key,campaign_id uuid);
create table public.purchase_orders(id uuid primary key,supply_run_id uuid,status text,order_type text);
create table public.activity_log(actor_id uuid,module text,action text,entity_table text,entity_id uuid,old_data jsonb,new_data jsonb,observation text);`);
await db.exec(readFileSync(new URL('../supabase/migrations/20261222190000_auto_complete_delivered_campaign.sql',import.meta.url),'utf8'));
const q=(s,p=[])=>db.query(s,p);await q("insert into user_profiles values($1,'Gerencia',true)",[id(1)]);await q("select set_config('qa.uid',$1,false)",[id(1)]);
for(const offset of [0,100]){await q("insert into campaigns values($1,'Abierta',null)",[id(offset+2)]);for(const k of [3,4]){await q("insert into campaign_installations values($1,$2,'Completada')",[id(offset+2),id(offset+k)]);await q("insert into surveys values($1,$2,$3,'Confirmada',now())",[id(offset+k+10),id(offset+2),id(offset+k)]);await q('insert into survey_lines values($1,$2,2)',[id(offset+k+10),id(9)]);await q("insert into dispatches values($1,$2,$3,'En tránsito',null,null,null,null)",[id(offset+k+20),id(offset+2),id(offset+k)]);await q('insert into dispatch_lines values($1,$2,2,0,2,0)',[id(offset+k+20),id(9)]);}}
await q('insert into supply_runs values($1,$2)',[id(40),id(2)]);await q("insert into purchase_orders values($1,$2,'Emitida','Orden de compra')",[id(41),id(40)]);
const status=async(n)=>(await q('select status from campaigns where id=$1',[id(n)])).rows[0].status;
const receive=async(n,mark=true,partial=false)=>{await q('update dispatch_lines set delivered_qty=$2,pending_qty=$3 where dispatch_id=$1',[id(n),partial?1:2,partial?1:0]);await q('update dispatches set status=$2,delivered_at=now(),observations=$3,delivered_by=$4 where id=$1',[id(n),partial?'Entrega parcial':'Entregado conforme',mark?'RECEPCION SIN FIRMA DIGITAL':null,id(1)]);};
await receive(23);assert.equal(await status(2),'Abierta');await receive(24);assert.equal(await status(2),'Abierta');await q("update purchase_orders set status='Recepcionada' where id=$1",[id(41)]);assert.equal(await status(2),'Cerrada');assert.equal((await q('select count(*)::int n from activity_log where entity_id=$1',[id(2)])).rows[0].n,1);
await receive(123,false);await receive(124,true,true);assert.equal(await status(102),'Abierta');await receive(124);assert.equal(await status(102),'Abierta');await receive(123);assert.equal(await status(102),'Cerrada');await receive(123);assert.equal((await q('select count(*)::int n from activity_log where entity_id=$1',[id(102)])).rows[0].n,1);
}finally{await db.close()}});
