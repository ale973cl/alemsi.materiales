import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const app=read("src/components/OperationalApp.tsx"),home=read("src/components/OperationsHome.tsx"),css=read("src/app/mobile-operations.css"),layout=read("src/app/layout.tsx");
test("barra móvil conserva rutas y navegación principal",()=>{
 assert.match(app,/operationsMobileDock/);
 assert.match(app,/onClick=\{\(\)=>navigate\(id\)\}/);
 assert.match(app,/aria-current=\{tab===id\?"page":undefined\}/);
 assert.match(app,/mainNav\.map/);
});
test("acciones móviles usan la misma navegación que escritorio y no tienen levantamiento genérico",()=>{
 for(const key of ['campañas','consolidado','compras','recepcion','inventario','preparacion','entregas','clientes'])
  assert.match(home,new RegExp('"'+key+'","'));
 assert.doesNotMatch(home,/["\x27]levantamientos["\x27],["\x27]Levantamientos["\x27]/);
 assert.match(home,/operationsActionsGrid/);
 assert.doesNotMatch(home,/operationsMobileTasks|operationsMobileMetrics|operationsHomeDetail/);
});
test("análisis y presupuesto siguen accesibles",()=>{
 assert.match(home,/showMobileAnalysis/);
 assert.match(home,/aria-expanded=\{showMobileAnalysis\|\|tourGraphs\}/);
 assert.match(home,/aria-controls="operations-workload-chart operations-delivery-chart"/);
 assert.match(home,/operationsBudgetRows/);
 assert.match(home,/operationsGroupControl/);
});
test("CSS móvil separado conserva escritorio y foco",()=>{
 assert.match(layout,/import "\.\/mobile-operations\.css"/);
 assert.match(css,/@media\(max-width:760px\)/);
 assert.match(css,/min-height:54px!important/);
 assert.match(css,/@media\(min-width:761px\)/);
 assert.match(css,/operationsGraph\{display:none\}/);
 assert.match(css,/operationsGraph\.mobileGraphExpanded\{display:block/);
 assert.match(css,/operationsDashboardColumns\{display:contents\}/);
 assert.match(css,/:focus-visible/);
});

const brand=read("src/app/operational-brand.css");
test("marca única en la navegación, logo original ampliado y enlace al inicio",()=>{
 assert.match(app,/src="\/alemsi-logo\.png" width=\{268\} height=\{140\}/);
 assert.doesNotMatch(app,/className="productTitle">ALEMSI/);
 assert.match(app,/className="simpleLogoButton" onClick=\{\(\)=>navigate\("inicio"\)\}/);
 assert.match(app,/mainNav\.map/);
});
test("logo proporcional recorta solo márgenes transparentes y adapta anchos móviles",()=>{
 assert.match(layout,/import "\.\/operational-brand\.css"/);
 assert.match(brand,/width:188px;height:60px/);
 assert.match(brand,/width:268px;height:auto/);
 assert.match(brand,/@media\(max-width:760px\)/);
 assert.match(brand,/@media\(max-width:350px\)/);
 assert.match(brand,/:focus-visible/);
});
