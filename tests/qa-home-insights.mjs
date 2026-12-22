import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {openSurveyCampaignIds} from "../src/lib/campaign-plan.ts";
import {dispatchInProcessStatuses,dispatchInTransitStatus,matchesGuideKpi,summarizeDeliveries} from "../src/lib/home-insights.ts";
const get=(f)=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const page=get("src/app/page.tsx"),ui=get("src/components/OperationsHome.tsx"),lib=get("src/lib/home-insights.ts");
test("presupuesto financiero proviene solo de net_budget de contratos de materiales",()=>{
 assert.match(page,/from\("contracts"\)\.select\("id,name,net_budget,clients/);
 assert.match(ui,/Presupuesto neto de materiales por contrato/);
 assert.doesNotMatch(ui,/multiplicad[oa] por (?:12|mes)/i);
 assert.match(ui,/Configurado · período sin verificar/);
});
test("entregas agrupadas por cliente campaña y mes, con estados",()=>{
 assert.match(ui,/Agrupar por/);
 for(const key of ["client","campaign","period"])assert.match(ui,new RegExp('value="'+key+'"'));
 assert.match(lib,/summarizeDeliveries/);
 assert.match(lib,/Entrega parcial/);
 assert.match(lib,/Entregado conforme/);
 assert.match(lib,/Sin campaña asociada/);
});
test("sin datos evita engaños y control de máximo de registros",()=>{
 assert.match(page,/\.limit\(1001\)/);
 assert.match(page,/\.length>1000/);
 assert.match(ui,/1\.000 movimientos más recientes/);
 assert.match(ui,/Sin acceso a presupuestos/);
});

test("una guía sale de proceso al entrar a tránsito, sin duplicarse",()=>{
 const guide={id:"g1",status:"Listo para despacho",created_at:"2026-12-09"};
 const before=summarizeDeliveries([guide],[]);
 assert.deepEqual([before.inProgress,before.inTransit,before.total],[1,0,1]);
 const transit=summarizeDeliveries([{...guide,status:dispatchInTransitStatus}],[]);
 assert.deepEqual([transit.inProgress,transit.inTransit,transit.total],[0,1,1]);
 for(const group of ["client","campaign","period"]){
  const row=transit.groups[group][0];
  assert.deepEqual([row.inProgress,row.inTransit,row.total],[0,1,1]);
 }
 const done=summarizeDeliveries([{...guide,status:"Entregado conforme"}],[]);
 assert.deepEqual([done.inProgress,done.inTransit,done.delivered,done.total],[0,0,1,1]);
 assert.ok(!dispatchInProcessStatuses.includes(dispatchInTransitStatus));
 assert.match(page,/countStatuses\(supabase,"dispatches",dispatchInProcessStatuses\)/);
 assert.match(page,/count\(supabase,"dispatches",\["status",dispatchInTransitStatus\]\)/);
 assert.match(ui,/Guías en tránsito/);
});

test("Inicio excluye campañas directas y cerradas del indicador de levantamiento",()=>{
 const label=mode=>JSON.stringify({quantityBasis:"monthly",mode});
 assert.deepEqual(openSurveyCampaignIds([{id:"d",status:"Abierta",label:label("direct")},{id:"c",status:"Cerrada",label:label("survey")}]),[]);
 assert.deepEqual(openSurveyCampaignIds([{id:"s",status:"Abierta",label:label("survey")},{id:"l",status:"Abierta",label:"Campaña histórica con levantamiento"}]),["s","l"]);
 assert.match(page,/\.eq\("status","Pendiente"\)\.in\("campaign_id",ids\)/);
 assert.match(ui,/openSurveyCampaign\(surveyIds\[0\]\)/);
});

test("los detalles de KPI comparten clasificación con Inicio",()=>{
 const statuses=["Entregado","Entregado conforme","Entrega parcial","Entrega con observaciones","Entrega parcial regularizada","Rechazado/No entregado","En tránsito","Anulado"];
 const rows=statuses.map((status,i)=>({id:String(i),status,created_at:"2026-12-22"}));
 const home=summarizeDeliveries(rows,[]);
 assert.equal(rows.filter(r=>matchesGuideKpi(r.status,"conforme")).length,home.delivered);
 assert.equal(rows.filter(r=>matchesGuideKpi(r.status,"incidencia")).length,home.incident);
 assert.equal(rows.filter(r=>matchesGuideKpi(r.status,"todas")).length,home.total);
});
