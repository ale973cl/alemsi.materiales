import test from "node:test";import assert from "node:assert/strict";import {installationDeliveryReport,contractDeliverySummary} from "../src/lib/installation-delivery-report.ts";
const sites=[{id:"1",name:"Temuco"},{id:"2",name:"Angol"}],alloc=[{installation_id:"1",allocated_net:10000}];
const line=(id,q,p)=>({id,delivered_qty:q,materials:{current_net_price:p}});
const guide=(id,site,status,at,lines)=>({id,installation_id:site,status,delivered_at:at,dispatch_lines:lines});
test("consulta real por instalación cuenta solo entregado y parcial, no preparado",()=>{const d=[guide("a","1","Entrega parcial","2026-04-30T18:00:00Z",[line("1",2,2000)]),guide("b","1","Entregado conforme","2026-05-01T02:00:00Z",[line("2",1,2000)]),guide("c","1","En preparación","2026-04-15T18:00:00Z",[line("3",100,2000)]),guide("d","2","Entregado conforme","2026-04-30T18:00:00Z",[line("4",1,8000)])];const r=installationDeliveryReport(sites,alloc,d,"2026-04","2026-04");assert.equal(r[0].deliveredReferenceNet,6000);assert.equal(r[0].guideCount,2);assert.equal(r[1].deliveredReferenceNet,8000);assert.equal(r[1].allocation,null);});
test("precio faltante o guía sin fecha no produce falso cero",()=>{assert.equal(installationDeliveryReport(sites,alloc,[guide("a","1","Entregado conforme","2026-04-01T14:00:00Z",[line("1",2,null)])],"2026-04","2026-04")[0].deliveredReferenceNet,null);assert.equal(installationDeliveryReport(sites,alloc,[guide("a","1","Entrega parcial",null,[line("1",2,500)])],"2026-04","2026-04")[0].deliveredReferenceNet,null);});
test("guía complementaria suma solo cantidades entregadas y bloquea duplicados",()=>{const a=guide("a","1","Entrega parcial regularizada","2026-04-01T14:00:00Z",[line("1",3,100)]),b=guide("b","1","Entregado conforme","2026-04-02T14:00:00Z",[line("2",2,100)]);assert.equal(installationDeliveryReport(sites,alloc,[a,b],"2026-04","2026-04")[0].deliveredReferenceNet,500);assert.throws(()=>installationDeliveryReport(sites,alloc,[a,a],"2026-04","2026-04"),/duplicada/);});

import {clientDeliveryHistory} from "../src/lib/client-delivery-history.ts";
test("una sede por ID, preserva campaña original y excluye otra sede del mismo circuito",()=>{
 const base={campaign_id:"shared",guide_number:"101",internal_number:null,status:"Entregado",delivered_at:"2026-04-15T14:00:00Z"};
 const own={...base,id:"own",installation_id:"rc"};
 const other={...base,id:"other",installation_id:"pdi"};
 const manual={...own,id:"manual",campaign_id:null};
 const historical={id:"old",installation_id:"rc",product_name_source:"Cera",quantity:4,period_label:"Abril a julio",source_sheet:"Guía 392",delivery_date:null};
 const result=clientDeliveryHistory([{id:"rc",name:"Galvarino"},{id:"rc",name:"Galvarino"}],[own,own,other,manual],[historical,{...historical,id:"other-old",installation_id:"pdi"}],[{id:"shared",label:'{"name":"Campaña común"}'}],"2026-04","2026-07");
 assert.equal(result.length,1);assert.deepEqual(result[0].guides.map(g=>[g.id,g.campaign_id,g.campaignName]),[["own","shared","Campaña común"],["manual",null,null]]);
 assert.equal(result[0].historical.length,1);assert.equal(result[0].historical[0].quantity,4);
});

import {readFileSync} from "node:fs";
test("Planificación separa estados y reserva Levantamientos al contexto de campaña",()=>{
 const app=readFileSync(new URL("../src/components/OperationalApp.tsx",import.meta.url),"utf8");
 const campaigns=readFileSync(new URL("../src/components/modules/CampaignsModule.tsx",import.meta.url),"utf8");
 assert.match(app,/campañas:\[\["campañas","Campañas"\],\["matriz","Matriz de materiales"\]\]/);
 assert.match(campaigns,/c\.status===listStatus/);
 assert.match(campaigns,/selectedCampaign\.status==="Abierta"&&!isDirectPlan\(selectedCampaign\.label\)&&<button[^>]+>/);
 assert.match(campaigns,/\?"Ver requerimiento":/);
 assert.doesNotMatch(campaigns,/RegistryGuideReview|Guía 392/);
});

test("la consulta de entregas vincula la guía original por su ID, conservando estado y fecha",()=>{const ui=readFileSync(new URL("../src/components/InstallationDeliveryReconciliation.tsx",import.meta.url),"utf8");assert.ok(ui.includes("/despachos/${encodeURIComponent(g.id)}/guia"));assert.ok(ui.includes('target="_blank"'));assert.ok(ui.includes("{g.status}{g.delivered_at?"));});

test("cupo mensual global sin asignaciones de sede ni confirmación manual",()=>{assert.deepEqual(contractDeliverySummary([{deliveredReferenceNet:16860},{deliveredReferenceNet:33358}],30000,"2026-12","2026-12"),{delivered:50218,balance:-20218,overBudget:true});assert.equal(contractDeliverySummary([{deliveredReferenceNet:16860}],30000,"2026-01","2026-12").balance,null);assert.equal(contractDeliverySummary([{deliveredReferenceNet:null}],30000,"2026-12","2026-12").delivered,null);const ui=readFileSync(new URL("../src/components/InstallationDeliveryReconciliation.tsx",import.meta.url),"utf8");assert.doesNotMatch(ui,/Confirmo que la asignación|Asignación neta registrada/);assert.match(ui,/Cupo mensual autorizado del contrato/);});
