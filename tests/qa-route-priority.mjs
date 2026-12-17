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

test('preparación: sin stock libre no ofrece seleccionar y explica qué falta',()=>{
 const ui=read('src/components/modules/DispatchDeliveryModule.tsx');
 assert.match(ui,/disabled=\{!suggestionRows\.some\(s=>s\.allocatable>0\)\}/);
 assert.match(ui,/Saldo de campaña sin stock libre/);
 assert.match(ui,/Las guías que ya salieron se confirman en En entrega/);
});
