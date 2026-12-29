import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildBudgetReport} from "../src/lib/material-budget-report.ts";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const p=read("src/app/page.tsx"),ui=read("src/components/OperationalApp.tsx"),engine=read("src/lib/material-budget-report.ts"),module=read("src/components/modules/MaterialBudgetModule.tsx");
test("gasto documental solo de facturas recepcionadas con enlace a contrato",()=>{
 const src={contracts:[{id:"c",client_id:"cl",name:"Contrato"}],receipts:[{id:"r",inventory_posted:true,document_date:"2026-12-01"},{id:"draft",inventory_posted:false,document_date:"2026-12-01"}],lines:[{id:"l",receipt_id:"r",purchase_order_line_id:"po",line_net:100},{id:"x",receipt_id:"draft",purchase_order_line_id:"po",line_net:999},{id:"u",receipt_id:"r",line_net:20}],purchaseLines:[{id:"po",supply_line_id:"sl"}],supplyLines:[{id:"sl",supply_run_id:"sr"}],runs:[{id:"sr",contract_id:"c"}]};
 const report=buildBudgetReport(src);assert.equal(report.loadedCount,1);assert.equal(report.movements[0].amount,100);assert.equal(report.unattributedNet,20);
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
 // Facturas uses its dedicated authorized API, not the unrendered legacy report.
 assert.doesNotMatch(p,/buildBudgetReport|budgetReport/);
 assert.doesNotMatch(ui,/budgetReport/);
 assert.match(read("src/components/modules/FinancePurchaseRegister.tsx"),/fetch\("\/api\/finance\/purchases"/);
 assert.match(read("src/app/api/finance/purchases/route.ts"),/if\(!profile\?\.active\).*403/);
 assert.match(ui,/canViewFinance\?<FinancePurchaseRegister role=\{profile\.role\} readOnly/);
 assert.match(ui,/\["presupuesto","Facturas de compra"\]/);
});

test("Finanzas se separa de Abastecimiento y conserva compras documentadas",()=>{assert.match(ui,/\["finanzas","Finanzas"\]/);assert.match(ui,/\["finanzas","Consumo por campaña"\]/);assert.match(ui,/\["compraDirecta","Compra directa"\]/);assert.match(ui,/tab==="vencimientos"/);});

test("finanzas muestra etiquetas operativas sin mensajes técnicos extensos",()=>{const finance=read("src/components/modules/CampaignFinanceModule.tsx"),credits=read("src/components/AcSupplierCredits.tsx");assert.doesNotMatch(finance,/className="financeNotice"/);assert.match(finance,/Entregado valorizado a precio vigente/);assert.match(finance,/Saldo disponible proyectado/);assert.match(credits,/Registro de pagos no disponible/);assert.doesNotMatch(credits,/setMessage\(data\.reason/);});

test("Finanzas consulta documento, recepción y responsable sin volver a cargar inventario",()=>{const x=read("src/components/modules/FinancePurchaseRegister.tsx");assert.match(x,/readOnly=false/);assert.match(x,/!readOnly&&\["Admin Total","Gerencia","Finanzas"\]/);assert.match(x,/Ver factura original/);assert.match(x,/received_by_name/);assert.match(x,/received_at/);});

test("Preparación evita catálogo y usuarios que no utiliza; Entregas los conserva",()=>{
 const segment=p.slice(p.indexOf('if(view==="entregas"||view==="preparacion")'),p.indexOf('if(view==="directorio")'));
 assert.match(segment,/view==="entregas"\?loadMaterialCatalog\(supabase\):Promise\.resolve/);
 assert.match(segment,/view==="entregas"\?supabase\.from\("user_profiles"\)/);
 assert.match(ui,/tab==="preparacion".*materials=\{\[\]\}.*users=\{\[\]\}/);
 assert.match(ui,/tab==="entregas".*materials=\{materialCatalog\}.*users=\{users\}/);
});
