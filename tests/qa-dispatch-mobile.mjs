import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ui=read("src/components/modules/DispatchDeliveryModule.tsx"),css=read("src/app/dispatch-mobile-search.css"),layout=read("src/app/layout.tsx"),search=read("src/components/modules/DispatchContextSearch.tsx"),routes=read("src/components/modules/DeliveryRoutesModule.tsx");
test("móvil y escritorio comparten búsqueda contextual sin desplegables de campañas",()=>{assert.match(ui,/<DispatchContextSearch records=\{searchRecords\}/);assert.doesNotMatch(ui,/aria-label="Seleccionar campaña"|aria-label="Seleccionar cliente"/);assert.match(search,/role="combobox"/);assert.match(search,/role="listbox"/);assert.match(search,/ArrowDown/);assert.match(search,/Quitar /);});
test("filtros restringidos a la etapa y etiquetas combinadas",()=>{assert.match(ui,/campaignSuggestions.map\(suggestionContext\)/);assert.match(ui,/archiveGuides.map\(archiveContext\)/);assert.match(ui,/stageRows.map\(dispatchContext\)/);assert.match(ui,/matchesDispatchContext\(suggestionContext\(s\),tags,searchQuery\)/);assert.match(ui,/matchesDispatchContext\(archiveContext\(g\),tags,searchQuery\)/);assert.match(routes,/contexts\(r\).some\(c=>matchesDispatchContext/);});
test("no altera selección de preparación, creación de guías ni ruta",()=>{for(const token of ['generateBatch=async','generateSuggestion=async','setRouteOpen(true)','DeliveryRoutesModule','setBatchSelected','CreateDispatchModal'])assert.ok(ui.includes(token),token);});
test("búsqueda compacta y táctil",()=>{assert.match(css,/@media\(max-width:760px\)/);assert.match(css,/min-height:44px!important/);assert.match(layout,/import "\.\/dispatch-mobile-search\.css"/);assert.match(ui,/className="dispatchBuckets"/);assert.match(ui,/Instalaciones por preparar/);});

test("seguimiento anuncia ruta preparada sin iniciarla ni ampliar permisos",()=>{
 assert.match(ui,/statusFilter=\{\["Asignada"\]\} onPrepared=\{\(\)=>changeStage\("En tránsito"\)\}/);
 assert.match(ui,/statusFilter=\{\["Preparada","En tránsito","Parcialmente entregada"\]\}/);
 assert.match(routes,/r.status==="Preparada"\?"Pendiente de salida":r.status/);
 assert.match(routes,/r.status==="Preparada"&&deliveryTask&&<button/);
 assert.match(routes,/if\(prepInFlight\.current\|\|!prepReviewed\|\|prepConfirmation!==route\.id\)return;/);
 assert.match(routes,/await confirmRoutePrepared\(route\.id\);[\s\S]*?await loadRoutes\(true\);[\s\S]*?router.refresh\(\);onPrepared\?\.\(\)/);
 assert.doesNotMatch(routes.slice(routes.indexOf("const saveRoutePreparation"),routes.indexOf("let visible=")),/startDeliveryRoute\(/);
});

test("Preparación ofrece comunas del contexto filtrado y no de toda la base",()=>{
 assert.match(ui,/campaignSuggestions=suggestions.filter\(s=>s.campaign_id===preparationCampaign\)/);
 assert.match(ui,/prepContextTags=tags.filter\(t=>t.kind!=="city"\)/);
 assert.match(ui,/scopedSuggestions=campaignSuggestions.filter\(s=>matchesDispatchContext\(suggestionContext\(s\),prepContextTags,searchQuery\)\)/);
 assert.match(ui,/communeOptions=isPreparation\?communesOf\(scopedSuggestions.flatMap/);
});

test("Gerencia puede confirmar desde el formulario sin quedar bloqueada por la acción",()=>{
 const actions=read("src/app/dispatch-actions.ts");
 const start=actions.indexOf("export async function registerDeliveryWithEmail");
 const end=actions.indexOf("export async function createComplementaryDispatch",start);
 const registration=actions.slice(start,end);
 assert.match(registration,/ctx\(\["Admin Total","Admin","Bodega","Supervisora","Gerencia"\]\)/);
 assert.match(registration,/supabase\.rpc\("register_dispatch_delivery_v2"/);
 assert.doesNotMatch(actions.slice(end),/ctx\(\[[^\]]*"Gerencia"/);
});
test("Gerencia no puede registrar guías fuera de su ruta activa",()=>{
 const sql=read("supabase/migrations/20261209162000_allow_assigned_gerencia_delivery.sql");
 assert.match(sql,/where id=u and active/);
 assert.match(sql,/v_role not in \('Admin Total','Admin','Bodega','Supervisora','Gerencia'\)/);
 assert.match(sql,/x\.dispatch_id=p_dispatch_id and r\.status in \('En tránsito','Parcialmente entregada'\) and \(r\.delivery_assignee_id=u or v_role in \('Admin Total','Admin','Bodega'\)\)/);
 assert.match(sql,/v_d\.status<>'En tránsito'/);
 assert.match(sql,/v_qty>v_required/);
});

test("resumen de campaña tiene fila propia, nombre ancho y apertura intacta",()=>{
 const prep=read("src/app/batch-preparation.css");
 assert.match(ui,/preparationGroups\.map\(g=><article key=\{g\.id\} className="campaignPreparationRow"/);
 assert.doesNotMatch(ui,/preparationGroups\.map\(g=><article key=\{g\.id\} className="dispatchSuggestionRow"/);
 assert.match(prep,/\.campaignPreparationRow\{display:grid;grid-template-columns:minmax\(150px,2fr\)/);
 assert.match(prep,/\.campaignPreparationName\{grid-column:1\/-1\}/);
 assert.match(ui,/onClick=\{\(\)=>openPreparationCampaign\(g\.id\)\}/);
 assert.match(ui,/campaignSuggestions=suggestions\.filter\(s=>s\.campaign_id===preparationCampaign\)/);
 assert.match(ui,/suggestionRows\.map\(s=>/);
});

test("confirmación directa explica que no requiere firma digital ni ruta",()=>{
 assert.match(ui,/DIRECT_CAMPAIGN_GUIDES\?"¿Desea generar todas las guías de esta campaña sin firma digital\?"/);
 assert.match(ui,/Sin asignar ruta\. Se imprimen para firma manuscrita y digitalización posterior\./);
 assert.match(ui,/onClick=\{\(\)=>confirm\(prepared,audit,shortfall\)\}/);
});
