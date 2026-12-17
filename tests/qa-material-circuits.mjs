import {supplyBalance as pendingSupplyBalance,supplyDisplayState as pendingSupplyState} from "../src/lib/campaign-supply-balance.ts";
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {invoiceUnitNet,invoiceLineNet} from '../src/lib/invoice-reconciliation.ts';
import {committedPurchaseQty,isClosedPurchaseOrder,isCancelledPurchaseOrder} from '../src/lib/purchase-order-balance.ts';
import {coveredCampaignQuantity} from '../src/lib/campaign-dispatch-balance.ts';

const cases=[
 ['01 OC Borrador reserva todo',()=>assert.equal(committedPurchaseQty('Borrador',10,0),10)],
 ['02 OC Emitida reserva todo',()=>assert.equal(committedPurchaseQty('Emitida',10,4),10)],
 ['03 OC Pendiente reserva todo',()=>assert.equal(committedPurchaseQty('Pendiente',10,2),10)],
 ['04 OC Cerrada conserva solo recibido',()=>assert.equal(committedPurchaseQty('Cerrada',10,10),10)],
 ['05 OC Cerrada incompleta libera carencia',()=>assert.equal(committedPurchaseQty('Cerrada incompleta',10,6),6)],
 ['06 OC Cerrada incompleta sin recepción',()=>assert.equal(committedPurchaseQty('Cerrada incompleta',10,0),0)],
 ['07 OC Anulada no compromete',()=>assert.equal(committedPurchaseQty('Anulada',10,5),0)],
 ['08 OC Cancelada no compromete',()=>assert.equal(committedPurchaseQty('Cancelada',10,5),0)],
 ['09 OC con cantidad negativa no compromete',()=>assert.equal(committedPurchaseQty('Emitida',-5,0),0)],
 ['10 OC cerrada con recibido negativo no compromete',()=>assert.equal(committedPurchaseQty('Cerrada',10,-2),0)],
 ['11 estado cerrado detectado',()=>assert.equal(isClosedPurchaseOrder('Cerrada incompleta'),true)],
 ['12 estado recepcionado detectado',()=>assert.equal(isClosedPurchaseOrder('Recepcionada'),true)],
 ['13 estado finalizado detectado',()=>assert.equal(isClosedPurchaseOrder('Finalizada'),true)],
 ['14 estado emitido no cerrado',()=>assert.equal(isClosedPurchaseOrder('Emitida'),false)],
 ['15 estado cancelado detectado',()=>assert.equal(isCancelledPurchaseOrder('CANCELADA'),true)],
 ['16 estado anulado detectado',()=>assert.equal(isCancelledPurchaseOrder('Anulada'),true)],
 ['17 estado pendiente no cancelado',()=>assert.equal(isCancelledPurchaseOrder('Pendiente'),false)],
 ['18 sin estado conserva reserva',()=>assert.equal(committedPurchaseQty(null,7,null),7)],
 ['19 guía borrador reserva requerido',()=>assert.equal(coveredCampaignQuantity('Borrador',10,0),10)],
 ['20 guía en preparación reserva requerido',()=>assert.equal(coveredCampaignQuantity('En preparación',10,0),10)],
 ['21 guía lista reserva requerido',()=>assert.equal(coveredCampaignQuantity('Listo para despacho',10,0),10)],
 ['22 guía en tránsito reserva requerido',()=>assert.equal(coveredCampaignQuantity('En tránsito',10,0),10)],
 ['23 entrega conforme cubre lo entregado',()=>assert.equal(coveredCampaignQuantity('Entregado conforme',10,10),10)],
 ['24 entrega con observaciones parcial',()=>assert.equal(coveredCampaignQuantity('Entrega con observaciones',10,6),6)],
 ['25 entrega parcial cubre seis',()=>assert.equal(coveredCampaignQuantity('Entrega parcial',10,6),6)],
 ['26 rechazo libera requerido',()=>assert.equal(coveredCampaignQuantity('Rechazado/No entregado',10,0),0)],
 ['27 entrega excedida no cubre más que reservado',()=>assert.equal(coveredCampaignQuantity('Entregado conforme',10,15),10)],
 ['28 cantidad de guía negativa no reserva',()=>assert.equal(coveredCampaignQuantity('En preparación',-5,0),0)],
 ['29 entrega negativa no cubre',()=>assert.equal(coveredCampaignQuantity('Entrega parcial',10,-4),0)],
 ['30 recepción posterior permite nueva carencia',()=>assert.equal(10-committedPurchaseQty('Cerrada incompleta',10,4),6)],
];
cases.push(
 ['31 factura sin neto de línea usa precio unitario',()=>assert.equal(invoiceUnitNet({quantity:30,line_net:null,unit_net:150}),150)],
 ['32 factura con neto de línea divide entre cantidad',()=>assert.equal(invoiceUnitNet({quantity:30,line_net:4500,unit_net:null}),150)],
 ['33 factura sin neto calcula total desde precio unitario',()=>assert.equal(invoiceLineNet({quantity:30,line_net:null,unit_net:150}),4500)],
 ['34 factura con neto explícito cero conserva cero',()=>assert.equal(invoiceUnitNet({quantity:30,line_net:0,unit_net:150}),0)],
);
for (const [name,fn] of cases)test(name,fn);

