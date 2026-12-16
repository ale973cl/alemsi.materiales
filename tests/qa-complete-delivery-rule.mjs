import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {allocateWholeSites,classifySite,preparationViolation,deliveryViolation,routeIncompleteStops,routeViolationMessage} from '../src/lib/complete-delivery-rule.ts';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
// Oficina Centro: 7 unidades en 3 productos (caso real de la prueba del 16-12).
const oficinaCentro={survey_id:'oc',lines:[{material_id:'escoba',pending:2},{material_id:'pano',pending:3},{material_id:'bolsa',pending:2}]};
const loncoche={survey_id:'lo',lines:[{material_id:'pano',pending:3}]};

test('regla 1: con stock suficiente la sede sale completa',()=>{
 const r=allocateWholeSites([oficinaCentro],new Map([['escoba',5],['pano',10],['bolsa',4]]));
 assert.deepEqual(r.oc,[{material_id:'escoba',quantity:2},{material_id:'pano',quantity:3},{material_id:'bolsa',quantity:2}]);
});

test('regla 2: si no alcanza para la sede completa queda pendiente entera, sin repartir',()=>{
 const r=allocateWholeSites([oficinaCentro,loncoche],new Map([['escoba',5],['pano',3],['bolsa',0]]));
 assert.deepEqual(r.oc,[],'Oficina Centro no recibe 3 de 7');
 assert.deepEqual(r.lo,[{material_id:'pano',quantity:3}],'el stock no usado sigue libre para un cliente que sí cabe completo');
});

test('regla 2: el stock no se reparte entre clientes; el siguiente queda entero',()=>{
 const a={survey_id:'a',lines:[{material_id:'m',pending:70}]},b={survey_id:'b',lines:[{material_id:'m',pending:50}]};
 const r=allocateWholeSites([a,b],new Map([['m',100]]));
 assert.deepEqual(r.a,[{material_id:'m',quantity:70}]);assert.deepEqual(r.b,[]);
});

test('clasifica completa, vacía, faltante de uno y reparto',()=>{
 assert.equal(classifySite(oficinaCentro.lines,[{material_id:'escoba',quantity:2},{material_id:'pano',quantity:3},{material_id:'bolsa',quantity:2}]).kind,'complete');
 assert.equal(classifySite(oficinaCentro.lines,[]).kind,'empty');
 assert.deepEqual(classifySite(oficinaCentro.lines,[{material_id:'escoba',quantity:2},{material_id:'pano',quantity:3}]),{kind:'partial-one',material_id:'bolsa',missing:2});
 assert.equal(classifySite(oficinaCentro.lines,[{material_id:'escoba',quantity:2},{material_id:'pano',quantity:1}]).kind,'split');
});

test('regla 4: parcial solo de un elemento y con motivo; nunca 3 de 7',()=>{
 const tresDeSiete=classifySite(oficinaCentro.lines,[{material_id:'escoba',quantity:2},{material_id:'pano',quantity:1}]);
 assert.match(preparationViolation(tresDeSiete,'lo que hubo','Oficina Centro'),/completa o quedar pendiente entera/);
 const uno=classifySite(oficinaCentro.lines,[{material_id:'escoba',quantity:2},{material_id:'pano',quantity:3}]);
 assert.match(preparationViolation(uno,'','Oficina Centro'),/motivo/);
 assert.equal(preparationViolation(uno,'la bolsa no apareció en bodega','Oficina Centro'),null);
 assert.equal(preparationViolation({kind:'complete'},''),null);
});

test('regla 4 en la entrega: se puede entregar menos, siempre con motivo',()=>{
 assert.equal(deliveryViolation([{pending:2,delivered:2},{pending:3,delivered:3}],''),null);
 assert.match(deliveryViolation([{pending:2,delivered:1},{pending:3,delivered:2}],''),/motivo/);
 assert.equal(deliveryViolation([{pending:2,delivered:1},{pending:3,delivered:2}],'el cliente recibió menos'),null,'no impide entregar menos');
 assert.match(deliveryViolation([{pending:2,delivered:1},{pending:3,delivered:3}],''),/saldo queda pendiente/);
 assert.match(deliveryViolation([{pending:2,delivered:0}],''),/no se entrega nada/);
});

test('regla 3: la ruta no se carga con un cliente a medias',()=>{
 const full={name:'Loncoche',needs:new Map([['pano',3]]),covered:new Map([['pano',3]]),partialAuthorized:false};
 const half={name:'Oficina Centro',needs:new Map([['pano',6],['bolsa',2]]),covered:new Map([['pano',3]]),partialAuthorized:false};
 const one={name:'Imperial',needs:new Map([['pano',6],['bolsa',2]]),covered:new Map([['pano',6]]),partialAuthorized:true};
 assert.deepEqual(routeIncompleteStops([full,one]),[]);
 const issues=routeIncompleteStops([full,half,one]);
 assert.deepEqual(issues,['Oficina Centro (2 productos incompletos)']);
 assert.match(routeViolationMessage(issues),/No se puede confirmar la carga/);
});

test('el servidor aplica la regla antes de escribir guía, ruta y entrega',()=>{
 const d=read('src/app/dispatch-actions.ts'),r=read('src/app/route-actions.ts');
 assert.ok(d.indexOf('preparationViolation(siteCheck')<d.indexOf('create_dispatch_reserved_v1'),'la guía se valida antes de reservar');
 assert.ok(d.indexOf('deliveryViolation(')<d.indexOf('register_dispatch_delivery_v2'),'la entrega se valida antes de registrar');
 assert.ok(r.indexOf('assertRouteClientsComplete(supabase,(input.dispatchIds')<r.indexOf('assign_delivery_route_v2'));
 assert.ok(r.indexOf('assertRouteClientsComplete(supabase,(links')<r.indexOf('prepare_delivery_route_v2'));
});

test('la tanda propone sedes completas y bloquea guías incompletas',()=>{
 const ui=read('src/components/modules/DispatchDeliveryModule.tsx');
 assert.match(ui,/allocateWholeSites\(suggestions,availability\)/);
 assert.match(ui,/blockedSites\.length>0\} onClick=\{\(\)=>confirm\(prepared,audit,shortfall\)\}/);
 assert.match(ui,/Motivo del faltante \(obligatorio\)/);
});
