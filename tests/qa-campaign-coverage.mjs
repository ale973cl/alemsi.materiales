import test from "node:test";
import assert from "node:assert/strict";
import {campaignCoverage} from "../src/lib/campaign-plan.ts";
test("cuatrimestre conserva el año seleccionado",()=>assert.deepEqual(campaignCoverage("2027-01",4),{startMonth:"2027-01",endMonth:"2027-04",label:"enero a abril de 2027"}));
test("cobertura cruza el año correctamente",()=>assert.deepEqual(campaignCoverage("2026-11",4),{startMonth:"2026-11",endMonth:"2027-02",label:"noviembre de 2026 a febrero de 2027"}));
test("la cobertura solo guarda meses, también en febrero bisiesto",()=>assert.deepEqual(campaignCoverage("2028-02",1),{startMonth:"2028-02",endMonth:"2028-02",label:"febrero de 2028"}));
test("meses y fechas inválidos no se guardan",()=>{assert.equal(campaignCoverage("2027-13",2),null);assert.equal(campaignCoverage("2027-02",0),null);});
