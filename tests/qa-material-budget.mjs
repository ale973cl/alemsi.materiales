import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const p=read("src/app/page.tsx"),ui=read("src/components/OperationalApp.tsx"),engine=read("src/lib/material-budget-report.ts"),module=read("src/components/modules/MaterialBudgetModule.tsx");
test("gasto documental solo de facturas recepcionadas con enlace a contrato",()=>{
 assert.match(p,/\.eq\("inventory_posted",true\)/);
 for(const name of ["receipt_lines","purchase_order_lines","supply_lines","supply_runs"])assert.match(p,new RegExp('from\\("'+name+'"\\)'));
 assert.match(engine,/po\?supplyLines/);
 assert.match(engine,/contractIds\.has\(contractId\)/);
});
test("no se inventa gasto ni periodicidad",()=>{
 assert.match(module,/Presupuesto configurado \(período sin verificar\)/);
 assert.doesNotMatch(module,/materialBudgetClarification|report\.errors\.join/);
 assert.match(module,/Compras sin atribución contractual/);
 assert.match(engine,/unattributedNet/);
 assert.doesNotMatch(engine,/current_net_price/);
});
test("filtros y accesos autorizados, sin cifras incompletas",()=>{
 for(const key of ["Cliente","Contrato","Período de factura"])assert.match(module,new RegExp(key));
 assert.match(p,/sources\.some\(r=>\(r\.data\|\|\[\]\)\.length>1000\)/);
 assert.match(ui,/canViewFinance\?<FinancePurchaseRegister role=\{profile\.role\} readOnly/);
 assert.match(ui,/\["presupuesto","Facturas de compra"\]/);
});

test("Finanzas se separa de Abastecimiento y conserva compras documentadas",()=>{assert.match(ui,/\["finanzas","Finanzas"\]/);assert.match(ui,/\["finanzas","Consumo por campaña"\]/);assert.match(ui,/\["compraDirecta","Compra directa"\]/);assert.match(ui,/tab==="vencimientos"/);});

test("finanzas muestra etiquetas operativas sin mensajes técnicos extensos",()=>{const finance=read("src/components/modules/CampaignFinanceModule.tsx"),credits=read("src/components/AcSupplierCredits.tsx");assert.doesNotMatch(finance,/className="financeNotice"/);assert.match(finance,/Entregado valorizado a precio vigente/);assert.match(finance,/Saldo disponible proyectado/);assert.match(credits,/Registro de pagos no disponible/);assert.doesNotMatch(credits,/setMessage\(data\.reason/);});

test("Finanzas consulta documento, recepción y responsable sin volver a cargar inventario",()=>{const x=read("src/components/modules/FinancePurchaseRegister.tsx");assert.match(x,/readOnly=false/);assert.match(x,/!readOnly&&\["Admin Total","Gerencia","Finanzas"\]/);assert.match(x,/Ver factura original/);assert.match(x,/received_by_name/);assert.match(x,/received_at/);});
