import test from "node:test";import assert from "node:assert/strict";
import {creditFilterTotals,matchesCreditFilter} from "../src/lib/supplier-credit-filters.ts";
const rows=[
 {outstandingCLP:10000,state:"Vencida",configured:true,dueDate:"2026-12-21"},
 {outstandingCLP:5000,state:"Por Vencer",configured:true,dueDate:"2026-12-25"},
 {outstandingCLP:3000,state:"Al Día",configured:true,dueDate:"2027-01-01"},
 {outstandingCLP:2000,state:"Sin fecha SII",configured:true,dueDate:null},
 {outstandingCLP:4000,state:"Sin fecha SII",configured:false,dueDate:null},
 {outstandingCLP:0,state:"Pagada",configured:false,dueDate:null},
 {outstandingCLP:9000,state:"No aplica",configured:false,dueDate:null}];
test("saldo pendiente suma una única vez y excluye pagadas / no aplica",()=>assert.deepEqual(creditFilterTotals(rows,"pending"),{count:5,balance:24000}));
test("vencidas y por vencer son subconjuntos del pendiente",()=>{assert.deepEqual(creditFilterTotals(rows,"late"),{count:1,balance:10000});assert.deepEqual(creditFilterTotals(rows,"soon"),{count:1,balance:5000});});
test("sin vencimiento incluye falta de fecha aunque se marcaron condiciones",()=>assert.deepEqual(creditFilterTotals(rows,"unconfigured"),{count:2,balance:6000}));
test("mismos filtros sirven para mostrar tarjetas y sus facturas",()=>{for(const f of ["pending","late","soon","unconfigured"]){const selected=rows.filter(r=>matchesCreditFilter(r,f));assert.equal(selected.length,creditFilterTotals(rows,f).count);assert.equal(selected.reduce((s,r)=>s+r.outstandingCLP,0),creditFilterTotals(rows,f).balance);}});
test("fecha comercial conocida clasifica sin exigir configuración adicional",()=>{const eco={outstandingCLP:553,state:"Vencida",configured:false,dueDate:"2026-12-21"};assert.equal(matchesCreditFilter(eco,"late"),true);assert.equal(matchesCreditFilter(eco,"unconfigured"),false);const missing={...eco,dueDate:null};assert.equal(matchesCreditFilter(missing,"late"),false);assert.equal(matchesCreditFilter(missing,"unconfigured"),true);});
