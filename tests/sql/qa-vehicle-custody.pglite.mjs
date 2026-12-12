// Prueba aislada de custodia del vehículo sobre PGlite (Postgres en memoria).
// No usa ninguna base compartida. Carga las migraciones reales:
//   20261130043000_delivery_integrity_v2, 20261209165500_dispatch_vehicle_carryover
//   y 20261211180000_entregas_custodia_vehiculo.
// Ejecutar: PGLITE_MODULE=<ruta a @electric-sql/pglite/dist/index.js> node --test tests/sql/qa-vehicle-custody.pglite.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";

const modulePath=process.env.PGLITE_MODULE;
const migration=name=>readFileSync(new URL(`../../supabase/migrations/${name}`,import.meta.url),"utf8");

const STUB=`
create role anon; create role authenticated; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create table public.user_profiles(id uuid primary key,role text,active boolean default true,full_name text,email text);
create table public.campaigns(id uuid primary key,status text);
create table public.contracts(id uuid primary key,active boolean default true);
create table public.installations(id uuid primary key,contract_id uuid,active boolean default true,name text);
create table public.materials(id uuid primary key,name text,active boolean default true,current_net_price numeric);
create table public.contract_materials(contract_id uuid,installation_id uuid,material_id uuid,authorized_qty numeric,authorized boolean default true);
create table public.surveys(id uuid primary key,campaign_id uuid,installation_id uuid);
create table public.survey_lines(survey_id uuid,material_id uuid,shortage_qty numeric);
create table public.contract_budget_allocations(contract_id uuid,installation_id uuid,allocated_net numeric);
create table public.dispatches(id uuid primary key,installation_id uuid,campaign_id uuid,contract_id uuid,internal_number text,guide_number text,status text,observations text,
 recipient_name text,recipient_rut text,recipient_role text,recipient_signature text,delivered_by uuid,delivered_at timestamptz,parent_dispatch_id uuid,updated_at timestamptz default now(),created_at timestamptz default now());
create table public.dispatch_lines(id uuid primary key,dispatch_id uuid references public.dispatches(id),material_id uuid,required_qty numeric,delivered_qty numeric default 0,pending_qty numeric default 0);
create table public.inventory_movements(id uuid primary key default gen_random_uuid(),material_id uuid,dispatch_line_id uuid,movement_type text,quantity numeric,signed_quantity numeric,created_by uuid,observation text,created_at timestamptz default now());
create table public.delivery_routes(id uuid primary key,status text,delivery_assignee_id uuid,completed_at timestamptz,updated_at timestamptz default now());
create table public.delivery_route_dispatches(route_id uuid,dispatch_id uuid,delivery_order int);
create table public.activity_log(id bigserial primary key,actor_id uuid,module text,action text,entity_table text,entity_id uuid,new_data jsonb,observation text);
-- start_delivery_route_v1 no está versionada en el repositorio: este doble registra
-- la salida física única de bodega por línea, como hace la base real.
create function public.start_delivery_route_v1(p_route_id uuid) returns text language plpgsql as $$
begin
 insert into public.inventory_movements(material_id,dispatch_line_id,movement_type,quantity,signed_quantity,observation)
 select l.material_id,l.id,'dispatch',l.required_qty,-l.required_qty,'Salida física por ruta '||p_route_id
 from public.delivery_route_dispatches x join public.dispatch_lines l on l.dispatch_id=x.dispatch_id where x.route_id=p_route_id;
 update public.dispatches set status='En tránsito' where id in (select dispatch_id from public.delivery_route_dispatches where route_id=p_route_id);
 update public.delivery_routes set status='En tránsito' where id=p_route_id;
 return 'En tránsito';
end $$;`;

const ID={driver:"00000000-0000-0000-0000-0000000000d1",bodega:"00000000-0000-0000-0000-0000000000b1",camp:"00000000-0000-0000-0000-0000000000c1",contract:"00000000-0000-0000-0000-0000000000a1",
 villarrica:"00000000-0000-0000-0000-000000000101",pucon:"00000000-0000-0000-0000-000000000102",lija:"00000000-0000-0000-0000-000000000201",mant:"00000000-0000-0000-0000-000000000202",route:"00000000-0000-0000-0000-000000000301",
 gA:"00000000-0000-0000-0000-000000000401",gB:"00000000-0000-0000-0000-000000000402",aLija:"00000000-0000-0000-0000-000000000501",aMant:"00000000-0000-0000-0000-000000000502",bLija:"00000000-0000-0000-0000-000000000503",bMant:"00000000-0000-0000-0000-000000000504"};

