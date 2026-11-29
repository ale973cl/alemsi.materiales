import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("buscador compartido tiene accesibilidad y tags removibles",()=>{
 const code=src("src/components/SearchTags.tsx");
 assert.match(code,/role="combobox"/);assert.match(code,/role="listbox"/);assert.match(code,/aria-label=\{"Quitar "/);assert.match(code,/normalize\("NFD"\)/);
 assert.match(code,/onChange\(value\.filter\(x=>x!==id\)\)/);
});
test("cliente y contrato auto completan con relaciones de origen",()=>{
 const p=src("src/app/simple/page.tsx"),u=src("src/components/SimpleMaterialWorkspace.tsx");
 assert.match(p,/legal_name,rut,contracts/);assert.match(u,/<SearchTags label="Cliente"/);assert.match(u,/<SearchTags label="Contrato"/);
 assert.match(u,/groups\.find\(c=>c\.id===id\)\?\.contracts\[0\]\?\.id/);
 assert.match(u,/supplier_code/);
});
test("selección de instalaciones cruza matriz, planificación e histórico",()=>{
 const u=src("src/components/SimpleMaterialWorkspace.tsx");
 assert.match(u,/const displayedSites=useMemo/);assert.match(u,/installations=\{displayedSites\}/);
 assert.match(u,/archive=\(workspace\?\.guides\|\|\[\]\)\.filter/);assert.match(u,/Filtrar por instalaciones/);
 assert.match(u,/displayedSites\.map/);
});
test("consolidado comparte inventario, campaña y demanda por levantamiento o matriz",()=>{
 const p=src("src/components/SimplePlanningFlow.tsx");
 const api=src("src/app/api/inventory/context/route.ts");
 assert.match(p,/compileCampaignNeeds/);assert.match(p,/selectedCampaign/);assert.match(p,/selectedSites/);
 assert.match(p,/api\/inventory\/context/);assert.match(api,/reserved/);
 assert.match(p,/Con levantamiento/);assert.match(p,/Sin levantamiento/);
});
test("operaciones de escritura permanecen bloqueadas sin base aislada",()=>{
 const s=src("src/app/simple/actions.ts");
 assert.match(s,/ALEMSI_SIMPLE_TEST_DB/);assert.match(s,/VERCEL_ENV!=="production"/);
 assert.match(s,/if\(!writable\(\)\)/);
});
