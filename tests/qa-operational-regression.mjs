import {normalizeBusinessCenterRut} from "../src/lib/business-centers.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {operationalModuleReentry,operationalTitles,operationalView} from "../src/lib/operational-view.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const app=read("src/components/OperationalApp.tsx"),page=read("src/app/page.tsx"),dispatch=read("src/components/modules/DispatchDeliveryModule.tsx"),supply=read("src/components/modules/ConsolidatedSupplyModule.tsx");
const views=Object.keys(operationalTitles);
test("volver a pulsar un módulo principal reinicia su detalle sin afectar Recepción",()=>{
 for(const view of ["inicio","campañas","consolidado","inventario","entregas","finanzas","clientes"]){
  const r=operationalModuleReentry(view,view,"https://example.test/?vista="+view+"&campana=c&instalacion=i&cliente=x&toma=1&prueba=1");
  assert.deepEqual([...r.searchParams],[["vista",view],["prueba","1"]]);
 }
 assert.equal(operationalModuleReentry("finanzas","clientes","https://example.test"),null);
 assert.equal(operationalModuleReentry("recepcion","recepcion","https://example.test/?oc=x"),null);
 assert.match(app,/setModuleReset\(value=>value\+1\)/);
 assert.match(app,/<Fragment key=\{moduleReset\}/);
 assert.match(app,/router\.replace\(root\.pathname\+root\.search\+root\.hash/);
});
test("navegación sincroniza vista y datos del servidor",()=>{assert.match(app,/const tab=operationalView\(initialTab\)/);assert.doesNotMatch(app,/\[tab,setTab\]/);assert.match(page,/OperationalApp key=\{view\} initialTab=\{view\}/);for(const v of views)assert.ok(app.includes('tab==="'+v+'"'));});
for(const invalid of [undefined,null,"","constructor","__proto__","otra",[],{},15])test("vista inválida "+String(invalid)+" cae en Inicio",()=>assert.equal(operationalView(invalid),"inicio"));
test("límite de error de vista no destruye navegación",()=>{assert.match(app,/<OperationalBoundary key=\{tab\}/);assert.match(read("src/components/OperationalBoundary.tsx"),/getDerivedStateFromError/);assert.match(read("src/app/error.tsx"),/Reintentar consulta/);});
test("entregas tolera contratos sin instalaciones",()=>assert.match(dispatch,/\(k.installations\|\|\[\]\).map/));
test("levantamiento no se reenvía simultáneamente ni muestra error como éxito",()=>{assert.match(app,/if\(inFlight.current\|\|saved\)return/);assert.match(app,/inFlight.current=false/);});
test("compra solo muestra saldos verificados y recupera lote parcial",()=>{assert.match(supply,/balanceReady&&r.pending>0/);assert.match(supply,/No se completó el lote/);assert.match(supply,/clearNeedSelection\(\);setBalance\(null\);setBalanceVersion/);});

import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ts from "typescript";
import {createRequire} from "node:module";
import {resolve,dirname} from "node:path";
import {existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("..",import.meta.url)),req=createRequire(import.meta.url),cache=new Map();
const noop=()=>{throw Error("La prueba de render no permite ejecutar acciones ni escribir datos")};
const router={push:noop,replace:noop,refresh:noop,back:noop,prefetch:noop};
const link=({href,children,...props})=>React.createElement("a",{...props,href:typeof href==="string"?href:"#"},children);
const img=({priority,...props})=>React.createElement("img",props);
function load(path){
 if(cache.has(path))return cache.get(path).exports;
 const mod={exports:{}};cache.set(path,mod);
 const code=ts.transpileModule(readFileSync(path,"utf8"),{fileName:path,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText;
 const local=(name)=>{
  if(name==="next/navigation")return {useRouter:()=>router,useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/"};
  if(name==="next/link")return {__esModule:true,default:link};
  if(name==="next/image")return {__esModule:true,default:img};
  if(name.startsWith("@/app/"))return new Proxy({__esModule:true},{get:(o,k)=>k in o?o[k]:noop});
  if(name.startsWith("@/")||name.startsWith(".")){
   const base=name.startsWith("@/")?resolve(root,"src",name.slice(2)):resolve(dirname(path),name);
   const file=[base,base+".ts",base+".tsx",base+".js",resolve(base,"index.ts"),resolve(base,"index.tsx")].find(p=>existsSync(p)&&/\.(tsx?|js)$/.test(p));
   if(!file)throw Error("Importación local no encontrada: "+name+" en "+path);
   return load(file);
  }
  return req(name);
 };
 try{new Function("require","module","exports",code)(local,mod,mod.exports)}catch(error){throw new Error("No se pudo cargar "+path,{cause:error})}return mod.exports;
}
const App=load(resolve(root,"src/components/OperationalApp.tsx")).default;
const fixture=(role,variant)=>({profile:{id:"qa",role,full_name:"QA"},summary:Object.fromEntries(["clients","installations","materials","openCampaigns","pendingSurveys","openPOs","partialReceipts","openDispatches","financePending","emailPending"].map(k=>[k,variant===1?null:0])),homeInsights:{deliveries:null,budgets:null},budgetReport:null,campaigns:[],activeCampaigns:[],consolidatedSurveys:[],orders:[],dispatches:[],audit:[],materialCatalog:[],materialCatalogSourceCount:0,materialCatalogError:null,masterMaterialCatalog:[],clientInstallations:[],masterClientInstallations:[],users:[]});
for(const role of ["Admin Total","Admin","Gerencia","Bodega","Finanzas","Supervisora"])for(const view of views)for(const variant of [0,1])test("render real "+view+" · "+role+" · "+(variant?"indicadores no disponibles":"sin registros"),()=>{const html=renderToStaticMarkup(React.createElement(App,{...fixture(role,variant),initialTab:view}));assert.ok(html.includes("<h1>"+operationalTitles[view]+"</h1>"));assert.ok(html.includes('id="alemsi-workspace"'));assert.ok(!html.includes("No fue posible mostrar "));});
test("render Finanzas con cliente y contratos sin instalaciones",()=>{const f=fixture("Admin Total",0);f.clientInstallations=[{id:"c",legal_name:"Cliente QA",contracts:[{id:"k",name:"Contrato",active:true,net_budget:50000}]}];const html=renderToStaticMarkup(React.createElement(App,{...f,initialTab:"finanzas"}));assert.match(html,/Cliente QA/);assert.match(html,/50[.\s]000/);});
test("render Entregas con contrato sin instalaciones no derriba la vista",()=>{const f=fixture("Admin Total",0);f.clientInstallations=[{id:"c",legal_name:"Cliente QA",contracts:[{id:"k",name:"Contrato"}]}];const html=renderToStaticMarkup(React.createElement(App,{...f,initialTab:"entregas"}));assert.match(html,/Despachos y entregas/);});

test("Inicio renderiza indicadores, accesos y presupuesto una sola vez; solo gráficos plegables",()=>{const f=fixture("Admin Total",0);f.summary.openDispatches=0;f.summary.inTransitDispatches=10;f.homeInsights={deliveries:{total:13,delivered:2,inProgress:0,inTransit:10,incident:1,truncated:false,groups:{client:[],campaign:[],period:[]}},budgets:[{id:"k",client:"Cliente QA",contract:"Contrato QA",netBudget:336500}]};const Home=load(resolve(root,"src/components/OperationsHome.tsx")).default;const html=renderToStaticMarkup(React.createElement(Home,{summary:f.summary,insights:f.homeInsights,navigate:noop}));for(const key of ["operationsKpiGrid","operationsActionsGrid","operationsBudgetSummary","operationsMasterGrid"])assert.equal((html.match(new RegExp('class="'+key+'"','g'))||[]).length,1,key);assert.equal((html.match(/class="operationsKpi"/g)||[]).length,8);assert.doesNotMatch(html,/Levantamientos pendientes|Correos pendientes/);assert.match(html,/Guías en proceso: 0/);assert.match(html,/Guías en tránsito: 10/);assert.equal((html.match(/operationsGraph/g)||[]).length,2);assert.doesNotMatch(html,/mobileGraphExpanded|operationsDeliveryTotals|operationsMobileStart/);assert.match(html,/aria-expanded="false" aria-controls="operations-workload-chart operations-delivery-chart"/);assert.match(html,/Mostrar gráficos/);});

test("Inicio muestra el conteo de levantamientos solo si hay trabajo aplicable",()=>{
 const Home=load(resolve(root,"src/components/OperationsHome.tsx")).default;
 const f=fixture("Admin Total",0);
 const render=(surveyCampaignIds,count)=>renderToStaticMarkup(React.createElement(Home,{summary:{...f.summary,pendingSurveys:count},insights:{...f.homeInsights,surveyCampaignIds},navigate:noop}));
 assert.doesNotMatch(render([],3),/Levantamientos pendientes/);
 assert.doesNotMatch(render(["abierta"],0),/Levantamientos pendientes/);
 assert.match(render(["abierta"],3),/Levantamientos pendientes: 3/);
});

test("centros de negocio validan RUT y usan un selector de IDs",()=>{
 assert.equal(normalizeBusinessCenterRut("0.001 - 9"),"1-9");
 assert.equal(normalizeBusinessCenterRut("1-8"),null);
 assert.equal(normalizeBusinessCenterRut("1-9x"),null);
 assert.match(read("src/components/modules/ClientsMasterView.tsx"),/<select name="business_center_id"/);
 assert.match(read("src/app/client-structure-actions.ts"),/from\("business_centers"\)\.select\("id,name"\)\.eq\("id",id\)/);
 const sql=read("supabase/migrations/20261209175500_business_centers_master.sql");
 assert.match(sql,/enable row level security/);
 assert.match(sql,/rut text not null unique/);
 assert.match(sql,/on delete restrict/);
});

test("facturas con o sin OC verifican el RUT receptor antes de confirmar inventario",()=>{
 for(const path of ["src/app/receipt-actions.ts","src/app/receipt-no-oc-actions.ts"]){
  const action=read(path);
  if(path==="src/app/receipt-actions.ts"){
   assert.match(action,/verifyReceiptBuyer\(supabase,documentType,formData.get\("billing_recipient_rut"\),purchaseOrderId\)/);
  }else{
   assert.match(action,/verifyReceiptBuyer\(supabase,documentType,formData.get\("billing_recipient_rut"\)\)/);
  }
  const rpc=path.endsWith("receipt-no-oc-actions.ts")?'rpc("receive_without_order_v1"':'rpc("confirm_receipt_once_v3"';
  assert.ok(action.includes(rpc)&&action.indexOf("await verifyReceiptBuyer")<action.indexOf(rpc));
  assert.match(action,/(?:p_document:|const document=)\{billing_recipient_rut:billingRecipientRut/);
  if(path==="src/app/receipt-actions.ts")assert.match(action,/register_receipt_partial_draft_v1.*p_document:document/);
 }
 const sql=read("supabase/migrations/20261209180500_receipt_buyer_center.sql");
 assert.match(sql,/before insert or update of billing_recipient_rut,purchasing_center_id,document_type,inventory_posted/);
 assert.match(sql,/where c.rut=new.billing_recipient_rut/);
 const contextual=read("src/lib/receipt-business-center.ts");
 assert.match(contextual,/loadReceiptOrderBuyerContext\(supabase,purchaseOrderId\)/);
 assert.match(contextual,/checkReceiptOrderBuyer\(context,recipientRut\)/);
 const guard=read("supabase/migrations/20261223124000_receipt_order_buyer_context.sql");
 assert.match(guard,/before insert or update of purchase_order_id,document_type,billing_recipient_rut/);
});