async function fresh(outbox=false){
 const {PGlite}=await import(pathToFileURL(modulePath).href);
 const db=new PGlite();
 await db.exec(STUB);
 await db.exec(migration("20261130043000_delivery_integrity_v2.sql"));
 await db.exec(migration("20261209165500_dispatch_vehicle_carryover.sql"));
 if(outbox)await withOutbox(db); // orden real: 20261210213000 antes de 20261211180000
 await db.exec(migration("20261211180000_entregas_custodia_vehiculo.sql"));
 await db.exec(`
 insert into public.user_profiles values('${ID.driver}','Supervisora',true,'Conductor','c@x'),('${ID.bodega}','Bodega',true,'Bodega','b@x');
 insert into public.campaigns values('${ID.camp}','Abierta'); insert into public.contracts values('${ID.contract}',true);
 insert into public.installations values('${ID.villarrica}','${ID.contract}',true,'Villarrica'),('${ID.pucon}','${ID.contract}',true,'Pucón');
 insert into public.materials values('${ID.lija}','Lija',true,500),('${ID.mant}','Mantenedor WK-635',true,3000);
 insert into public.contract_materials values('${ID.contract}','${ID.pucon}','${ID.lija}',5,true),('${ID.contract}','${ID.pucon}','${ID.mant}',8,true),('${ID.contract}','${ID.villarrica}','${ID.lija}',5,true),('${ID.contract}','${ID.villarrica}','${ID.mant}',8,true);
 insert into public.surveys values('00000000-0000-0000-0000-000000000601','${ID.camp}','${ID.pucon}');
 insert into public.survey_lines values('00000000-0000-0000-0000-000000000601','${ID.lija}',5),('00000000-0000-0000-0000-000000000601','${ID.mant}',8);
 insert into public.inventory_movements(material_id,movement_type,quantity,signed_quantity,observation) values('${ID.lija}','receipt',10,10,'stock'),('${ID.mant}','receipt',20,20,'stock');
 insert into public.dispatches(id,installation_id,campaign_id,contract_id,internal_number,status) values('${ID.gA}','${ID.villarrica}','${ID.camp}','${ID.contract}','GI-A','Listo para despacho'),('${ID.gB}','${ID.pucon}','${ID.camp}','${ID.contract}','GI-B','Listo para despacho');
 insert into public.dispatch_lines(id,dispatch_id,material_id,required_qty) values('${ID.aLija}','${ID.gA}','${ID.lija}',2),('${ID.aMant}','${ID.gA}','${ID.mant}',4),('${ID.bLija}','${ID.gB}','${ID.lija}',2),('${ID.bMant}','${ID.gB}','${ID.mant}',4);
 insert into public.delivery_routes values('${ID.route}','Preparada','${ID.driver}',null,now());
 insert into public.delivery_route_dispatches values('${ID.route}','${ID.gA}',1),('${ID.route}','${ID.gB}',2);
 select public.start_delivery_route_v1('${ID.route}');`);
 return db;
}
const as=(db,uid)=>db.exec(`select set_config('test.uid','${uid}',false)`);
const stock=async(db,m)=>Number((await db.query(`select coalesce(sum(signed_quantity),0) s from public.inventory_movements where material_id=$1`,[m])).rows[0].s);
const line=async(db,id)=>(await db.query(`select * from public.dispatch_lines where id=$1`,[id])).rows[0];
const status=async(db,id)=>(await db.query(`select status from public.dispatches where id=$1`,[id])).rows[0].status;
const SIG="data:image/png;base64,AAAA";
const deliverA=(db,decl)=>db.query(`select public.register_dispatch_delivery_v3($1,$2::jsonb,'Receptor','1-9',null,'Entrega parcial: faltó espacio',$3)`,[ID.gA,JSON.stringify([
 {line_id:ID.aLija,delivered_qty:1,...decl.lija},{line_id:ID.aMant,delivered_qty:3,...decl.mant}]),SIG]);
