import test from "node:test";
import assert from "node:assert/strict";
import {matchesDispatchSearch} from "../src/lib/dispatch-search.ts";
const base={clientId:"cliente-1",contractId:"contrato-1",installationId:"inst-1",region:"Araucanía",campaignId:"camp-1",searchText:"Guía 382 · Registro Civil · Los Laureles · Calle Principal 100"};
const empty={q:"",client:"",contract:"",installation:"",region:"",campaign:""};
test("sin filtros mantiene resultados",()=>{assert.equal(matchesDispatchSearch(base,empty),true)});
test("campaña y cliente permiten elegir contratos e instalaciones propios",()=>{
 assert.equal(matchesDispatchSearch(base,{...empty,campaign:"camp-1",client:"cliente-1",contract:"contrato-1",installation:"inst-1"}),true);
 for(const [key,value] of [["campaign","camp-2"],["client","cliente-2"],["contract","contrato-2"],["installation","inst-2"]] )
  assert.equal(matchesDispatchSearch(base,{...empty,[key]:value}),false,key);
});
test("la región aplica por igual a guías y preparaciones",()=>{
 assert.equal(matchesDispatchSearch(base,{...empty,region:"Araucanía"}),true);
 assert.equal(matchesDispatchSearch(base,{...empty,region:"Biobío"}),false);
});
test("buscador reconoce dirección, número de guía e ignora mayúsculas",()=>{
 for(const q of ["382","los laureles","CALLE PRINCIPAL"])assert.equal(matchesDispatchSearch(base,{...empty,q}),true,q);
 assert.equal(matchesDispatchSearch(base,{...empty,q:"Pucón"}),false);
});
test("filtros combinados evitan resultados no relacionados",()=>{
 assert.equal(matchesDispatchSearch(base,{...empty,campaign:"camp-1",client:"cliente-1",region:"Biobío"}),false);
});

import {matchesDispatchContext,dispatchContextOptions,campaignIdForDispatch} from "../src/lib/dispatch-search.ts";
const tag=(kind,id,label,detail)=>({kind,id,label,detail});
const a=tag("campaign","a","Enero – abril"),b=tag("campaign","b","Mayo – agosto"),cl=tag("client","cl","Registro Civil"),other=tag("client","other","Soprole"),site=tag("installation","i","Angol","Registro Civil");
const records=[{tags:[a,cl,site],text:"Guía 001"},{tags:[b,other],text:"Guía 002"}];
test("autocompletado reconoce acentos y nombres parciales",()=>{assert.equal(dispatchContextOptions(records,[],"ener")[0].id,"a");assert.equal(dispatchContextOptions(records,[],"registro")[0].id,"cl");assert.equal(matchesDispatchContext(records[0],[],"guia 001"),true)});
test("etiquetas combinan AND entre categorías y OR en la misma categoría",()=>{assert.equal(matchesDispatchContext(records[0],[a,b,cl]),true);assert.equal(matchesDispatchContext(records[1],[a,b,cl]),false);assert.equal(matchesDispatchContext(records[0],[b,cl]),false)});
test("sugerencias excluyen campañas ajenas al cliente y no repiten etiquetas",()=>{assert.deepEqual(dispatchContextOptions(records,[cl],"mayo"),[]);assert.equal(dispatchContextOptions(records,[a],"ener").length,0);assert.equal(dispatchContextOptions(records,[a],"mayo")[0].id,"b")});
test("identidad de campaña usa relación explícita antes de texto heredado",()=>{assert.equal(campaignIdForDispatch({campaign_id:"direct",observations:"CAMPAÑA:00000000-0000-0000-0000-000000000001"}),"direct");assert.equal(campaignIdForDispatch({observations:"CAMPAÑA:00000000-0000-0000-0000-000000000001"}),"00000000-0000-0000-0000-000000000001")});

test("búsqueda de maestro combina familia, proveedor y producto sin resultados de entregas",()=>{const family=tag("family","Bolsas","Bolsas"),supplier=tag("supplier","Vanni","Vanni"),product=tag("material","m","Bolsa 80 × 110","2020303"),record={tags:[family,supplier,product],text:"Bolsa 80 × 110 código 2020303"};assert.equal(matchesDispatchContext(record,[family,supplier],"2020303"),true);assert.equal(matchesDispatchContext(record,[a]),false);assert.equal(dispatchContextOptions([record],[family],"2020303")[0].id,"m");assert.deepEqual(dispatchContextOptions([record],[cl],"Vanni"),[]);});
