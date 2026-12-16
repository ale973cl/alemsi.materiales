import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {allocateWholeSites,classifySite,preparationViolation,deliveryViolation,routeIncompleteStops,routeViolationMessage,siteBalance,completenessNote,hasPartialReason} from '../src/lib/complete-delivery-rule.ts';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const cache=new Map();
function load(p){if(cache.has(p))return cache.get(p);const mod={exports:{}};const js=ts.transpileModule(read('src/lib/'+p+'.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','module','exports',js)(n=>load(n.replace(/^\.\//,'')),mod,mod.exports);cache.set(p,mod.exports);return mod.exports;}
const {inventoryBalance,coveredCampaignQuantity}=load('campaign-dispatch-balance');
const {campaignCloseGuard}=load('operational-integrity');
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

test('clasifica completa, vacía y parcial con lo que falta',()=>{
 assert.equal(classifySite(oficinaCentro.lines,[{material_id:'escoba',quantity:2},{material_id:'pano',quantity:3},{material_id:'bolsa',quantity:2}]).kind,'complete');
 assert.equal(classifySite(oficinaCentro.lines,[]).kind,'empty');
 assert.deepEqual(classifySite(oficinaCentro.lines,[{material_id:'escoba',quantity:2},{material_id:'pano',quantity:1}]),{kind:'partial',short:[{material_id:'pano',missing:2},{material_id:'bolsa',missing:2}]});
});

test('preparar menos no se bloquea: vale con motivo, sin límite de productos',()=>{
 const tresDeSiete=classifySite(oficinaCentro.lines,[{material_id:'escoba',quantity:2},{material_id:'pano',quantity:1}]);
 assert.match(preparationViolation(tresDeSiete,'','Oficina Centro'),/Registra el motivo/);
 assert.equal(preparationViolation(tresDeSiete,'la camioneta no alcanzó','Oficina Centro'),null);
 assert.equal(preparationViolation({kind:'complete'},''),null);
 assert.equal(completenessNote({kind:'complete'},''),'PREPARACIÓN: CLIENTE COMPLETO');
 assert.equal(completenessNote(tresDeSiete,'la camioneta no alcanzó'),'PARCIAL CON MOTIVO: la camioneta no alcanzó');
 assert.ok(hasPartialReason('CAMPAÑA:x · PARCIAL CON MOTIVO: no alcanzó'));
 assert.ok(hasPartialReason('FALTANTE PUNTUAL: guía antigua'),'las guías con la marca anterior siguen valiendo');
});

test('entrega: se puede entregar menos, siempre con motivo',()=>{
 assert.equal(deliveryViolation([{pending:2,delivered:2},{pending:3,delivered:3}],''),null);
 assert.match(deliveryViolation([{pending:2,delivered:1},{pending:3,delivered:2}],''),/motivo/);
 assert.equal(deliveryViolation([{pending:2,delivered:1},{pending:3,delivered:2}],'el cliente recibió menos'),null,'no impide entregar menos');
 assert.match(deliveryViolation([{pending:2,delivered:1},{pending:3,delivered:3}],''),/saldo queda pendiente/);
 assert.match(deliveryViolation([{pending:2,delivered:0}],''),/no se entrega nada/);
});

test('ruta: no se carga un cliente incompleto sin motivo; con motivo sí',()=>{
 const full={name:'Loncoche',needs:new Map([['pano',3]]),covered:new Map([['pano',3]]),partialAuthorized:false};
 const half={name:'Oficina Centro',needs:new Map([['pano',6],['bolsa',2]]),covered:new Map([['pano',3]]),partialAuthorized:false};
 const conMotivo={name:'Imperial',needs:new Map([['pano',6],['bolsa',2]]),covered:new Map([['pano',3]]),partialAuthorized:true};
 assert.deepEqual(routeIncompleteStops([full,conMotivo]),[]);
 const issues=routeIncompleteStops([full,half,conMotivo]);
 assert.deepEqual(issues,['Oficina Centro (2 productos incompletos)']);
 assert.match(routeViolationMessage(issues),/No se puede confirmar la carga/);
});

// Caso acordado el 16-12 (22:52): Oficina Centro pide 7 y se entregan 3.
const site='oficina-centro',campaign='camp-qa';
const members=[{installation_id:site,status:'Completada',installations:{name:'Oficina Centro'}}];
const surveys=[{id:'s',installation_id:site,status:'Confirmada',survey_lines:[{id:'l',material_id:'pano',shortage_qty:7,materials:{name:'Paño'}}]}];
const guide=(id,status,required,delivered)=>({id,installation_id:site,campaign_id:campaign,observations:'CAMPAÑA:'+campaign,status,created_at:'2026-12-16T22:00:00Z',dispatch_lines:[{id:'line-'+id,material_id:'pano',required_qty:required,delivered_qty:delivered,pending_qty:Math.max(required-delivered,0)}]});

test('7 pedidos, guía de 3 entregada: descuento único de 3, quedan 4 pendientes y nada queda completo',()=>{
 const g=guide('g3','Entregado conforme',3,3);
 const kardex=[{material_id:'pano',signed_quantity:10,movement_type:'receipt'},{material_id:'pano',signed_quantity:-3,movement_type:'dispatch',dispatch_line_id:'line-g3'}];
 const {ledger,stock,reserved}=inventoryBalance(kardex,[g]);
 assert.equal(ledger.get('pano'),7,'el inventario descuenta 3 una sola vez');
 assert.equal(stock.get('pano'),7);
 assert.equal(reserved.get('pano')||0,0,'una guía entregada ya no reserva');
 const covered=coveredCampaignQuantity(g.status,3,3);
 assert.equal(covered,3);
 const balance=siteBalance(new Map([['pano',7]]),new Map([['pano',covered]]));
 assert.equal(balance.pendingUnits,4,'quedan 4 pendientes');
 assert.equal(balance.complete,false,'la sede no está completa');
 assert.throws(()=>campaignCloseGuard(campaign,members,surveys,[g]),/faltan 4 de 7/,'la campaña no se puede cerrar');
});

test('7 pedidos, guía de 7 con entrega de 3: saldo de 4 en la guía, sin doble descuento',()=>{
 const abierta=guide('g7','Entrega parcial',7,3);
 const kardex=[{material_id:'pano',signed_quantity:10,movement_type:'receipt'},{material_id:'pano',signed_quantity:-7,movement_type:'dispatch',dispatch_line_id:'line-g7'}];
 // Mientras el saldo no se regulariza, las 4 siguen fuera de bodega (en la camioneta): no vuelven solas al stock.
 const antes=inventoryBalance(kardex,[abierta]);
 assert.equal(antes.stock.get('pano'),3);
 assert.equal(antes.reserved.get('pano')||0,0,'la entrega parcial no vuelve a reservar ni a descontar');
 assert.equal(coveredCampaignQuantity(abierta.status,7,3),3,'a la campaña solo le cuentan las 3 recibidas');
 assert.throws(()=>campaignCloseGuard(campaign,members,surveys,[abierta]),/1 guías sin cierre físico/);
 // Al volver las 4 a bodega, el descuento neto queda en 3.
 const regularizada=guide('g7','Entrega parcial regularizada',7,3);
 const despues=inventoryBalance([...kardex,{material_id:'pano',signed_quantity:4,movement_type:'adjustment',dispatch_line_id:'line-g7'}],[regularizada]);
 assert.equal(despues.ledger.get('pano'),7,'descuento neto único de 3');
 const balance=siteBalance(new Map([['pano',7]]),new Map([['pano',coveredCampaignQuantity(regularizada.status,7,3)]]));
 assert.equal(balance.pendingUnits,4);
 assert.equal(balance.complete,false);
 assert.throws(()=>campaignCloseGuard(campaign,members,surveys,[regularizada]),/faltan 4 de 7/,'la campaña sigue abierta hasta entregar las 4');
});

test('con las 4 restantes entregadas, la sede queda completa y la campaña se puede cerrar',()=>{
 const g=[guide('g3','Entregado conforme',3,3),guide('g4','Entregado conforme',4,4)];
 const covered=g.reduce((a,x)=>a+coveredCampaignQuantity(x.status,x.dispatch_lines[0].required_qty,x.dispatch_lines[0].delivered_qty),0);
 assert.equal(siteBalance(new Map([['pano',7]]),new Map([['pano',covered]])).complete,true);
 assert.deepEqual(campaignCloseGuard(campaign,members,surveys,g),{ok:true});
});

test('el servidor aplica la regla antes de escribir guía, ruta y entrega',()=>{
 const d=read('src/app/dispatch-actions.ts'),r=read('src/app/route-actions.ts');
 assert.ok(d.indexOf('preparationViolation(siteCheck')<d.indexOf('create_dispatch_reserved_v1'),'la guía se valida antes de reservar');
 assert.ok(d.indexOf('deliveryViolation(')<d.indexOf('register_dispatch_delivery_v2'),'la entrega se valida antes de registrar');
 assert.ok(r.indexOf('assertRouteClientsComplete(supabase,(input.dispatchIds')<r.indexOf('assign_delivery_route_v2'));
 assert.ok(r.indexOf('assertRouteClientsComplete(supabase,(links')<r.indexOf('prepare_delivery_route_v2'));
});

test('la tanda propone sedes completas y pide motivo para cualquier parcial',()=>{
 const ui=read('src/components/modules/DispatchDeliveryModule.tsx'),d=read('src/app/dispatch-actions.ts');
 assert.match(ui,/allocateWholeSites\(suggestions,availability\)/);
 assert.match(ui,/blockedSites\.length>0\} onClick=\{\(\)=>confirm\(prepared,audit,shortfall\)\}/);
 assert.match(ui,/Motivo del faltante \(obligatorio\)/);
 assert.match(d,/siteCheck\.kind!=="complete"&&!shortfallReason/,'sin motivo, la propuesta automática no sale incompleta');
 assert.doesNotMatch(ui+d,/partial-one/);
});