const deliverBWithCarry=db=>db.query(`select public.register_dispatch_delivery_carryover_v1($1,$2::jsonb,'Receptor B','2-7',null,null,$3,'Excedente constatado en vehículo')`,[ID.gB,JSON.stringify([
 {line_id:ID.bLija,delivered_qty:3},{line_id:ID.bMant,delivered_qty:5}]),SIG]);

const run=modulePath?test:test.skip;

run("parcial: bodega −2/−4 una sola vez, cliente 1/3, custodia 1/1 declarada",async()=>{
 const db=await fresh();await as(db,ID.driver);
 await deliverA(db,{lija:{custody_qty:1},mant:{custody_qty:1}});
 assert.equal(await stock(db,ID.lija),10-2-2);assert.equal(await stock(db,ID.mant),20-4-4);
 const l=await line(db,ID.aLija),m=await line(db,ID.aMant);
 assert.deepEqual([Number(l.delivered_qty),Number(l.custody_qty),Number(l.pending_qty)],[1,1,1]);
 assert.deepEqual([Number(m.delivered_qty),Number(m.custody_qty),Number(m.pending_qty)],[3,1,1]);
 assert.equal(await status(db,ID.gA),"Entrega parcial");
 assert.equal(Number((await db.query(`select count(*) c from public.inventory_movements where dispatch_line_id in ($1,$2) and movement_type='dispatch'`,[ID.aLija,ID.aMant])).rows[0].c),2);
});

run("el saldo no entregado debe declararse por línea",async()=>{
 const db=await fresh();await as(db,ID.driver);
 await assert.rejects(deliverA(db,{lija:{},mant:{}}),/quedó en el vehículo o no se encontró/);
 assert.equal(await status(db,ID.gA),"En tránsito");
});

run("faltante: no se ofrece como sobrante, queda en revisión y sin movimiento",async()=>{
 const db=await fresh();await as(db,ID.driver);
 const before=await db.query(`select count(*) c from public.inventory_movements`);
 await deliverA(db,{lija:{missing_qty:1},mant:{missing_qty:1}});
 const after=await db.query(`select count(*) c from public.inventory_movements`);
 assert.equal(after.rows[0].c,before.rows[0].c);
 assert.equal(Number((await line(db,ID.aLija)).missing_qty),1);
 assert.equal((await db.query(`select * from public.list_delivery_carryover_v1($1)`,[ID.gB])).rows.length,0);
 await assert.rejects(deliverBWithCarry(db),/supera el sobrante disponible/);
 await as(db,ID.bodega);
 await assert.rejects(db.query(`select public.return_vehicle_custody_v1($1,'Recibe Bodega')`,[ID.gA]),/No hay custodia por retornar/);
 await assert.rejects(db.query(`select public.regularize_dispatch_pending_v2($1,'Retorno a bodega','x')`,[ID.gA]),/custodia declarada/);
});

run("traslado a otra sede: consume custodia, solo en guía destino, delta de bodega 0, pendiente origen intacto",async()=>{
 const db=await fresh();await as(db,ID.driver);
 await deliverA(db,{lija:{custody_qty:1,not_required_qty:1},mant:{custody_qty:1,not_required_qty:1}});
 assert.equal(await status(db,ID.gA),"Entrega con observaciones");
 const avail=Object.fromEntries((await db.query(`select * from public.list_delivery_carryover_v1($1)`,[ID.gB])).rows.map(r=>[r.line_id,Number(r.available)]));
 assert.deepEqual(avail,{[ID.bLija]:1,[ID.bMant]:1});
 const sL=await stock(db,ID.lija),sM=await stock(db,ID.mant);
 await deliverBWithCarry(db);
 assert.equal(await stock(db,ID.lija),sL);assert.equal(await stock(db,ID.mant),sM);
 const b=await line(db,ID.bLija);assert.deepEqual([Number(b.required_qty),Number(b.delivered_qty)],[3,3]);
 const a=await line(db,ID.aLija);assert.deepEqual([Number(a.custody_qty),Number(a.delivered_qty),Number(a.pending_qty)],[0,1,0]);
 const log=(await db.query(`select new_data,observation,actor_id from public.activity_log where action='Utilizó custodia del vehículo'`)).rows[0];
 assert.equal(log.observation,"Excedente constatado en vehículo");assert.equal(log.actor_id,ID.driver);
 assert.equal(log.new_data.transfers[0].source_dispatch_id,ID.gA);
});

