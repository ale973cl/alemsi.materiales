import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=p=>readFileSync(new URL(`../${p}`,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const sql=read("supabase/migrations/20261211180000_entregas_custodia_vehiculo.sql");
const actions=read("src/app/dispatch-actions.ts");
const outbox=(s=>s.slice(s.indexOf("create or replace function public.register_dispatch_delivery_outbox_v1(")))(read("supabase/migrations/20261211180000_entregas_custodia_vehiculo.sql"));
const evidence=read("src/lib/dispatch-evidence.ts");
const modal=read("src/components/modules/DeliveryRegistrationModal.tsx");
const guide=read("src/app/despachos/[id]/guia/page.tsx");
const fn=name=>{const i=sql.indexOf(`create or replace function public.${name}(`);assert.ok(i>=0,name);const open=sql.indexOf("$$",i);return sql.slice(i,sql.indexOf("$$",open+2)+2)};

test("custodia solo desde declaración por línea, no desde el pendiente",()=>{
 const list=fn("list_delivery_carryover_v1"),carry=fn("register_dispatch_delivery_carryover_v1");
 assert.match(list,/sum\(sl\.custody_qty\)/);assert.match(list,/custody_declared_at is not null/);
 assert.doesNotMatch(list,/sum\(sl\.pending_qty\)/);
 assert.match(carry,/set custody_qty=custody_qty-taken where id=donor\.id and custody_qty>=taken/);
 assert.doesNotMatch(carry,/pending_qty=pending_qty-taken/);
 assert.doesNotMatch(carry,/Entrega parcial regularizada/);
});

test("uso en otra sede no agrega salida de bodega",()=>{
 const carry=fn("register_dispatch_delivery_carryover_v1");
 assert.doesNotMatch(carry,/insert into public\.inventory_movements/);
 assert.match(carry,/pg_advisory_xact_lock\(726411030\)/);
});

test("solo el retorno físico suma a bodega y no toca el saldo del cliente",()=>{
 const ret=fn("return_vehicle_custody_v1");
 assert.match(ret,/'adjustment',v_line\.custody_qty,v_line\.custody_qty/);
 assert.match(ret,/custody_qty=0/);
 assert.doesNotMatch(ret,/pending_qty|set status/);
 const reg=fn("regularize_dispatch_pending_v2");
 assert.match(reg,/Primero registra el retorno físico/);
 assert.match(reg,/if not v_tracked then/);
});

test("faltante y no requerido se declaran aparte; lo no requerido reduce el pendiente sin entrega",()=>{
 const apply=fn("alemsi_apply_delivery_custody");
 assert.match(apply,/v_custody\+v_missing<>v_undelivered/);
 assert.match(apply,/pending_qty=greatest\(pending_qty-v_not_required,0\)/);
 assert.doesNotMatch(apply,/delivered_qty=/);
 assert.doesNotMatch(apply,/inventory_movements/);
});

test("la entrega con comprobante declara la custodia en la misma transacción",()=>{
 // Integración con el cierre V1: la app usa la RPC atómica de entrega + correo,
 // y esa RPC registra la entrega sin sobrante mediante v3 (v2 + custodia).
 assert.match(actions,/register_dispatch_delivery_outbox_v1/);
 assert.match(outbox,/v_status:=public\.register_dispatch_delivery_v3\(/);
 assert.doesNotMatch(outbox,/public\.register_dispatch_delivery_v2\(/);
 assert.match(outbox,/register_dispatch_delivery_carryover_v1/);
 assert.match(actions,/return_vehicle_custody_v1/);
 assert.match(modal,/custody_qty:custody,missing_qty:rest-custody,not_required_qty/);
});

test("la guía del cliente sigue mostrando solo cantidades entregadas, sin custodia",()=>{
 assert.match(guide,/dispatchEvidenceQuantity\(d\.delivered_at,l\)/);
 assert.match(evidence,/deliveredAt \? line\.delivered_qty : line\.required_qty/);
 assert.doesNotMatch(guide,/custody|missing_qty|not_required/);
});
