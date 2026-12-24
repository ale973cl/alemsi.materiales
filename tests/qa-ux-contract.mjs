import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const dispatch=source("src/components/modules/DispatchDeliveryModule.tsx");
const printed=source("src/lib/print-batch-consolidated.ts");
const css=source("src/app/purchase-order-document.css");
const operational=source("src/app/operational-compact.css");
const po=source("src/app/ordenes-compra/[id]/page.tsx");

test("tanda agrupa instalaciones de una sola campaña sin restringir clientes",()=>{
 assert.match(dispatch,/Confirmar preparación de la campaña/);
 assert.match(dispatch,/setChecked\(Object\.fromEntries\(suggestions\.map/);
 assert.match(dispatch,/s\.campaign_id!==preparationCampaign/);
 assert.match(dispatch,/s\.campaign_id===preparationCampaign/);
 assert.match(dispatch,/Volver a campañas/);
 assert.doesNotMatch(dispatch,/disabled=\{busy\|\|!allChecked\|\|!sameClient/);
 assert.match(dispatch,/setBatchSelected\(campaignSuggestions.map/);assert.match(dispatch,/¿Desea generar todas las guías de esta campaña\?/);assert.match(dispatch,/Sí, generar todas las guías/);
});
test("una guía por instalación conserva cliente y campaña y evita guías vacías",()=>{
 assert.match(dispatch,/eligible=batchRows\.filter/);
 assert.match(dispatch,/for\(const s of eligible\)/);
 assert.match(dispatch,/client:s\.client_name,campaign:s\.campaign_name/);
 assert.match(dispatch,/createCampaignDispatch\(\{surveyId:s\.survey_id,preparedLines:/);
 assert.match(dispatch,/no se pueden generar guías vacías/);
});
test("consolidado multicliente identifica origen por columna",()=>{
 assert.match(printed,/new Set\(chosen\.map\(s=>s\.client_name\)\)/);
 assert.match(printed,/installations\.filter\(s=>s\.lines\.some\(l=>value\(s\.survey_id,l\.material_id\)>0\)\)/);
 assert.match(printed,/materialsInPage\.filter\(\(\[id\]\)=>group\.some\(s=>value\(s\.survey_id,id\)>0\)\)/);
 assert.match(printed,/safe\(s\.client_name\).*safe\(s\.campaign_name\)/);
});
test("OC conserva tabla original también en móvil y A4 de impresión",()=>{
 assert.match(po,/className="poTableScroll"/);
 assert.match(css,/@media screen and \(max-width:760px\)/);
 assert.match(css,/\.poDoc thead\{display:table-header-group!important\}/);
 assert.match(css,/@page\{size:A4 portrait/);
 assert.doesNotMatch(css,/\.poDoc tbody\{display:grid!important/);
});
test("acciones críticas cumplen objetivo táctil mínimo en móviles",()=>{
 assert.match(operational,/@media \(pointer:coarse\)/);
 assert.match(operational,/\.simpleApp \.compactTabs button.*min-height:44px!important/);
 assert.match(operational,/\.simpleApp \.dispatchSuggestionRow button.*min-height:44px!important/);
});

const planningApp=source("src/components/OperationalApp.tsx");
const planningPage=source("src/app/page.tsx");
const planningMatrix=source("src/components/modules/ClientInstallationsModule.tsx");
test("planificación nativa reutiliza la matriz con permisos y carga de contratos activos",()=>{
 assert.match(planningApp,/tab==="matriz"&&\(canManageMaterials\?<ClientInstallationsModule/);
 assert.match(planningPage,/view==="matriz"&&\["Admin Total","Gerencia","Admin"\]/);
 assert.match(planningMatrix,/const data=await loadContractMaterialMatrix\(contract.id\)/);
});
test("guardado de matriz valida el lote y evita reintentos ciegos tras un error parcial",()=>{
 assert.match(planningMatrix,/pending.some\(row=>row.changes.some/);
 assert.match(planningMatrix,/await saveContractMatrixQuantities/);
 assert.match(planningMatrix,/setMatrixNeedsReload\(true\)/);
 assert.match(planningMatrix,/Recargar y verificar matriz/);
});

const integratedCss=source("src/app/integrated-planning.css");
test("matriz mensual con paginación conserva vigencias anteriores hasta revisar",()=>{assert.match(planningMatrix,/matrixCompactList/);assert.match(planningMatrix,/Máximo mensual autorizado/);assert.match(planningMatrix,/periodMonths:Number\(value\)>0/);assert.match(planningMatrix,/Definir base mensual/);assert.match(planningMatrix,/Neto mensual/);assert.match(planningMatrix,/matrixEconomics/);assert.match(planningMatrix,/Acumulado mensual configurado/);assert.doesNotMatch(planningMatrix,/Máximo y meses/);assert.doesNotMatch(planningMatrix,/minWidth:Math\.max\(900/);assert.match(integratedCss,/@media\(max-width:760px\)/);});

const batchCss=source("src/app/batch-preparation.css");
test("preparación de tanda dedicada, sin modal ni desplazamientos internos",()=>{const batch=dispatch.slice(dispatch.indexOf("function BatchPreparationWorkspace"),dispatch.indexOf("function ComplementaryDispatchModal"));assert.match(dispatch,/if\(batchOpen\)return <section className="panel dispatchModule batchPreparationWorkspace"/);assert.doesNotMatch(batch,/createPortal|modalBg|overflowX|overflowY|<table/);assert.match(batch,/batchSiteRow/);assert.match(batch,/batchSiteActions/);assert.match(batch,/s\.client_name.*s\.contract_name.*s\.campaign_name/);assert.match(batch,/matching\.slice\(sp\*pageSize/);assert.match(batch,/confirm\(prepared,audit,shortfall\)/);assert.match(batch,/busy\|\|!allChecked\|\|!total\|\|overStock/);assert.match(batch,/buildPreparationConsolidated\(suggestions,prepared\)/);assert.match(batch,/srcDoc=\{printPreview\}/);assert.doesNotMatch(batch,/Habilita las ventanas emergentes/);});
test("preparación móvil adapta acciones sin columnas fuera de pantalla",()=>{assert.match(batchCss,/@media\(max-width:760px\)/);assert.match(batchCss,/batchSiteActions\{grid-column:1\/-1;display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);assert.match(batchCss,/min-height:44px!important/);assert.match(batchCss,/batchPrepFooter\{position:sticky/);});

const supplyUI=source("src/components/modules/ConsolidatedSupplyModule.tsx"),supplyCss=source("src/app/supply-workspace.css");
test("abastecimiento presenta campañas antes de controles y conserva generación por proveedor",()=>{const need=supplyUI.slice(supplyUI.indexOf('{view==="need"&&<div className="supplyWorkspace">'),supplyUI.indexOf('{view==="new"&&'));assert.match(need,/!campaignId\?<>/);assert.match(need,/campaignMatches\.slice/);assert.match(need,/<DispatchContextSearch/);assert.match(need,/selectedRows\.length>0&&/);assert.match(need,/onClick=\{createFromNeed\}/);assert.doesNotMatch(need,/overflow:|<table/);assert.match(supplyUI,/await createPurchaseOrderFromConsolidated\(fd\)/);});
test("abastecimiento compacto con detalle por producto y paginación móvil",()=>{assert.match(supplyUI,/visibleMaterials\.slice\(mp\*10/);assert.match(supplyUI,/open&&<div className="supplyEdit"/);assert.match(supplyCss,/@media\(max-width:760px\)/);assert.match(supplyCss,/supplyRowActions\{grid-column:1\/-1/);assert.match(supplyCss,/min-height:44px!important/);});

test("selección consecutiva de materiales conserva búsqueda y evita duplicados",()=>{const add=planningMatrix.slice(planningMatrix.indexOf("function addMaterial("),planningMatrix.indexOf("const [matrixNeedsReload"));assert.doesNotMatch(add,/setProfileSearch\(|setAddMode\(/);assert.match(add,/assignedMaterialIds\.has\(m.id\)/);assert.match(add,/c\.some\(x=>x.id===m.id\)\?c:/);assert.match(planningMatrix,/candidateMaterials\.slice\(activeCatalogPage\*8/);assert.match(planningMatrix,/added\?"✓ Agregado":"Agregar"/);assert.match(planningMatrix,/Terminar selección/);});

test("configuración general se guarda incluso sin cantidades y Enter guarda antes de cambiar instalación",()=>{assert.match(planningMatrix,/data-max-cell inputMode="decimal" enterKeyHint="next" onKeyDown/);assert.match(planningMatrix,/e.key!=="Enter"/);assert.match(planningMatrix,/nodes\[i\+1\]\.focus\(\)/);assert.match(planningMatrix,/const ok=await saveMatrixRows\(profileMaterials\);if\(ok&&nextId\)/);assert.match(planningMatrix,/row.changes.length\|\|row.registerGeneral/);const server=source("src/app/material-profile-actions.ts");assert.match(server,/p_installation_id:null,p_material_id:input.material_id,p_assigned:true,p_authorized_qty:0/);assert.match(server,/generalMaterialIds/);});

test("búsqueda de instalación no cambia destino hasta guardar y elegir explícitamente",()=>{assert.match(planningMatrix,/const matrixSite=sites.find\(i=>i.id===matrixSiteId\)/);assert.doesNotMatch(planningMatrix,/visibleInstallations\[0\]/);assert.match(planningMatrix,/matrixMaterialVisible\(m.id,matrixSiteId/);assert.match(planningMatrix,/return <section ref=\{quantityScope\} className="panel clientCore materialProfilePage materialProfileEditor"/);assert.doesNotMatch(planningMatrix,/Sin búsqueda\./);assert.match(planningMatrix,/profileAdvanced/);});

test("recuperar selección anterior no crea una campaña ni incluye sedes ocupadas",()=>{const c=source("src/components/modules/CampaignsModule.tsx");assert.match(c,/Recuperar selección anterior/);assert.match(c,/previousEligible=previousSiteIds\.filter/);assert.match(c,/!occupied\.has\(id\)/);assert.match(c,/copyPreviousSelection=\(\)=>\{setSelectedInstallationIds/);});

test("guía manual usa un botón y separa el borrador del despacho definitivo",()=>{
 const action=source("src/app/actions.ts");
 const sql=source("supabase/setup/manual-dispatch-budget-requests.sql");
 assert.match(source("src/components/modules/ExtraordinaryDispatchWorkspace.tsx"),/Solicitar autorización/);
 assert.match(source("src/components/modules/ExtraordinaryDispatchWorkspace.tsx"),/No se ha emitido guía ni descontado inventario/);
 assert.match(action,/instanceof ManualBudgetApprovalRequired/);
 assert.match(action,/request_manual_dispatch_budget_v1/);
 assert.match(sql,/approved_lines/);
 assert.match(sql,/requested_by<>u/);
 assert.doesNotMatch(sql,/insert into public\.(dispatches|dispatch_lines|inventory_movements)/i);
});

test("editor de materiales tiene navegación y no arrastra ficha principal",()=>{const page=source("src/components/modules/ClientInstallationsModule.tsx");const css=source("src/app/material-profile-standardization.css");assert.match(page,/aria-label="Ubicación actual"/);assert.match(page,/Motivo del cambio/);assert.match(page,/Consultar cambios/);assert.match(page,/requiresMaximumReason\(r\)/);assert.doesNotMatch(page,/Historial y configuración/);assert.match(css,/clientFocusedMaster:has\(\.materialProfileEditor\)>\.clientIdentitySummary\{display:none!important\}/);assert.match(css,/data-budget-tone="exceeded"/);});

test("contrato, responsables y consulta de entregas usan vistas dedicadas sin botones contradictorios",()=>{const c=source("src/components/modules/ClientInstallationsModule.tsx");const css=source("src/app/material-profile-standardization.css");assert.match(c,/deliveryHistoryContractId===contract.id\)return <section className="panel clientCore contractTaskPage"/);assert.match(c,/officeTab===contract.id\)return <section className="panel clientCore contractTaskPage"/);assert.doesNotMatch(c,/Volver a instalaciones/);assert.match(c,/contractPath\("Consultar entregas"\)/);assert.match(css,/contractTaskPage\)>\.clientIdentitySummary/);});

test("campañas cerradas salen de necesidades, enlace directo y generación de compras",()=>{const mod=source("src/components/modules/ConsolidatedSupplyModule.tsx");const api=source("src/app/api/supply/balance/route.ts");const action=source("src/app/supply-actions.ts");assert.match(mod,/s\.campaigns\?\.status!=="Abierta"/);assert.match(mod,/campaignOptions\.some\(c=>c\.id===campaignId\)/);assert.match(api,/campaign.status!=="Abierta"/);assert.match(action,/campaign.status!=="Abierta"/);});