run("uso con saldo aún requerido no reduce el pendiente de la sede origen",async()=>{
 const db=await fresh();await as(db,ID.driver);
 await deliverA(db,{lija:{custody_qty:1},mant:{custody_qty:1}});
 await deliverBWithCarry(db);
 const a=await line(db,ID.aLija);
 assert.deepEqual([Number(a.custody_qty),Number(a.pending_qty)],[0,1]);
 assert.equal(await status(db,ID.gA),"Entrega parcial");
});

run("reintento: la misma entrega no se materializa dos veces ni deja saldo negativo",async()=>{
 const db=await fresh();await as(db,ID.driver);
 await deliverA(db,{lija:{custody_qty:1},mant:{custody_qty:1}});
 await deliverBWithCarry(db);
 const sL=await stock(db,ID.lija);
 await assert.rejects(deliverBWithCarry(db));
 await assert.rejects(deliverA(db,{lija:{custody_qty:1},mant:{custody_qty:1}}));
 assert.equal(await stock(db,ID.lija),sL);
 assert.equal(Number((await line(db,ID.aLija)).custody_qty),0);
 assert.equal(Number((await db.query(`select count(*) c from public.activity_log where action='Utilizó custodia del vehículo'`)).rows[0].c),1);
});

run("cierre de ruta no cambia existencias; solo el retorno físico suma, una vez",async()=>{
 const db=await fresh();await as(db,ID.driver);
 await deliverA(db,{lija:{custody_qty:1},mant:{custody_qty:1}});
 await db.query(`select public.register_dispatch_delivery_v3($1,$2::jsonb,'Receptor B','2-7',null,null,$3)`,[ID.gB,JSON.stringify([{line_id:ID.bLija,delivered_qty:2},{line_id:ID.bMant,delivered_qty:4}]),SIG]);
 const route=(await db.query(`select status from public.delivery_routes where id=$1`,[ID.route])).rows[0].status;
 assert.equal(route,"Completada");
 assert.equal(await stock(db,ID.lija),10-2-2);
 assert.equal(Number((await line(db,ID.aLija)).custody_qty),1);
 await assert.rejects(db.query(`select public.return_vehicle_custody_v1($1,'x')`,[ID.gA]),/No autorizado/);
 await as(db,ID.bodega);
 assert.equal(Number((await db.query(`select public.return_vehicle_custody_v1($1,'Recibe Pedro en bodega') r`,[ID.gA])).rows[0].r),2);
 assert.equal(await stock(db,ID.lija),10-2-2+1);assert.equal(await stock(db,ID.mant),20-4-4+1);
 await assert.rejects(db.query(`select public.return_vehicle_custody_v1($1,'otra vez')`,[ID.gA]),/No hay custodia por retornar/);
 assert.equal(await stock(db,ID.lija),10-2-2+1);
 const a=await line(db,ID.aLija);assert.deepEqual([Number(a.custody_returned_qty),Number(a.pending_qty)],[1,1]);
 assert.equal(await status(db,ID.gA),"Entrega parcial");
 assert.equal(Number((await db.query(`select public.alemsi_legacy_unverified_stock($1) v`,[ID.lija])).rows[0].v),0);
});

run("con custodia pendiente, la regularización existente queda bloqueada",async()=>{
 const db=await fresh();await as(db,ID.driver);
 await deliverA(db,{lija:{custody_qty:1},mant:{custody_qty:1}});
 await as(db,ID.bodega);
 for(const r of ["Retorno a bodega","Merma","Pérdida","Reasignación"])
  await assert.rejects(db.query(`select public.regularize_dispatch_pending_v2($1,$2,'motivo',$3)`,[ID.gA,r,ID.pucon]),/Primero registra el retorno físico/);
});

