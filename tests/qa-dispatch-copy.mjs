import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const code=readFileSync(new URL("../src/components/modules/DispatchDeliveryModule.tsx",import.meta.url),"utf8");
test("sin instrucción en encabezado",()=>{assert.doesNotMatch(code,/Seleccionar instalación\s*→\s*verificar preparación/);assert.match(code,/<h2>Despacho y guías<\/h2>/)});
test("etapas con títulos breves y estados intactos",()=>{for(const v of ['"Preparación"','"Asignar ruta"','"Rutas asignadas"','"En entrega"','"Guías pendientes"','"Designar ruta"','"En tránsito"'])assert.ok(code.includes(v),v)});
test("conserva acciones y advertencias",()=>{for(const v of ['createCampaignDispatch','generateBatch','setRouteOpen(true)','DeliveryRegistrationModal','ComplementaryDispatchModal','Pendientes material','no se pueden generar guías vacías'])assert.ok(code.includes(v),v)});

test("instrucción de preparación trasladada a inducción, conserva confirmación real",()=>{const guide=readFileSync(new URL("../src/lib/operational-induction.ts",import.meta.url),"utf8");assert.match(guide,/Confirma las cantidades preparadas por instalación/);assert.doesNotMatch(code,/batchPrepHint/);assert.match(code,/Confirmar cantidades reales/);assert.match(code,/Confirmar preparación de toda la tanda/);assert.match(code,/Lo preferido es que salga completa/);});

test("separa saldo de compra y guía con salida sin confirmación",()=>{
 assert.match(code,/Saldo de campaña sin stock libre/);
 assert.doesNotMatch(code,/Sin stock libre: falta comprar o recibir/);
 const routes=readFileSync(new URL("../src/components/modules/DeliveryRoutesModule.tsx",import.meta.url),"utf8");
 assert.match(routes,/Salió de bodega · falta confirmar entrega/);
});
