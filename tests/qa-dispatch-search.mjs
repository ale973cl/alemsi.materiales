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