import {resolveEffectiveMaterials,validSurveyLines} from '../src/lib/material-profile-effective.ts';
const general={material_id:"a",installation_id:null,authorized:true,authorized_qty:5,coverage_status:"included"};
test("excepción de instalación desautorizada prevalece sobre autorización general",()=>assert.deepEqual(resolveEffectiveMaterials([general,{...general,installation_id:"i",authorized:false}],"i"),[]));
test("excepción de máximo cero no se solicita aunque esté marcada autorizada",()=>assert.deepEqual(resolveEffectiveMaterials([general,{...general,installation_id:"i",authorized_qty:0}],"i"),[]));
test("material aportado por cliente no genera solicitud ALEMSI",()=>assert.deepEqual(resolveEffectiveMaterials([general,{...general,installation_id:"i",coverage_status:"client_provided"}],"i"),[]));
test("material no incluido queda fuera aun si hay cantidad histórica",()=>assert.deepEqual(resolveEffectiveMaterials([{...general,coverage_status:"not_included"}],"i"),[]));
test("excepción positiva tiene prioridad independiente del orden",()=>{const local={...general,installation_id:"i",authorized_qty:2};assert.deepEqual(resolveEffectiveMaterials([local,general],"i"),[local]);assert.deepEqual(resolveEffectiveMaterials([general,local],"i"),[local]);});
test("excepción de otra instalación no afecta el máximo general",()=>assert.deepEqual(resolveEffectiveMaterials([general,{...general,installation_id:"j",authorized:false}],"i"),[general]));
test("conteo rechaza materiales duplicados, faltantes, ajenos y cantidades inválidas",()=>{const expected=new Map([["a",1],["b",1]]);assert.equal(validSurveyLines([{material_id:"a",physical_remainder:0},{material_id:"b",physical_remainder:1}],expected),true);for(const x of [null,-1,NaN,Infinity,"", "2"]){assert.equal(validSurveyLines([{material_id:"a",physical_remainder:x},{material_id:"b",physical_remainder:1}],expected),false);}assert.equal(validSurveyLines([{material_id:"a",physical_remainder:0},{material_id:"a",physical_remainder:1}],expected),false);assert.equal(validSurveyLines([{material_id:"a",physical_remainder:0},{material_id:"c",physical_remainder:1}],expected),false);});

