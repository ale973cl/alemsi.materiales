import test from "node:test";
import assert from "node:assert/strict";
import {calculateSimpleMatrix} from "../src/lib/simple-matrix-calculations.ts";
const materials=[{id:"a",name:"Bolsas",unit:"pack",current_net_price:2000},{id:"b",name:"Guantes",unit:"par",current_net_price:1000}];
const sites=[{id:"1",name:"Temuco"},{id:"2",name:"Villarrica"}];
const qty={a:{"1":"3","2":"4"},b:{"1":"2","2":"1"}};
test("valorización mensual y separación de instalaciones",()=>{
 const c=calculateSimpleMatrix(materials,sites,qty,30000,1);
 assert.equal(c.monthly,17000);assert.equal(c.installationTotals["1"],8000);assert.equal(c.installationTotals["2"],9000);assert.equal(c.balance,13000);
});
test("proyección 4 meses multiplica el monto y el techo",()=>{
 const c=calculateSimpleMatrix(materials,sites,qty,30000,4);
 assert.equal(c.projected,68000);assert.equal(c.projectedBudget,120000);
});
test("excedente conserva saldo negativo, no lo trunca",()=>{
 const c=calculateSimpleMatrix(materials,sites,qty,10000,1);assert.equal(c.balance,-7000);
});
test("sin presupuesto no presume presupuesto cero",()=>{
 const c=calculateSimpleMatrix(materials,sites,qty,null,1);assert.equal(c.balance,null);assert.equal(c.monthlyBudget,null);
});
test("precio desconocido impide presentar total parcial como exacto",()=>{
 const c=calculateSimpleMatrix([{id:"a",name:"Bolsas",unit:null,current_net_price:null}],sites,{a:{"1":"1"}},30000,1);
 assert.equal(c.monthly,null);assert.deepEqual(c.missingPrices,["a"]);
});
test("rechaza cantidades negativas, NaN y periodos fuera de rango",()=>{
 assert.throws(()=>calculateSimpleMatrix(materials,sites,{a:{"1":"-1"}},30000,1));
 assert.throws(()=>calculateSimpleMatrix(materials,sites,{a:{"1":"abc"}},30000,1));
 assert.throws(()=>calculateSimpleMatrix(materials,sites,qty,30000,5));
});
test("cero es un dato válido y no requiere precio",()=>{
 const c=calculateSimpleMatrix([{id:"a",name:"Bolsas",unit:null,current_net_price:null}],sites,{a:{"1":"0"}},30000,1);assert.equal(c.monthly,0);
});

test("el respaldo PDF exige firma, y lectura de matriz permite bodega sin permisos de escritura",async()=>{
 const {readFileSync}=await import("node:fs");
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const ui=read("src/components/SimpleMaterialWorkspace.tsx");
 const actions=read("src/app/simple/actions.ts");
 const matrix=read("src/app/material-profile-actions.ts");
 assert.match(ui,/certified\.includes\(g\.status\)&&g\.delivered_at&&g\.recipient_signature/);
 assert.match(ui,/MATRIZ:\[a-f0-9-\]\+:PERIODO:/);
 assert.match(actions,/ALEMSI_SIMPLE_TEST_DB/);
 assert.match(actions,/VERCEL_ENV!=="production"/);
 assert.match(matrix,/allowedContext\(true\)/);
 assert.match(matrix,/allowedContext\(\)/);
});
