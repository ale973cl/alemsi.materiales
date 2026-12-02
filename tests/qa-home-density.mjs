import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ui=read("src/components/OperationsHome.tsx"),css=read("src/app/home-desktop-density.css"),layout=read("src/app/layout.tsx");
test("las seis tarjetas KPI mantienen el botón y la navegación real",()=>{
 assert.match(ui,/workload\.map\(item=><button/);
 assert.match(ui,/onClick=\{\(\)=>navigate\(item\.destination\)\}/);
 assert.match(ui,/className="operationsKpiAction" aria-hidden="true">→/);
 assert.doesNotMatch(ui,/Abrir sección →/);
});
test("los accesos rápidos conservan todas las rutas funcionales",()=>{
 for(const k of ['campañas','consolidado','compras','recepcion','entregas','inventario','presupuesto'])assert.ok(ui.includes('"'+k+'"'),k);
 assert.match(ui,/className="operationsActionsGrid"/);
});
test("densidad sobria solo escritorio, móvil no recibe reducción",()=>{
 assert.match(layout,/import "\.\/home-desktop-density\.css"/);
 assert.match(css,/@media \(min-width: 761px\)/);
 assert.match(css,/\.operationsKpi\s*\{/);
 assert.match(css,/\.operationsActionsGrid button\s*\{/);
 assert.match(css,/min-height: 44px/);
 assert.doesNotMatch(css,/@media\s*\(max-width:/);
});
test("se preservan accesibilidad y lectura de cifras",()=>{
 assert.match(ui,/aria-label=\{item\.title/);
 assert.match(ui,/display\(summary\[item\.key\]\)/);
 assert.match(css,/prefers-reduced-motion/);
});

test("Inicio compacto sin avisos de infraestructura ni explicaciones duplicadas",()=>{const widget=read("src/components/AcOverviewWidget.tsx");assert.match(widget,/if\(error\|\|!data\?\.available\)return null/);assert.doesNotMatch(ui,/Cifras consultadas de la base|Panel de control operativo|Registros por etapa/);assert.match(ui,/aria-label="Actualizar indicadores">Actualizar/);assert.match(ui,/operationsBudgetRows/);assert.match(ui,/operationsDataWarning/);});
