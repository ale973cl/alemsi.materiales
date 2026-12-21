import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const get=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const ui=get("src/components/OperationalApp.tsx"),inv=get("src/components/modules/InventoryModule.tsx"),page=get("src/app/page.tsx"),materials=get("src/components/modules/MaterialsCatalogModule.tsx");
test("Bodega incorpora Maestro de materiales y preserva la preparación",()=>{
 assert.match(ui,/\["maestro","Maestro de materiales"\]/);
 assert.match(ui,/tab==="maestro"/);
 assert.match(ui,/tab==="inventario"&&<InventoryModule/);
 assert.match(ui,/tab==="preparacion"/);
});
test("Inventario muestra botón y conserva conteo y Kardex",()=>{
 assert.match(inv,/Administrar maestro de materiales/);
 assert.match(inv,/onClick=\{onOpenMaterials\}/);
 assert.match(inv,/<InventoryCountTasks/);
 assert.match(inv,/loadKardex/);
});
test("Acceso restringido por rol sin exponer editor",()=>{
 assert.match(ui,/\["Admin Total","Gerencia","Admin"\]\.includes\(profile\.role\)/);
 assert.match(ui,/id!=="maestro"&&id!=="matriz"/);
 assert.match(ui,/\["finanzas","presupuesto","vencimientos"\]\.includes\(id\)\?canViewFinance/);
 assert.match(ui,/const canViewFinance=canManageMaterials\|\|profile\.role==="Finanzas"/);
 assert.match(ui,/\|\|canManageMaterials/);
 assert.match(ui,/canManageMaterials\?<MaterialsCatalogModule/);
 assert.match(page,/view==="maestro"&&\["Admin Total","Gerencia","Admin"\]/);
});
test("Se reutiliza el maestro completo y carga de catálogo",()=>{
 assert.match(ui,/MaterialsCatalogModule rows=\{masterMaterialCatalog/);
 assert.match(page,/if\(view==="maestro"/);
 for(const v of ["createMaterialConfigured","updateMaterialConfiguration","updateMaterialNetPrice","importMaterialMasterCsv"])assert.ok(materials.includes(v),v);
});

const compactCss=get("src/app/catalog-compact.css");
test("maestro usa autocompletado contextual por producto, código, familia y proveedor",()=>{assert.match(materials,/<DispatchContextSearch records=\{records\}/);assert.match(materials,/matchesDispatchContext\(x.context,tags,query\)/);for(const k of ["material","family","supplier"])assert.ok(materials.includes('facet("'+k+'"'));assert.doesNotMatch(materials,/className="catalogFilters"/);});
test("maestro compacto conserva acciones y evita tabla horizontal",()=>{assert.match(materials,/filtered.slice\(activePage\*pageSize/);assert.match(materials,/catalogRowActions/);assert.match(materials,/openConfig\(r.id!\)/);assert.match(materials,/setScreen\("price"\)/);assert.doesNotMatch(materials,/<table/);assert.match(compactCss,/@media\(max-width:900px\)/);assert.match(compactCss,/grid-template-columns:minmax\(0,1fr\)/);});


import ts from "typescript";
const js=ts.transpileModule(get("src/app/inventory-actions.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
test("ajuste directo bloqueado; el entorno elige un único RPC de toma",async()=>{
 for(const [flag,rpc] of [[undefined,"inventory_count_task_v1"],["1","inventory_count_task_v2"]]){
  const calls=[], db={auth:{getUser:async()=>({data:{user:{id:"qa"}}})},rpc:async(...args)=>{calls.push(args);return {data:{ok:true},error:null}}};
  const mod={exports:{}};new Function("require","module","exports","process",js)(n=>n==="next/cache"?{revalidatePath(){}}:{createClient:async()=>db},mod,mod.exports,{env:{ALEMSI_INVENTORY_COUNT_V2:flag}});
  assert.equal((await mod.exports.registerInventoryCount(new FormData())).ok,false);assert.equal(calls.length,0);
  assert.equal((await mod.exports.inventoryCountTask("submit",{id:"qa"})).ok,true);assert.equal(calls[0][0],rpc);
  assert.equal((await mod.exports.inventoryCountTask("invalid")).ok,false);assert.equal(calls.length,1);
  assert.equal((await mod.exports.inventoryCountTask("start",{id:"qa"})).ok,flag==="1");
  assert.equal(calls.length,flag==="1"?2:1);
 }
});
test("toma masiva, teclado numérico, informe completo e historial bajo demanda",()=>{const c=get("src/components/modules/InventoryCountTasks.tsx");assert.match(c,/inputMode="numeric" enterKeyHint="next"/);assert.match(c,/Guardar avance/);assert.match(c,/Enviar a Gerencia/);assert.match(c,/Generar clave/);assert.match(c,/countPrintReport/);assert.match(inv,/movementDescription\(x\)/);assert.match(inv,/if\(selectedId\)void loadKardex\(selectedId\)/);});