import {supplyBalance,guideCoverage} from '../src/lib/campaign-supply-balance.ts';
import {campaignFinance} from '../src/lib/campaign-finance-reference.ts';
test("compra requerida descuenta stock libre y OC aún no recibida sin duplicar cobertura",()=>assert.deepEqual(supplyBalance(20,5,8,3,4),{required:20,covered:5,available:5,incoming:4,purchaseRequired:6}));
test("stock suficiente evita compra, reservas físicas se descuentan",()=>{assert.equal(supplyBalance(10,0,15,0,0).purchaseRequired,0);assert.equal(supplyBalance(10,0,15,8,0).purchaseRequired,3)});
test("entrega parcial regularizada cubre solo cantidades entregadas",()=>assert.equal(guideCoverage("Entrega parcial regularizada",10,6),6));
test("finanzas separa contrato, presupuesto mensual y entrega valorizada",()=>{const rows=campaignFinance(JSON.stringify({periodicity:"Cuatrimestral"}),"c",[{installation_id:"i",installations:{contract_id:"k",contracts:{net_budget:100}}}],[{campaign_id:"c",installation_id:"i",status:"Entrega parcial",delivered_at:"2026-11-29",dispatch_lines:[{delivered_qty:3,materials:{current_net_price:20}}]}]);assert.equal(rows[0].budget,400);assert.equal(rows[0].used,60);assert.equal(rows[0].remaining,340)});
test("sin precio no se inventa consumo ni saldo",()=>{const rows=campaignFinance(JSON.stringify({periodicity:"Mensual"}),"c",[{installation_id:"i",installations:{contract_id:"k",contracts:{net_budget:100}}}],[{campaign_id:"c",installation_id:"i",status:"Entregado conforme",delivered_at:"2026-11-29",dispatch_lines:[{delivered_qty:3,materials:{current_net_price:null}}]}]);assert.equal(rows[0].used,null);assert.equal(rows[0].remaining,null)});

import {legacyUnverifiedCredits} from '../src/lib/campaign-dispatch-balance.ts';
test("regularización no convierte faltantes en cantidades entregadas",()=>{assert.equal(coveredCampaignQuantity("Entrega parcial regularizada",2,1),1);assert.equal(coveredCampaignQuantity("Anulado",2,0),0)});
test("crédito antiguo de guía parcial no se considera stock libre",()=>{const rows=[{dispatch_line_id:"l",material_id:"m",movement_type:"adjustment",signed_quantity:1},{dispatch_line_id:"l",material_id:"m",movement_type:"dispatch",signed_quantity:-2}];assert.equal(legacyUnverifiedCredits(rows,new Set(["l"])).get("m"),1);assert.equal(legacyUnverifiedCredits(rows,new Set()).get("m"),undefined)});

import {inventoryBalance,deliveryGuideAvailable} from '../src/lib/campaign-dispatch-balance.ts';
test("Kardex único: salida en ruta no se reserva dos veces; ajuste anticipado se excluye",()=>{const r=inventoryBalance([{material_id:"m",signed_quantity:20},{material_id:"m",signed_quantity:-10,movement_type:"dispatch",dispatch_line_id:"a"},{material_id:"m",signed_quantity:4,movement_type:"adjustment",dispatch_line_id:"a"}],[{status:"Entrega parcial",dispatch_lines:[{id:"a",material_id:"m",required_qty:10,pending_qty:4}]},{status:"Listo para ruta",dispatch_lines:[{id:"b",material_id:"m",required_qty:3}]},{status:"En tránsito",dispatch_lines:[{id:"c",material_id:"m",required_qty:2}]}]);assert.equal(r.ledger.get("m"),14);assert.equal(r.stock.get("m"),10);assert.equal(r.reserved.get("m"),3);assert.equal(r.unverified.get("m"),4);});
test("guía bloqueada hasta preparación confirmada; documento firmado conserva acceso",()=>{const d={status:"En preparación"};assert.equal(deliveryGuideAvailable(d,[]),false);assert.equal(deliveryGuideAvailable(d,[{status:"Asignada"}]),false);assert.equal(deliveryGuideAvailable(d,[{status:"Preparada"}]),false);assert.equal(deliveryGuideAvailable(d,[{status:"Preparada",prepared_by:"u",prepared_at:"2026-12-01T10:00:00Z"}]),true);assert.equal(deliveryGuideAvailable({status:"Entrega parcial",recipient_signature:"firma",delivered_at:"2026-12-01T12:00:00Z"},[]),true);assert.equal(deliveryGuideAvailable({status:"Anulado"},[{status:"Preparada",prepared_by:"u",prepared_at:"x"}]),false);});

