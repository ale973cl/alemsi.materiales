import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const view=src("src/components/modules/ClientsMasterView.tsx");
const contract=src("src/components/modules/ClientInstallationsModule.tsx");
const actions=src("src/app/client-structure-actions.ts");
test("edita cliente y centro en la misma ficha",()=>{assert.doesNotMatch(view,/if\(selected&&editIdentity\)return/);assert.match(view,/editIdentity&&<form action=\{saveIdentity\}[^\n]*CenterField centers=\{centers\} client=\{selected\}/);});
test("nombre y monto se guardan en la misma actualización con los permisos existentes",()=>{assert.match(contract,/Guardar contrato/);assert.doesNotMatch(contract,/Guardar (nombre|monto)/);const fn=actions.split("export async function saveContractDetails")[1];assert.match(fn,/await ctx\(\)/);assert.equal((fn.match(/\.update\(/g)||[]).length,1);assert.match(fn,/name,\.\.\.\(netBudget===undefined\?\{\}:\{net_budget:netBudget\}\)/);});
test("la matriz abre la sede elegida sin definir una periodicidad global",()=>{assert.match(contract,/enterInstallation\(owner!\.legal_name,contract!,item,"data"\)/);assert.match(contract,/section==="materials"\)void openContractProfile\(owner,contract,item\.id\)/);assert.match(contract,/setMatrixSiteId\(initialInstallationId\)/);assert.match(contract,/Periodicidad de \{matrixSite\.name\}/);});

test("los tres controles pertenecen a la ficha de la sede, no al listado",()=>{
 const list=contract.split('className="contractInstallationList"')[1].split("</section>")[0];
 assert.match(list,/Abrir instalación/);
 assert.doesNotMatch(list,/Datos de la instalación|Historial y excepciones|Materiales y periodicidad/);
 assert.match(contract,/aria-label="Secciones de la instalación"/);
 assert.match(contract,/\["data","Datos de la instalación"\],\["materials","Materiales y periodicidad"\],\["history","Historial y excepciones"\]/);
});

test("una sede abierta no muestra navegación a otras instalaciones ni salta a ellas con Enter",()=>{
 assert.match(contract,/\{!installationWorkspace&&<div className="matrixSiteNav"/);
 assert.match(contract,/isInstallation&&!installationWorkspace&&<div/);
 assert.match(contract,/moveMatrixSite\(installationWorkspace\?undefined:next\?\.id\)/);
 assert.match(contract,/if\(next&&!installationWorkspace\)void navigateInstallation/);
});
