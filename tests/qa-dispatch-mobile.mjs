import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ui=read("src/components/modules/DispatchDeliveryModule.tsx"),css=read("src/app/dispatch-mobile-search.css"),layout=read("src/app/layout.tsx"),search=read("src/components/modules/DispatchContextSearch.tsx"),routes=read("src/components/modules/DeliveryRoutesModule.tsx");
test("móvil y escritorio comparten búsqueda contextual sin desplegables de campañas",()=>{assert.match(ui,/<DispatchContextSearch records=\{searchRecords\}/);assert.doesNotMatch(ui,/aria-label="Seleccionar campaña"|aria-label="Seleccionar cliente"/);assert.match(search,/role="combobox"/);assert.match(search,/role="listbox"/);assert.match(search,/ArrowDown/);assert.match(search,/Quitar /);});
test("filtros restringidos a la etapa y etiquetas combinadas",()=>{assert.match(ui,/suggestions.map\(suggestionContext\)/);assert.match(ui,/archiveGuides.map\(archiveContext\)/);assert.match(ui,/stageRows.map\(dispatchContext\)/);assert.match(ui,/matchesDispatchContext\(suggestionContext\(s\),tags,searchQuery\)/);assert.match(ui,/matchesDispatchContext\(archiveContext\(g\),tags,searchQuery\)/);assert.match(routes,/contexts\(r\).some\(c=>matchesDispatchContext/);});
test("no altera selección de preparación, creación de guías ni ruta",()=>{for(const token of ['generateBatch=async','generateSuggestion=async','setRouteOpen(true)','DeliveryRoutesModule','setBatchSelected','CreateDispatchModal'])assert.ok(ui.includes(token),token);});
test("búsqueda compacta y táctil",()=>{assert.match(css,/@media\(max-width:760px\)/);assert.match(css,/min-height:44px!important/);assert.match(layout,/import "\.\/dispatch-mobile-search\.css"/);assert.match(ui,/className="dispatchBuckets"/);assert.match(ui,/Instalaciones por preparar/);});

test("seguimiento anuncia ruta preparada sin iniciarla ni ampliar permisos",()=>{
 assert.match(ui,/statusFilter=\{\["Asignada"\]\} onPrepared=\{\(\)=>changeStage\("En tránsito"\)\}/);
 assert.match(ui,/statusFilter=\{\["Preparada","En tránsito","Parcialmente entregada"\]\}/);
 assert.match(routes,/r.status==="Preparada"\?"Pendiente de salida":r.status/);
 assert.match(routes,/r.status==="Preparada"&&deliveryTask&&<button/);
 assert.match(routes,/await confirmRoutePrepared\(r.id\);await loadRoutes\(\);router.refresh\(\);onPrepared\?\.\(\)/);
});

test("Preparación ofrece comunas del contexto filtrado y no de toda la base",()=>{
 assert.match(ui,/prepContextTags=tags.filter\(t=>t.kind!=="city"\)/);
 assert.match(ui,/scopedSuggestions=suggestions.filter\(s=>matchesDispatchContext\(suggestionContext\(s\),prepContextTags,searchQuery\)\)/);
 assert.match(ui,/communeOptions=isPreparation\?communesOf\(scopedSuggestions.flatMap/);
});

test("Gerencia puede confirmar desde el formulario sin quedar bloqueada por la acción",()=>{
 const actions=read("src/app/dispatch-actions.ts");
 const start=actions.indexOf("export async function registerDeliveryWithEmail");
 const end=actions.indexOf("export async function createComplementaryDispatch",start);
 const registration=actions.slice(start,end);
 assert.match(registration,/ctx\(\["Admin Total","Admin","Bodega","Supervisora","Gerencia"\]\)/);
 assert.match(registration,/supabase\.rpc\("register_dispatch_delivery_outbox_v1"/);
 assert.match(read("supabase/migrations/20261210213000_delivery_signed_outbox.sql"),/public\.register_dispatch_delivery_v2\(p_dispatch_id,p_lines/);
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

// Piloto móvil de Entregas (2026-12-10): etapas visibles, comunas compactas y acción junto a resultados.
const cssLF=css.replace(/\r\n/g,"\n");
const mobileBlock=cssLF.slice(cssLF.indexOf("@media(max-width:760px){\n .simpleApp .dispatchModule{"));
const mobileBuckets=mobileBlock.slice(0,mobileBlock.indexOf("\n}\n"));
test("móvil: seis etapas en orden fijo y dos columnas, sin desplazamiento lateral",()=>{
 assert.match(ui,/stages=\(canAssignRoutes\?\["Guías pendientes","Designar ruta","Preparar","En tránsito","Entregadas","Pendientes material"\]/);
 assert.match(mobileBuckets,/\.dispatchBuckets\{display:grid!important;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.doesNotMatch(mobileBuckets,/\.dispatchBuckets\{[^}]*(nowrap|overflow-x:auto|scroll-snap)/);
 assert.doesNotMatch(mobileBuckets,/\.dispatchBuckets button\{[^}]*white-space:nowrap/);
 assert.match(ui,/aria-pressed=\{active===name\}/);
 assert.match(ui,/stageCount\(name\)!==null&&<b>\{stageCount\(name\)\}<\/b>/);
});
test("móvil: comunas en filtro compacto; tablet y escritorio conservan los botones",()=>{
 assert.match(ui,/className="notice communeChips"/);
 assert.match(ui,/<CommuneFilter options=\{communeOptions\} selectedIds=\{selectedCommuneIds\} onToggle=\{toggleCommune\} onClear=\{clearCommunes\}\/>/);
 assert.match(cssLF,/^\.simpleApp \.dispatchModule \.communeFilterCompact\{display:none;/m);
 assert.match(mobileBuckets,/\.communeChips\{display:none!important\}/);
 assert.match(mobileBuckets,/\.communeFilterCompact\{display:grid\}/);
 for(const token of ['aria-expanded={open}','aria-label="Buscar comuna"','aria-pressed={pressed}','>Limpiar</button>','>Listo</button>','e.key==="Escape"','toggleRef.current?.focus()'])assert.ok(ui.includes(token),token);
});
test("comunas: la misma semántica de filtrado en ambas vistas",()=>{
 assert.match(ui,/toggleCommune=\(c:DispatchTag\)=>setTags\(old=>old\.some\(t=>t\.kind==="city"&&t\.id===c\.id\)\?old\.filter\(t=>t\.kind!=="city"\|\|t\.id!==c\.id\):\[\.\.\.old,c\]\)/);
 assert.match(ui,/clearCommunes=\(\)=>setTags\(old=>old\.filter\(t=>t\.kind!=="city"\)\)/);
 assert.match(ui,/onClick=\{\(\)=>toggleCommune\(c\)\}/);
 assert.match(ui,/const rows=stageRows\.filter\(d=>matchesDispatchContext\(dispatchContext\(d\),tags,searchQuery\)\)/);
});
test("Agregar paradas visibles vive junto a los resultados e indica la cantidad",()=>{
 const chips=ui.slice(ui.indexOf('className="notice communeChips"'),ui.indexOf("<CommuneFilter options"));
 assert.doesNotMatch(chips,/Agregar/);
 assert.match(ui,/addableRouteCount=visibleRouteIds\.filter\(id=>!selected\.includes\(id\)\)\.length/);
 assert.match(ui,/disabled=\{!addableRouteCount\} onClick=\{addVisibleRouteStops\}>\{addableRouteCount===1\?"Agregar 1 parada visible":`Agregar \$\{addableRouteCount\} paradas visibles`\}/);
 assert.match(ui,/Designar ruta \(\{selected\.length\}\)/);
});
