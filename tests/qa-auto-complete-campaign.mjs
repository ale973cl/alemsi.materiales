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

test("cierre operativo con guías directas emitidas: stock una sola vez y recepción física independiente",async()=>{const db=new PGlite();try{
await db.exec(`create role authenticated;create role anon;create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
create table public.user_profiles(id uuid primary key,role text,active boolean);
create table public.campaigns(id uuid primary key,status text,closed_at timestamptz);
create table public.campaign_installations(campaign_id uuid,installation_id uuid,status text,justification text);
create table public.surveys(id uuid primary key,campaign_id uuid,installation_id uuid,status text,confirmed_at timestamptz);
create table public.survey_lines(survey_id uuid,material_id uuid,shortage_qty numeric);
create table public.dispatches(id uuid primary key,campaign_id uuid,installation_id uuid,status text,observations text,dispatched_at timestamptz,delivered_at timestamptz,recipient_signature text,delivered_by uuid);
create table public.dispatch_lines(id uuid primary key,dispatch_id uuid,material_id uuid,required_qty numeric,delivered_qty numeric,pending_qty numeric,replacement_cancelled_qty numeric);
create table public.direct_dispatch_requests(dispatch_id uuid,survey_id uuid);
create table public.inventory_movements(dispatch_line_id uuid,movement_type text,signed_quantity numeric);
create table public.delivery_routes(id uuid,status text);
create table public.delivery_route_dispatches(dispatch_id uuid,route_id uuid);
create table public.supply_runs(id uuid primary key,campaign_id uuid);
create table public.purchase_orders(id uuid primary key,supply_run_id uuid,status text,order_type text);
create table public.activity_log(actor_id uuid,actor_name text,module text,action text,entity_table text,entity_id uuid,old_data jsonb,new_data jsonb,observation text);`);
await db.exec(readFileSync(new URL('../supabase/migrations/20261222190000_auto_complete_delivered_campaign.sql',import.meta.url),'utf8'));
await db.exec(readFileSync(new URL('../supabase/migrations/20261224151000_close_direct_campaign_on_issue.sql',import.meta.url),'utf8'));
await db.exec(readFileSync(new URL('../supabase/migrations/20261224152000_integrate_operational_close_guard.sql',import.meta.url),'utf8'));
await db.exec(readFileSync(new URL('../supabase/migrations/20261224153000_choose_campaign_delivery_record_mode.sql',import.meta.url),'utf8'));
await db.exec("create trigger qa_legacy_close_guard before update of status on public.campaigns for each row execute function public.validate_campaign_close()");
const q=(s,p=[])=>db.query(s,p);await q("insert into user_profiles values($1,'Bodega',true)",[id(1)]);await q("select set_config('qa.uid',$1,false)",[id(1)]);await q("insert into campaigns(id,status) values($1,'Abierta')",[id(2)]);
for(const site of [3,4]){await q("insert into campaign_installations(campaign_id,installation_id,status) values($1,$2,'Completada')",[id(2),id(site)]);await q("insert into surveys values($1,$2,$3,'Confirmada',now())",[id(site+10),id(2),id(site)]);await q("insert into survey_lines values($1,$2,3)",[id(site+10),id(9)]);}
const status=async()=>(await q("select status,operational_closed_at is not null as operational from campaigns")).rows[0];
const issue=async(site,stock=true)=>{await q("insert into dispatches(id,campaign_id,installation_id,status,observations,dispatched_at) values($1,$2,$3,'En tránsito',$4,now())",[id(site+20),id(2),id(site),'CAMPAÑA:'+id(2)+' · PREPARACIÓN FÍSICA CONFIRMADA · GUÍA DIRECTA DE CAMPAÑA']);await q("insert into dispatch_lines values($1,$2,$3,3,0,3,0)",[id(site+30),id(site+20),id(9)]);if(stock)await q("insert into inventory_movements values($1,'dispatch',-3)",[id(site+30)]);await q("insert into direct_dispatch_requests values($1,$2)",[id(site+20),id(site+10)]);};
await q("insert into supply_runs values($1,$2)",[id(40),id(2)]);await q("insert into purchase_orders values($1,$2,'Emitida','Abastecimiento')",[id(41),id(40)]);
await issue(3);await assert.rejects(q("update campaigns set status=\'Cerrada\',operational_closed_at=now() where id=$1",[id(2)]),/No se puede cerrar/);assert.deepEqual(await status(),{status:'Abierta',operational:false});
assert.equal((await q("select public.can_access_dispatch_paper_v1($1) as ok",[id(23)+'/signed.pdf'])).rows[0].ok,false);
await issue(4,false);assert.deepEqual(await status(),{status:'Abierta',operational:false});
await q("insert into inventory_movements values($1,'dispatch',-3)",[id(34)]);assert.equal((await q("select public.reconcile_direct_issued_campaign_v1($1) as ok",[id(2)])).rows[0].ok,false);
await q("update purchase_orders set status='Cerrada' where id=$1",[id(41)]);
assert.deepEqual(await status(),{status:'Cerrada',operational:true});
assert.equal((await q("select count(*)::int as n from dispatches where status='En tránsito' and delivered_at is null")).rows[0].n,2);
assert.equal((await q("select sum(signed_quantity)::int n from inventory_movements")).rows[0].n,-6);
assert.equal((await q("select public.can_access_dispatch_paper_v1($1) as ok",[id(23)+'/signed.pdf'])).rows[0].ok,true);
assert.equal((await q("select public.reconcile_direct_issued_campaign_v1($1) as ok",[id(2)])).rows[0].ok,false);
assert.equal((await q("select count(*)::int n from activity_log where entity_id=$1",[id(2)])).rows[0].n,1);

await q("insert into campaigns(id,status) values($1,'Abierta')",[id(102)]);
for(const site of [103,104]){
 await q("insert into campaign_installations(campaign_id,installation_id,status) values($1,$2,'Completada')",[id(102),id(site)]);
 await q("insert into surveys values($1,$2,$3,'Confirmada',now())",[id(site+10),id(102),id(site)]);
 await q("insert into survey_lines values($1,$2,3)",[id(site+10),id(9)]);
}
for(const site of [103,104]){
 await q("insert into dispatches(id,campaign_id,installation_id,status,observations,dispatched_at) values($1,$2,$3,'En tránsito',$4,now())",[id(site+20),id(102),id(site),'CAMPAÑA:'+id(102)+' · PREPARACIÓN FÍSICA CONFIRMADA · GUÍA DIRECTA DE CAMPAÑA · '+(site===103?'MODO RECEPCIÓN MANUAL':'MODO RECEPCIÓN DIGITAL')]);
 await q("insert into dispatch_lines values($1,$2,$3,3,0,3,0)",[id(site+30),id(site+20),id(9)]);
 await q("insert into inventory_movements values($1,'dispatch',-3)",[id(site+30)]);
 await q("insert into direct_dispatch_requests values($1,$2)",[id(site+20),id(site+10)]);
}
assert.equal((await q("select status from campaigns where id=$1",[id(102)])).rows[0].status,'Abierta');
await q("update dispatch_lines set delivered_qty=3,pending_qty=0 where id=$1",[id(134)]);
await q("update dispatches set status='Entregado conforme',recipient_signature='firma',delivered_at=now(),delivered_by=$2 where id=$1",[id(124),id(1)]);
assert.equal((await q("select status from campaigns where id=$1",[id(102)])).rows[0].status,'Cerrada');
assert.equal((await q("select delivered_at from dispatches where id=$1",[id(123)])).rows[0].delivered_at,null);
}finally{await db.close()}});