import {isIncludedAssignment,nonnegativeConfiguration} from '../src/lib/material-profile-effective.ts';
test("configuración inválida no se convierte en cero ni en presupuesto válido",()=>{for(const v of [-1,NaN,Infinity,null,"","NaN"])assert.throws(()=>nonnegativeConfiguration(v,"Máximo"));assert.equal(nonnegativeConfiguration(2.5,"Máximo mensual"),2.5);assert.equal(nonnegativeConfiguration(0,"Presupuesto"),0);});
test("matriz y campaña comparten exclusión por cobertura",()=>{assert.equal(isIncludedAssignment({material_id:"a",authorized:true,coverage_status:"client_provided"}),false);assert.equal(isIncludedAssignment({material_id:"a",authorized:true,coverage_status:"not_included"}),false);assert.equal(isIncludedAssignment({material_id:"a",authorized:true,coverage_status:"included"}),true);});

import {primarySupplierIds,selectedSupplierForMaterial} from '../src/lib/campaign-supply-balance.ts';
test("proveedor primario del maestro se sugiere, alternativo se conserva y no se inventa un proveedor",()=>{const links=[{material_id:"a",supplier_id:"p",priority:1},{material_id:"a",supplier_id:"s",priority:2},{material_id:"b",supplier_id:"inactivo",priority:1},{material_id:"c",supplier_id:"p",priority:1},{material_id:"c",supplier_id:"s",priority:1}];const defaults=primarySupplierIds(links,new Set(["p","s"]));assert.deepEqual(defaults,{a:"p"});assert.equal(selectedSupplierForMaterial("a",{},defaults),"p");assert.equal(selectedSupplierForMaterial("a",{a:"s"},defaults),"s");assert.equal(selectedSupplierForMaterial("a",{a:""},defaults),"");assert.equal(selectedSupplierForMaterial("b",{},defaults),"");});

import {matrixMaterialScope,nextMatrixPosition} from "../src/lib/material-profile-effective.ts";
test("material general sin máximo se conserva en toda instalación pero no genera necesidades",()=>{const g={material_id:"a",installation_id:null,authorized:true,authorized_qty:0};const s=matrixMaterialScope([g],"a",["i","j","k"]);assert.equal(s.isGeneral,true);assert.deepEqual(s.quantities,{i:"0",j:"0",k:"0"});for(const id of ["i","j","k"])assert.deepEqual(resolveEffectiveMaterials([g],id),[]);});
test("excepción individual no se propaga; promover a general conserva máximo de la instalación",()=>{const local={material_id:"a",installation_id:"i",authorized:true,authorized_qty:3};const s=matrixMaterialScope([local],"a",["i","j"]);assert.equal(s.isGeneral,false);assert.deepEqual(s.quantities,{i:"3",j:""});const g={...local,installation_id:null,authorized_qty:0};assert.deepEqual(matrixMaterialScope([local,g],"a",["i","j"]).quantities,{i:"3",j:"0"});assert.deepEqual(resolveEffectiveMaterials([local,g],"j"),[]);assert.equal(resolveEffectiveMaterials([local,g],"i")[0].authorized_qty,3);});
test("Enter avanza una celda, siguiente página o instalación sin saltos",()=>{assert.equal(nextMatrixPosition(0,25,0,12),"cell");assert.equal(nextMatrixPosition(11,25,0,12),"page");assert.equal(nextMatrixPosition(23,25,1,12),"page");assert.equal(nextMatrixPosition(24,25,2,12),"installation");assert.equal(nextMatrixPosition(0,1,0,12),"installation");});

import {matrixMaterialVisible} from "../src/lib/material-profile-effective.ts";
test("excepción local de dos plumeros no aparece ni se autoriza en otras catorce instalaciones",()=>{const ids=Array.from({length:15},(_,i)=>"site-"+i);const s=matrixMaterialScope([{material_id:"plumero",installation_id:ids[0],authorized:true,authorized_qty:2}],"plumero",ids);const q={plumero:s.quantities};assert.equal(matrixMaterialVisible("plumero",ids[0],[],q),true);for(const id of ids.slice(1)){assert.equal(matrixMaterialVisible("plumero",id,[],q),false);assert.equal(q.plumero[id],"");}assert.equal(matrixMaterialVisible("plumero",ids[1],["plumero"],q),true);});

