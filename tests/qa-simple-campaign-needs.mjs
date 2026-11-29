import test from "node:test";
import assert from "node:assert/strict";
import {compileCampaignNeeds} from "../src/lib/simple-campaign-needs.ts";
const installations=[{id:"t",name:"Temuco"},{id:"v",name:"Villarrica"}];
const materials=[{id:"a",name:"Bolsas",price:1000},{id:"b",name:"Guantes",price:500}];
const quantities={a:{t:"5",v:"4"},b:{t:"2",v:"3"}};
const surveys=[{id:"s1",campaign_id:"camp1",installation_id:"t",confirmed_at:"2026-11-28T12:00:00Z",survey_lines:[{material_id:"a",shortage_qty:2,authorized_qty:5,physical_remainder:3}]},{id:"s2",campaign_id:"camp1",installation_id:"v",confirmed_at:"2026-11-28T13:00:00Z",survey_lines:[{material_id:"a",shortage_qty:3,authorized_qty:4,physical_remainder:1}]}];
const warehouse={a:{stock:5,reserved:2},b:{stock:10,reserved:1}};
const base={installations,materials,quantities,surveys,campaignId:"camp1",warehouse};
test("sin levantamiento suma matriz configurada y descuenta stock neto de reservas",()=>{
 const v=compileCampaignNeeds({...base,mode:"configurada"});
 assert.equal(v.complete,true);assert.equal(v.total,11500);assert.equal(v.details.find(x=>x.materialId==="a").purchase,6);assert.equal(v.details.find(x=>x.materialId==="b").purchase,0);
});
test("con levantamiento usa carencia confirmada, no máximos, y llega al mismo consolidado",()=>{
 const v=compileCampaignNeeds({...base,mode:"levantamiento"});
 assert.equal(v.complete,true);assert.equal(v.total,5000);assert.equal(v.details.find(x=>x.materialId==="a").required,5);assert.equal(v.details.find(x=>x.materialId==="a").purchase,2);
});
test("sin levantamientos completos no presupone cero ni confirma el consolidado",()=>{
 const v=compileCampaignNeeds({...base,mode:"levantamiento",surveys:surveys.slice(0,1)});
 assert.equal(v.complete,false);assert.deepEqual(v.missingInstallations,["Villarrica"]);
});
test("levanta solo la campaña seleccionada",()=>{
 const v=compileCampaignNeeds({...base,mode:"levantamiento",campaignId:"otra"});
 assert.equal(v.complete,false);assert.equal(v.details.length,0);
});
test("no inventa stock si no puede cargarse bodega",()=>{
 const v=compileCampaignNeeds({...base,mode:"configurada",warehouse:null});
 assert.equal(v.details[0].usable,null);assert.equal(v.details[0].purchase,null);
});
test("impide presentar costo parcial si falta precio",()=>{
 const v=compileCampaignNeeds({...base,mode:"configurada",materials:[{id:"a",name:"Bolsas",price:null},{id:"b",name:"Guantes",price:500}]});
 assert.equal(v.total,null);
});
