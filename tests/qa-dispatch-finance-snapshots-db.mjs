// Isolated PostgreSQL/WASM integration test; requires @electric-sql/pglite in the QA workspace.
import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const db=new PGlite();
const id=n=>'a0000000-0000-4000-a000-'+String(n).padStart(12,'0');
try {
 await db.exec(`
 create role anon;
 create role authenticated;
 create function public.current_app_role() returns text language sql stable as $$ select current_setting('test.user_role',true) $$;
 create table business_centers (id uuid primary key,name text not null);
 create table clients (id uuid primary key,business_center_id uuid references business_centers);
 create table contracts (id uuid primary key,client_id uuid not null references clients);
 create table materials (id uuid primary key,unit text,current_net_price numeric);
 create table dispatches (id uuid primary key,contract_id uuid not null references contracts,status text,delivered_at timestamptz);
 create table dispatch_lines (id uuid primary key,dispatch_id uuid not null references dispatches,material_id uuid not null references materials,delivered_qty numeric);
 insert into business_centers values ('${id(1)}','Original'),('${id(2)}','Nuevo');
 insert into clients values ('${id(3)}','${id(1)}');
 insert into contracts values ('${id(4)}','${id(3)}');
 insert into materials values ('${id(5)}','pack',100),('${id(6)}','pack',0);
 insert into dispatches values ('${id(7)}','${id(4)}','En tránsito',null),('${id(8)}','${id(4)}','Entregado conforme',now()),('${id(9)}','${id(4)}','En tránsito',null);
 insert into dispatch_lines values ('${id(10)}','${id(7)}','${id(5)}',2),('${id(11)}','${id(7)}','${id(6)}',1),('${id(12)}','${id(8)}','${id(5)}',3),('${id(13)}','${id(9)}','${id(5)}',1);
 `);
 await db.exec(await readFile(new URL('../supabase/migrations/20261210001000_dispatch_finance_snapshots.sql',import.meta.url),'utf8'));
 const snapshot=()=>db.query('select dispatch_line_id,client_id,business_center_id,business_center_name,quantity,unit,unit_net,cost_version from dispatch_line_finance_snapshots order by dispatch_line_id');
 assert.equal((await snapshot()).rows.length,0);
 await db.exec(`begin;update dispatches set status='Entregado conforme',delivered_at=now() where id='${id(9)}';rollback;`);
 assert.equal((await snapshot()).rows.length,0);
 await db.exec(`update dispatches set status='Entrega parcial',delivered_at=now() where id='${id(7)}';`);
 const original=(await snapshot()).rows;
 assert.equal(original.length,2);
 assert.equal(Number(original[0].unit_net),100);
 assert.equal(Number(original[0].quantity),2);
 assert.equal(original[0].unit,'pack');
 assert.equal(original[0].client_id,id(3));
 assert.equal(original[0].business_center_id,id(1));
 assert.equal(original[0].business_center_name,'Original');
 assert.equal(original[1].unit_net,null);
 await db.exec(`update materials set unit='unidad',current_net_price=130; update clients set business_center_id='${id(2)}'; update dispatches set status='Entrega parcial regularizada' where id='${id(7)}';`);
 assert.deepEqual((await snapshot()).rows,original);
 await db.exec("set role authenticated; select set_config('test.user_role','Bodega',false)");
 assert.equal((await snapshot()).rows.length,0);
 await db.exec("select set_config('test.user_role','Finanzas',false)");
 assert.deepEqual((await snapshot()).rows,original);
 await assert.rejects(db.exec("update dispatch_line_finance_snapshots set unit_net=150"),/permission denied/);
 await db.exec("reset role");
 console.log('PASS: trigger transaccional, legado intacto, costos/atribución inmutables, RLS.');
} finally { await db.close(); }
