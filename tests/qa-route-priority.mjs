import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {orderRoutes,stopBuckets,workRoutes,defaultOpenRoute,isDeliverableStop} from '../src/lib/route-priority.ts';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const stop=(id,order,status)=>({id,delivery_order:order,dispatches:{status}});
const route=(id,status,stops,date='2026-12-16')=>({id,status,planned_date:date,created_at:date,delivery_route_dispatches:stops});

test('lo registrado sale de la lista y las paradas conservan su número de ruta',()=>{
 const r=route('r1','En tránsito',[stop('a',1,'Entregado conforme'),stop('b',2,'En tránsito'),stop('c',3,'Entrega parcial'),stop('d',4,'En tránsito')]);
 const b=stopBuckets(r);
 assert.deepEqual(b.pending.map(x=>[x.stop.id,x.number]),[['b',2],['d',4]]);
 assert.equal(b.registered,2);assert.equal(b.total,4);
 assert.ok(isDeliverableStop(b.pending[0].stop));
});

test('rutas en entrega activa primero; ruta sin paradas por entregar desaparece',()=>{
 const prep=route('prep','Preparada',[stop('x',1,'En preparación')],'2026-12-10');
 const done=route('done','Parcialmente entregada',[stop('y',1,'Entregado conforme')],'2026-12-01');
 const live=route('live','En tránsito',[stop('z',1,'En tránsito')],'2026-12-20');
 assert.deepEqual(workRoutes([prep,done,live]).map(r=>r.id),['live','prep']);
});

test('la ruta en la que se trabaja encabeza las activas y queda abierta tras guardar',()=>{
 const a=route('a','En tránsito',[stop('1',1,'En tránsito')],'2026-12-15');
 const b=route('b','En tránsito',[stop('2',1,'En tránsito')],'2026-12-16');
 assert.deepEqual(orderRoutes([a,b],'b').map(r=>r.id),['b','a']);
 assert.equal(defaultOpenRoute([a,b],'b'),'b');
 // al terminar su última parada, la ruta sale y se abre la siguiente activa
 const bDone=route('b','Parcialmente entregada',[stop('2',1,'Entregado conforme')]);
 assert.equal(defaultOpenRoute([a,bDone],'b'),'a');
});

test('contrato: guardar no desmonta la lista ni la vacía; la acción complementaria no lanza errores ocultos',()=>{
 const parent=read('src/components/modules/DispatchDeliveryModule.tsx');
 assert.doesNotMatch(parent,/DeliveryRoutesModule key=\{dispatches/,'el key con estados forzaba recarga completa y volvía al inicio');
 assert.match(parent,/reloadSignal=\{routesReload\}/);
 const routes=read('src/components/modules/DeliveryRoutesModule.tsx');
 assert.match(routes,/loadRoutes\(true\)/);assert.match(routes,/scrollIntoView/);assert.match(routes,/workRoutes\(/);
 assert.doesNotMatch(routes,/<details[^>]*open=/,'la lista completa no se despliega sola');
 const actions=read('src/app/dispatch-actions.ts');
 const fn=actions.slice(actions.indexOf('export async function createComplementaryDispatch'),actions.indexOf('export async function regularizeDispatchPending'));
 assert.doesNotMatch(fn,/throw new Error/);assert.match(fn,/existing:true/);
 const reg=actions.slice(actions.indexOf('export async function registerDeliveryWithEmail'),actions.indexOf('export async function createComplementaryDispatch'));
 assert.match(reg,/after\(async\(\)=>\{[\s\S]*enqueueModuleEmail/,'PDF, Drive y correo corren después de responder');
});

test('preparación: sin stock libre no permite confirmar la campaña y explica qué falta',()=>{
 const ui=read('src/components/modules/DispatchDeliveryModule.tsx');
 assert.match(ui,/disabled=\{busy\|\|!readySites.length\|\|!total/);
 assert.match(ui,/Sin stock libre: falta comprar o recibir/);
 assert.match(ui,/quedarán pendientes de abastecimiento/);
});

test("ruta explícita solo sobre guías reservadas y no directas",async()=>{
 const {canAssignReservedRoute}=await import("../src/lib/campaign-dispatch-balance.ts");
 const reserved={status:"En preparación"};
 assert.equal(canAssignReservedRoute(reserved,[]),true);
 assert.equal(canAssignReservedRoute({status:"Listo para despacho"},[{status:"Anulada"}]),true);
 assert.equal(canAssignReservedRoute(reserved,[{status:"Asignada"}]),false);
 assert.equal(canAssignReservedRoute({status:"En tránsito"},[]),false);
 assert.equal(canAssignReservedRoute({...reserved,observations:"CAMPAÑA:00000000-0000-0000-0000-000000000001 · PREPARACIÓN FÍSICA CONFIRMADA · GUÍA DIRECTA DE CAMPAÑA"},[]),false);
 const ui=read('src/components/modules/DispatchDeliveryModule.tsx'),server=read('src/app/route-actions.ts');
 assert.match(ui,/rows\.filter\(routeEligible\)/);
 assert.match(ui,/isRouteSelection&&routeEligible\(d\)/);
 assert.ok(server.indexOf('!canAssignReservedRoute')<server.indexOf('assign_delivery_route_v2'));
 assert.match(server,/assertRouteClientsComplete/);
});
