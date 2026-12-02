import test from "node:test";import assert from "node:assert/strict";import ts from "typescript";import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");const cache=new Map();function load(p){if(cache.has(p))return cache.get(p);const mod={exports:{}};const js=ts.transpileModule(read("src/lib/"+p+".ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function("require","module","exports",js)(n=>load(n.replace(/^\.\//,"")),mod,mod.exports);cache.set(p,mod.exports);return mod.exports;}
const {manualDispatchGuard,campaignCloseGuard,chileMonth}=load("operational-integrity");
const guide=(status,qty,delivered,site="a",material="m",campaign=null)=>({id:status+site,installation_id:site,campaign_id:campaign,status,created_at:"2026-12-02T12:00:00Z",dispatch_lines:[{id:"line",material_id:material,required_qty:qty,delivered_qty:delivered,pending_qty:qty-delivered}]});
const fixture=()=>({siteId:"a",siteName:"Fiscalía QA",lines:[{material_id:"m",quantity:2}],assignments:[{material_id:"m",installation_id:"a",authorized:true,authorized_qty:5},{material_id:"x",installation_id:"b",authorized:true,authorized_qty:10}],materials:[{id:"m",name:"Plumero",active:true,current_net_price:100},{id:"x",name:"Citrus",active:true,current_net_price:100}],guides:[],stockGuides:[],movements:[{material_id:"m",signed_quantity:10},{material_id:"x",signed_quantity:10}],month:"2026-12",budget:1000});
test("GI0056: stock sin autorización local no crea guía",()=>{const f=fixture();f.lines=[{material_id:"x",quantity:1}];assert.throws(()=>manualDispatchGuard(f),/Citrus: no autorizado/);});
test("máximo local, reserva, período y presupuesto",()=>{const f=fixture();f.guides=[guide("Borrador",4,0)];assert.throws(()=>manualDispatchGuard(f),/saldo autorizado/);f.guides=[guide("Entregado conforme",3,3)];assert.equal(manualDispatchGuard(f).newNet,200);f.budget=400;assert.throws(()=>manualDispatchGuard(f),/Presupuesto neto mensual/);f.budget=1000;f.siteBudget=400;assert.throws(()=>manualDispatchGuard(f),/Presupuesto asignado/);f.siteBudget=1000;f.stockGuides=[guide("Preparado",9,0,"b")];assert.throws(()=>manualDispatchGuard(f),/stock libre/);f.stockGuides=[];f.activeCampaign={id:"c",name:"Abierta QA"};assert.throws(()=>manualDispatchGuard(f),/campaña abierta/);assert.equal(chileMonth("2026-12-01T01:00:00Z"),"2026-11");});
test("Temuco: 14 necesidades, una parcial, cierre bloqueado normal y forzado",()=>{const members=[{installation_id:"a",status:"Completada",installations:{name:"Temuco"}}],surveys=[{id:"s",installation_id:"a",status:"Confirmada",survey_lines:Array.from({length:14},(_,i)=>({id:"l"+i,material_id:"m"+i,shortage_qty:5}))}],g=[guide("Entrega parcial regularizada",5,3,"a","m0","c")];for(const force of [false,true])assert.throws(()=>campaignCloseGuard("c",members,surveys,g,force),/14 líneas de necesidad pendientes \(67 unidades\)/);const full=surveys[0].survey_lines.map(l=>guide("Entregado conforme",5,5,"a",l.material_id,"c"));assert.equal(campaignCloseGuard("c",members,surveys,full).ok,true);assert.throws(()=>campaignCloseGuard("c",members,surveys,[...full,guide("Borrador",1,0,"a","x","c")]),/guías sin cierre físico/);});
test("GI0055: parcial regularizada cubre solo 3, retorno no extingue necesidad",()=>{const f=fixture();f.guides=[guide("Entrega parcial regularizada",5,3)];f.movements=[{material_id:"m",signed_quantity:5},{material_id:"m",signed_quantity:-5,movement_type:"dispatch"},{material_id:"m",signed_quantity:2,movement_type:"adjustment"}];assert.equal(manualDispatchGuard(f).newNet,200);f.lines[0].quantity=3;assert.throws(()=>manualDispatchGuard(f),/saldo autorizado/);});
test("acciones de servidor validan antes de escritura y UI muestra motivo",()=>{const a=read("src/app/actions.ts"),c=read("src/app/campaign-actions.ts");assert.ok(a.indexOf("await validateManualDispatch")<a.indexOf('rpc("create_dispatch_reserved_v1"'));assert.match(a,/await validateCampaignClose/);assert.match(c,/await validateCampaignClose\(supabase,campaignId,true\)/);assert.match(read("src/components/modules/DispatchDeliveryModule.tsx"),/setError\(r.message\)/);assert.match(read("src/components/modules/CampaignsModule.tsx"),/setCampaignMessage\(r.message\)/);});

import {PGlite} from "@electric-sql/pglite";
test("parche SQL real: rechazo antes de reservar, cierre válido libera sede y retorno físico no satisface necesidad",async()=>{
const db=new PGlite();const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
const q=(s,p=[])=>db.query(s,p);
try{
 await db.exec(`
create role anon;create role authenticated;
create table public.contracts(id uuid primary key,active boolean,net_budget numeric);
create table public.installations(id uuid primary key,contract_id uuid,name text,active boolean);
create table public.materials(id uuid primary key,name text,active boolean,current_net_price numeric);
create table public.contract_materials(contract_id uuid,installation_id uuid,material_id uuid,authorized boolean,authorized_qty numeric,coverage_status text);
create table public.contract_budget_allocations(contract_id uuid,installation_id uuid,allocated_net numeric);
create table public.campaigns(id uuid primary key,status text);
create table public.campaign_installations(campaign_id uuid,installation_id uuid,status text,justification text);
create table public.surveys(id uuid primary key,campaign_id uuid,installation_id uuid);
create table public.survey_lines(survey_id uuid,material_id uuid,shortage_qty numeric);
create table public.dispatches(id uuid primary key,contract_id uuid,installation_id uuid,campaign_id uuid,observations text,status text,created_at timestamptz default now());
create table public.dispatch_lines(id uuid default gen_random_uuid() primary key,dispatch_id uuid,material_id uuid,required_qty numeric,delivered_qty numeric default 0,pending_qty numeric default 0);
create table public.inventory_movements(material_id uuid,signed_quantity numeric);
create function public.alemsi_legacy_unverified_stock(uuid) returns numeric language sql as $$ select 0::numeric $$;
create function public.create_dispatch_v1(uuid,jsonb,text) returns uuid language sql as $$ select null::uuid $$;
create function public.validate_campaign_close() returns trigger language plpgsql as $$ begin return new;end $$;
create trigger campaigns_validate_close before update on public.campaigns for each row execute function public.validate_campaign_close();
create function public.qa_guard_open() returns trigger language plpgsql as $$ begin if exists(select 1 from public.campaign_installations ci join public.campaigns c on c.id=ci.campaign_id where ci.installation_id=new.installation_id and c.status='Abierta') then raise exception 'Instalación ocupada';end if;return new;end $$;
create trigger qa_open before insert on public.campaign_installations for each row execute function public.qa_guard_open();
`);
 await db.exec(read("supabase/setup/dispatch-campaign-integrity.sql"));
 await q("insert into contracts values($1,true,1000)",[id(1)]);
 await q("insert into installations values($1,$3,'Regional',true),($2,$3,'Temuco',true)",[id(2),id(3),id(1)]);
 await q("insert into materials values($1,'Plumero',true,100),($2,'Citrus',true,100)",[id(4),id(5)]);
 await q("insert into contract_materials values($1,$2,$3,true,5,'included'),($1,$4,$5,true,7,'included')",[id(1),id(2),id(4),id(3),id(5)]);
 await q("insert into inventory_movements values($1,20),($2,20)",[id(4),id(5)]);
 const manual=async(n,material,qty)=>{await q("insert into dispatches(id,contract_id,installation_id,status) values($1,$2,$3,'Borrador')",[id(n),id(1),id(2)]);return q("insert into dispatch_lines(dispatch_id,material_id,required_qty) values($1,$2,$3)",[id(n),id(material),qty]);};
 await assert.rejects(manual(10,5,1),/no autorizado/);
 assert.equal((await q("select count(*)::int n from dispatch_lines")).rows[0].n,0);
 await manual(11,4,3);await assert.rejects(manual(12,4,3),/saldo autorizado/);
 await q("update contracts set net_budget=400 where id=$1",[id(1)]);await assert.rejects(manual(13,4,2),/Presupuesto neto/);
 await q("update contracts set net_budget=1000 where id=$1",[id(1)]);
 await q("insert into inventory_movements values($1,-16)",[id(4)]);await assert.rejects(manual(14,4,2),/stock libre/);
 await q("insert into campaigns values($1,'Abierta'),($2,'Abierta')",[id(20),id(21)]);
 await q("insert into campaign_installations values($1,$2,'Completada',null)",[id(20),id(3)]);
 await assert.rejects(q("insert into campaign_installations values($1,$2,'Completada',null)",[id(21),id(3)]),/ocupada/);
 await q("insert into surveys values($1,$2,$3)",[id(22),id(20),id(3)]);
 await q("insert into survey_lines values($1,$2,5),($1,$3,8)",[id(22),id(4),id(5)]);
 await q("insert into dispatches(id,contract_id,installation_id,campaign_id,status) values($1,$2,$3,$4,'Entrega parcial regularizada')",[id(23),id(1),id(3),id(20)]);
 await q("insert into dispatch_lines(dispatch_id,material_id,required_qty,delivered_qty) values($1,$2,5,3)",[id(23),id(4)]);
 await assert.rejects(q("update campaigns set status='Cerrada' where id=$1",[id(20)]),/2 líneas de necesidad pendientes \(10 unidades\)/);
 await q("insert into dispatches(id,contract_id,installation_id,campaign_id,status) values($1,$2,$3,$4,'Entregado conforme')",[id(24),id(1),id(3),id(20)]);
 await q("insert into dispatch_lines(dispatch_id,material_id,required_qty,delivered_qty) values($1,$2,2,2),($1,$3,8,8)",[id(24),id(4),id(5)]);
 await q("update campaigns set status='Cerrada' where id=$1",[id(20)]);
 await q("insert into campaign_installations values($1,$2,'Completada',null)",[id(21),id(3)]);
 assert.equal((await q("select status from campaigns where id=$1",[id(20)])).rows[0].status,"Cerrada");
}finally{await db.close()}
});
