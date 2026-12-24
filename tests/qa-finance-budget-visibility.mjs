import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {stripTypeScriptTypes} from "node:module";
const source=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const budget=source("src/components/modules/ClientInstallationsModule.tsx");
const code=budget.slice(budget.indexOf("function projectedMonthlyBudget"),budget.indexOf("const sameIds"));
const {projectedMonthlyBudget}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(code+"\nexport {projectedMonthlyBudget};")).toString("base64"));
test("mismo valor configurado no suma de nuevo la instalación",()=>assert.deepEqual(projectedMonthlyBudget(8000,4000,30000),{total:12000,remaining:18000}));
test("editar la instalación reemplaza su costo y mantiene el resto",()=>assert.deepEqual(projectedMonthlyBudget(10000,4000,30000),{total:14000,remaining:16000}));
test("desconocido y exceso se preservan",()=>{assert.deepEqual(projectedMonthlyBudget(null,4000,30000),{total:null,remaining:null});assert.deepEqual(projectedMonthlyBudget(28000,4000,30000),{total:32000,remaining:-2000});});
test("cuatro indicadores, acumulado configurado y comparación solo al cambiar",()=>{assert.match(budget,/editorContractChanged\?"Acumulado mensual al guardar":"Acumulado mensual configurado"/);assert.match(budget,/matrixContractChanged\?"Acumulado mensual al guardar":"Acumulado mensual configurado"/);assert.match(budget,/Incluido en el acumulado del contrato/);assert.doesNotMatch(budget,/Proyección mensual · contrato/);});
const finance=source("src/components/AcSupplierCredits.tsx"),css=source("src/app/ac-economic.css");
test("vencimientos conserva todos los datos y ofrece filtro y paginación",()=>{assert.match(finance,/visibleRows\.map/);assert.match(finance,/pageSize=8/);assert.match(finance,/Filtrar vencimientos/);assert.match(finance,/Saldo \{money\(r\.outstandingCLP\)\}/);assert.match(finance,/Abonado \{money\(r\.paidCLP\)\}/);assert.match(finance,/Acreditar pago/);});
test("filas de vencimiento tienen altura intrínseca, no se enciman y móvil queda en una columna",()=>{assert.match(css,/\.simpleApp \.acSupplierCredits \.acCreditList>button\{[^}]*height:auto!important[^}]*max-height:none!important[^}]*flex-shrink:0[^}]*overflow:visible!important/);assert.match(css,/\.simpleApp \.acSupplierCredits \.acCreditList\{display:flex;flex-direction:column;gap:7px;max-height:none/);assert.match(css,/@media\(max-width:600px\)\{\s*\.simpleApp \.acSupplierCredits \.acCreditList>button\{grid-template-columns:minmax\(0,1fr\)!important/);});

test("ficha exterior lee la misma matriz, muestra saldo y valor por instalación sin editar",()=>{
 assert.match(budget,/loadContractMaterialMatrix\(contractId\)\.then/);
 assert.match(budget,/matrixMonthlyNet\(data\.materials,data\.quantitiesByMaterial,data\.periodsByMaterial,\(\)=>true\)/);
 assert.match(budget,/Saldo mensual disponible para configurar/);
 assert.match(budget,/Costo mensual configurado/);
 assert.match(budget,/monthlyCup-configuredNet/);
});