import {supplyDisplayState} from '../src/lib/campaign-supply-balance.ts';
test("QA-R01 conserva 8/48/16 y el estado cambia con el saldo, no con texto fijo",()=>{
 for(const q of [8,48,16]){
  const row=(covered,stock,incoming,draftIncoming)=>({...supplyBalance(q,covered,stock,0,incoming),draftIncoming});
  assert.equal(supplyDisplayState(row(0,0,0,0)),"Por comprar");
  const draft=row(0,0,q,q);
  assert.equal(draft.purchaseRequired,0);assert.equal(draft.available,0);assert.equal(draft.required,q);
  assert.equal(supplyDisplayState(draft),"OC en borrador");
  assert.equal(supplyDisplayState(row(0,0,q,0)),"Solicitado · por recibir");
  assert.equal(supplyDisplayState(row(0,q/2,q/2,0)),"Solicitado · por recibir");
  assert.equal(supplyDisplayState(row(0,q,0,0)),"Disponible en bodega");
  assert.equal(supplyDisplayState(row(q,0,0,0)),"Cubierto por guías");
 }
 assert.equal(supplyDisplayState(null),null);
});

import {parseSupplyScope,supplyNeedsHref,confirmedSupplyForSite} from '../src/lib/supply-scope.ts';
const qaCampaignScopeId="11111111-1111-4111-8111-111111111111", qaOtherCampaignScopeId="22222222-2222-4222-8222-222222222222",qaSiteScopeId="33333333-3333-4333-8333-333333333333";
test("la navegación individual conserva instalación y campaña",()=>{
 const url=new URL(supplyNeedsHref(qaCampaignScopeId,qaSiteScopeId),"https://example.test");
 assert.deepEqual(parseSupplyScope(url.searchParams.get("campana"),url.searchParams.get("instalacion")),{kind:"site",campaignId:qaCampaignScopeId,installationId:qaSiteScopeId});
});
test("el acceso masivo omite instalación y es distinto del individual",()=>{
 const url=new URL(supplyNeedsHref(qaCampaignScopeId),"https://example.test");
 assert.equal(url.searchParams.has("instalacion"),false);
 assert.deepEqual(parseSupplyScope(url.searchParams.get("campana"),undefined),{kind:"campaign",campaignId:qaCampaignScopeId});
});
test("de treinta instalaciones, la vista individual no incluye las otras 29",()=>{
 const rows=Array.from({length:30},(_,i)=>({id:i,campaign_id:qaCampaignScopeId,installation_id:i===0?qaSiteScopeId:"otra-"+i,status:"Confirmada"}));
 rows.push({...rows[0],id:30,campaign_id:qaOtherCampaignScopeId},{...rows[0],id:31,status:"Pendiente"});
 assert.deepEqual(confirmedSupplyForSite(rows,{kind:"site",campaignId:qaCampaignScopeId,installationId:qaSiteScopeId}).map(r=>r.id),[0]);
 assert.equal(confirmedSupplyForSite(rows,{kind:"site",campaignId:qaCampaignScopeId,installationId:"inexistente"}).length,0);
});
test("una sede inválida nunca se interpreta como toda la campaña",()=>{
 for(const site of ["","a",[qaSiteScopeId]])assert.deepEqual(parseSupplyScope(qaCampaignScopeId,site),{kind:"invalid"});
 assert.deepEqual(parseSupplyScope(undefined,qaSiteScopeId),{kind:"invalid"});
});

test("guía en tránsito es cobertura, no entrega ni compra",()=>{
 const covered={...pendingSupplyBalance(10,10,0,0,0),draftIncoming:0,inTransit:10};
 assert.equal(covered.purchaseRequired,0);
 assert.equal(pendingSupplyState(covered),"En ruta · falta confirmar entrega");
 const partial={...pendingSupplyBalance(10,6,0,0,0),draftIncoming:0,inTransit:6};
 assert.equal(partial.purchaseRequired,4);
 assert.equal(pendingSupplyState(partial),"Por comprar");
});
