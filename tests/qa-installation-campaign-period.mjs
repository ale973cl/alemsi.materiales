import test from "node:test";
import assert from "node:assert/strict";
import {siteCampaignPeriod,siteCampaignPeriodName,siteCampaignSpans,supportsCampaignCoverage} from "../src/lib/campaign-installation-period.ts";
const max=(material_id,span,installation_id=null,qty=4)=>({material_id,contract_id:"A",installation_id,authorized:true,authorized_qty:qty,campaign_quantity_span_months:span});
test("mismo contrato: cuatrimestral y mensual no se mezclan",()=>{
 const rows=[max("bolsa",4,"Galvarino"),max("papel",1,"Temuco")];
 assert.deepEqual(["Galvarino","Temuco","Angol"].filter(x=>siteCampaignPeriod(rows,x)===4),["Galvarino"]);
 assert.equal(siteCampaignPeriodName(siteCampaignPeriod(rows,"Temuco")),"Mensual");
});
test("una sede mixta o sin período explícito no se selecciona",()=>{
 assert.equal(siteCampaignPeriod([max("bolsa",4),max("papel",1)],"s"),null);
 assert.equal(siteCampaignPeriod([max("bolsa",null)],"s"),null);
});
test("cantidad cero local no se hereda ni cambia el período de otra sede",()=>{
 const rows=[max("bolsa",4),max("papel",3,"s"),max("bolsa",null,"s",0)];
 assert.equal(siteCampaignPeriod(rows,"s"),3);
 assert.equal(siteCampaignPeriod(rows,"otra"),4);
});
test("usa la configuración efectiva más reciente, sin revivir materiales inactivos",()=>{
 const rows=[max("bolsa",4),max("bolsa",2),{...max("papel",3),materials:{active:false}}];
 assert.equal(siteCampaignPeriod(rows,"s"),2);
});


test("cobertura cuatrimestral acepta bases mensuales, cuatrimestrales y combinadas sin ocultar la matriz",()=>{
 const rows=[max("bolsa",1),max("papel",4),max("bolsa",3,"trimestral")];
 assert.deepEqual(siteCampaignSpans(rows,"s"),[1,4]);
 assert.equal(supportsCampaignCoverage([1],4),true);
 assert.equal(supportsCampaignCoverage([4],4),true);
 assert.equal(supportsCampaignCoverage(siteCampaignSpans(rows,"s"),4),true);
 assert.equal(supportsCampaignCoverage(siteCampaignSpans(rows,"trimestral"),4),false);
 assert.equal(supportsCampaignCoverage([],4),false);
 assert.equal(supportsCampaignCoverage(siteCampaignSpans([max("bolsa",null)],"s"),4),true);
});