// Integración con el cierre V1: la entrega con comprobante (outbox) debe registrar
// la custodia declarada y su trabajo de correo en la misma transacción.
async function withOutbox(db){
 await db.exec(`
 create table public.clients(id uuid primary key,legal_name text);
 alter table public.contracts add column name text, add column client_id uuid;
 alter table public.dispatches add column recipient_email text, add column email_status text, add column storage_status text,
  add column email_sent_at timestamptz, add column document_id text, add column document_url text;
 create table public.email_module_rules(module text,event_code text,active boolean,to_roles text[],cc_roles text[]);
 create table public.email_queue(id uuid primary key default gen_random_uuid(),email_type text,module text,event_code text,related_table text,related_id uuid,
  to_addresses text[],cc_addresses text[],subject text,payload jsonb,idempotency_key text,status text,attempts int not null default 0,sent_at timestamptz,last_error text,created_at timestamptz default now());
 create unique index email_queue_idempotency_uq on public.email_queue(idempotency_key) where idempotency_key is not null;
 create table public.email_events(email_queue_id uuid,event_type text,provider_message_id text,detail jsonb);`);
 await db.exec(migration("20261210213000_delivery_signed_outbox.sql"));
}
const deliverAOutbox=(db,decl)=>db.query(`select public.register_dispatch_delivery_outbox_v1($1,$2::jsonb,'Receptor','1-9',null,'Entrega parcial',$3,'receptor@alemsi.cl','preview',null) r`,[ID.gA,JSON.stringify([
 {line_id:ID.aLija,delivered_qty:1,...decl.lija},{line_id:ID.aMant,delivered_qty:3,...decl.mant}]),SIG]);

run("outbox V1: la entrega firmada registra custodia y un solo correo, todo o nada",async()=>{
 const db=await fresh(true);await as(db,ID.driver);
 const r=(await deliverAOutbox(db,{lija:{custody_qty:1},mant:{custody_qty:1}})).rows[0].r;
 assert.equal(r.status,"Entrega parcial");assert.ok(r.emailJobId);
 const l=await line(db,ID.aLija),m=await line(db,ID.aMant);
 assert.deepEqual([Number(l.custody_qty),Number(m.custody_qty)],[1,1]);
 assert.ok(l.custody_declared_at);
 assert.equal(await stock(db,ID.lija),10-2-2);
 const jobs=(await db.query(`select to_addresses,delivery_environment from public.email_queue where related_id=$1`,[ID.gA])).rows;
 assert.equal(jobs.length,1);assert.deepEqual(jobs[0].to_addresses,["receptor@alemsi.cl"]);assert.equal(jobs[0].delivery_environment,"preview");
});

run("outbox V1: sin declarar el saldo no se registra la entrega ni el correo",async()=>{
 const db=await fresh(true);await as(db,ID.driver);
 await assert.rejects(deliverAOutbox(db,{lija:{},mant:{}}),/quedó en el vehículo o no se encontró/);
 assert.equal(await status(db,ID.gA),"En tránsito");
 assert.equal(Number((await db.query(`select count(*) c from public.email_queue`)).rows[0].c),0);
});

run("ruta: si la última guía declara todo el saldo no requerido, la ruta queda Completada",async()=>{
 const db=await fresh();await as(db,ID.driver);
 await db.query(`select public.register_dispatch_delivery_v3($1,$2::jsonb,'Receptor B','2-7',null,null,$3)`,[ID.gB,JSON.stringify([
  {line_id:ID.bLija,delivered_qty:2},{line_id:ID.bMant,delivered_qty:4}]),SIG]);
 await deliverA(db,{lija:{custody_qty:1,not_required_qty:1},mant:{custody_qty:1,not_required_qty:1}});
 assert.equal(await status(db,ID.gA),"Entrega con observaciones");
 const route=(await db.query(`select status,completed_at from public.delivery_routes where id=$1`,[ID.route])).rows[0];
 assert.equal(route.status,"Completada");assert.ok(route.completed_at);
});

run("ruta con outbox V1: la última guía con saldo no requerido deja la ruta Completada",async()=>{
 const db=await fresh(true);await as(db,ID.driver);
 await db.query(`select public.register_dispatch_delivery_outbox_v1($1,$2::jsonb,'Receptor B','2-7',null,null,$3,'b@alemsi.cl','preview',null)`,[ID.gB,JSON.stringify([
  {line_id:ID.bLija,delivered_qty:2},{line_id:ID.bMant,delivered_qty:4}]),SIG]);
 await deliverAOutbox(db,{lija:{custody_qty:1,not_required_qty:1},mant:{custody_qty:1,not_required_qty:1}});
 assert.equal(await status(db,ID.gA),"Entrega con observaciones");
 const route=(await db.query(`select status,completed_at from public.delivery_routes where id=$1`,[ID.route])).rows[0];
 assert.equal(route.status,"Completada");assert.ok(route.completed_at);
});
