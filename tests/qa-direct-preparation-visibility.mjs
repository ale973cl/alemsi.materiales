import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/components/modules/DispatchDeliveryModule.tsx",import.meta.url),"utf8");
test("entrega directa y pasos visibles antes de generar",()=>{
 assert.match(source,/Entrega directa · sin asignar ruta/);
 assert.match(source,/1\. Imprimir consolidado/);
 assert.match(source,/2\. Confirmar preparación física/);
 assert.match(source,/3\. Elegir registro manual o digital/);
 assert.match(source,/Impresión de consolidado no disponible: no hay existencias/);
});
test("confirmar la última instalación ofrece emisión de guías y la pregunta queda en footer visible",()=>{
 assert.match(source,/suggestions\.every\(row=>row\.survey_id===s\.survey_id\|\|checked\[row\.survey_id\]\)\)\{setView\("materials"\);setIssueQuestion\(true\);\}/);
 assert.match(source,/<footer className="batchPrepFooter">.*Confirmar generación de guías.*<\/section>\}<\/footer>/);
 assert.match(source,/disabled=\{busy\|\|!allChecked\|\|!total\|\|overStock\|\|blockedSites\.length>0\}/);
});
test("dos modalidades explícitas sin formulario previo para manual",()=>{assert.match(source,/confirm\(prepared,audit,shortfall,"manual"\)/);assert.match(source,/confirm\(prepared,audit,shortfall,"digital"\)/);});
