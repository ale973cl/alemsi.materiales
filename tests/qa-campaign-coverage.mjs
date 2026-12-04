import test from "node:test";
import assert from "node:assert/strict";
import {campaignCoverage} from "../src/lib/campaign-plan.ts";
test("cuatrimestre conserva el año seleccionado",()=>assert.deepEqual(campaignCoverage("2027-01",4),{startMonth:"2027-01",endMonth:"2027-04",endDate:"2027-04-30",label:"enero a abril de 2027"}));
test("cobertura cruza el año correctamente",()=>assert.deepEqual(campaignCoverage("2026-11",4),{startMonth:"2026-11",endMonth:"2027-02",endDate:"2027-02-28",label:"noviembre de 2026 a febrero de 2027"}));
test("año bisiesto y campaña mensual",()=>assert.equal(campaignCoverage("2028-02",1).endDate,"2028-02-29"));
test("meses y fechas inválidos no se guardan",()=>{assert.equal(campaignCoverage("2027-13",2),null);assert.equal(campaignCoverage("2027-02",0),null);});
