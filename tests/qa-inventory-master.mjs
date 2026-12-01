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
 assert.match(inv,/registerInventoryCount/);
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
const actionSource=get("src/app/inventory-actions.ts");
const actionJs=ts.transpileModule(actionSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function countFixture({role="Bodega",stock=[5,-2],readError=null,insertError=null}={}){
 const writes=[];let invalidations=0;
 const supabase={auth:{getUser:async()=>({data:{user:{id:"qa-user"}},error:null})},from(table){
  if(table==="user_profiles")return {select:()=>({eq:()=>({single:async()=>({data:{active:true,role,full_name:"QA"},error:null})})})};
  if(table==="inventory_movements")return {select:()=>({eq:async()=>({data:stock.map(signed_quantity=>({signed_quantity})),error:readError})}),insert:(data)=>{writes.push({table,data});return {select:()=>({single:async()=>({data:{id:"qa-movement"},error:insertError})})}}};
  if(table==="activity_log")return {insert:async data=>{writes.push({table,data});return {error:null}}};
  throw Error("Unexpected table "+table);
 }};
 const mod={exports:{}};
 new Function("require","module","exports",actionJs)(name=>name==="next/cache"?{revalidatePath:()=>{invalidations++}}:name==="@/lib/supabase/server"?{createClient:async()=>supabase}:(()=>{throw Error(name)})(),mod,mod.exports);
 const run=async(physical,reason)=>{const fd=new FormData();fd.set("material_id","qa-material");if(physical!==null)fd.set("physical_qty",physical);fd.set("reason",reason);return mod.exports.registerInventoryCount(fd)};
 return {run,writes,invalidations:()=>invalidations};
}
test("conteo rechaza motivo corto con respuesta legible y sin escrituras",async()=>{
 for(const reason of ["","aa","  abc  ","1234"]){const f=countFixture();assert.deepEqual(await f.run("4",reason),{ok:false,error:"El motivo del ajuste debe tener al menos 5 caracteres."});assert.equal(f.writes.length,0)}
});
test("conteo de 3 a 4 crea ajuste +1 y auditoría en fixture",async()=>{
 const f=countFixture();assert.deepEqual(await f.run("4","Conteo de bodega"),{ok:true,system:3,physical:4,difference:1});assert.equal(f.writes.length,2);assert.equal(f.writes[0].data.signed_quantity,1);assert.equal(f.writes[1].data.new_data.diferencia,1);assert.equal(f.invalidations(),1);
});
test("conteo vacío, negativo o ausente no se convierte en ajuste a cero",async()=>{
 for(const n of [""," ","-1","NaN",null]){const f=countFixture();assert.equal((await f.run(n,"Conteo válido")).ok,false);assert.equal(f.writes.length,0)}
});
test("conteo sin diferencia y perfil no autorizado no escriben",async()=>{
 const f=countFixture();assert.deepEqual(await f.run("3","Conteo válido"),{ok:true,system:3,physical:3,difference:0});assert.equal(f.writes.length,0);
 const denied=countFixture({role:"Supervisora"});assert.equal((await denied.run("4","Conteo válido")).ok,false);assert.equal(denied.writes.length,0);
});
test("interfaz valida mínimo antes de invocar servidor y consume errores estructurados",()=>{
 assert.match(inv,/reason\.trim\(\)\.length<5/);assert.match(inv,/if\(!r\.ok\)\{setMessage\(r\.error\);return\}/);assert.match(inv,/countInFlight\.current=false/);assert.match(inv,/minLength=\{5\}/);assert.doesNotMatch(inv,/setMessage\(e\.message\|\|"No se pudo registrar el conteo"\)/);
});

test("conteo fraccionario se rechaza y saldo fraccionario previo requiere conciliación",async()=>{const f=countFixture();assert.equal((await f.run("2.5","Conteo válido")).ok,false);assert.equal(f.writes.length,0);const old=countFixture({stock:[3.5]});assert.equal((await old.run("4","Conteo válido")).ok,false);assert.equal(old.writes.length,0);});
