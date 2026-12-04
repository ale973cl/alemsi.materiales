import test from 'node:test';
import assert from 'node:assert/strict';
import {buildClientFinanceReport,buildMonthlyBudgetSummary} from '../src/lib/finance-client-report.ts';

const campaign=(id,months,start)=>({id,label:JSON.stringify({name:id,quantityBasis:'monthly',mode:'direct',months,coverageStartMonth:start}),status:'Abierta',created_at:'2026-04-01'});
const member=(campaigns,installation_id)=>({campaigns,installation_id,status:'Completada'});
const survey=(c,s,qty,price)=>({campaign_id:c.id,installation_id:s,status:'Confirmada',survey_lines:[{material_id:'m',authorized_qty:qty,shortage_qty:qty,unit_net_price:price}]});
const four=campaign('cuatro',4,'2026-11'),one=campaign('uno',1,'2026-12');
const contracts=[{id:'a',name:'Registro Civil',net_budget:1000},{id:'b',name:'Otro contrato',net_budget:250}];
const sites=[{id:'s1',name:'Galvarino',contract_id:'a'},{id:'s2',name:'Temuco',contract_id:'a'},{id:'s3',name:'Otra',contract_id:'b'}];
const data=()=>buildClientFinanceReport(contracts,sites,[member(four,'s1'),member(one,'s2'),member(one,'s3')],[survey(four,'s1',4,800),survey(one,'s2',1,400),survey(one,'s3',1,100)],[],'2026-12-04');
test('conserva el máximo físico y divide solo el valor neto de 4 meses',()=>{
 const row=data().find(r=>r.id==='cuatro');
 assert.equal(row.periodicity,'Cuatrimestral');
 assert.equal(row.sites[0].lines[0].maximum,4);
 assert.equal(row.projected,3200);
 assert.equal(row.monthlyProjected,800);
 assert.equal(row.monthlyDifference,200);
});
test('suma distinta periodicidad dentro de contrato para mes coincidente, con un solo presupuesto',()=>{
 const x=buildMonthlyBudgetSummary(data()).rows.find(r=>r.contractId==='a'&&r.month==='2026-12');
 assert.deepEqual([x.budget,x.projected,x.difference,x.installationCount],[1000,1200,-200,2]);
});
test('no mezcla contratos dentro de una misma campaña',()=>{
 const x=buildMonthlyBudgetSummary(data()).rows.find(r=>r.contractId==='b');
 assert.deepEqual([x.budget,x.projected,x.difference],[250,100,150]);
});
test('período específico cruza diciembre sin cargar la sede mensual en otros meses',()=>{
 const rows=buildMonthlyBudgetSummary(data()).rows.filter(r=>r.contractId==='a');
 assert.deepEqual(rows.map(r=>[r.month,r.projected]),[['2027-02',800],['2027-01',800],['2026-12',1200],['2026-11',800]]);
});
test('solapamiento de una sede no duplica su valor ni oculta el problema',()=>{
 const report=data(),monthly=report.find(r=>r.id==='uno'&&r.contractId==='a');
 monthly.sites[0].id='s1';
 const x=buildMonthlyBudgetSummary(report).rows.find(r=>r.contractId==='a'&&r.month==='2026-12');
 assert.deepEqual([x.overlaps,x.projected,x.difference],[1,null,null]);
});
test('una campaña sin cobertura explícita no rellena meses inventados',()=>{
 const report=data();report.find(r=>r.id==='cuatro').coverageStartMonth=null;
 const x=buildMonthlyBudgetSummary(report);
 assert.equal(x.withoutCoverage,1);assert.equal(x.rows.some(r=>r.month==='2026-11'),false);
});
test('reconoce bimestral y trimestral sin redondear unidades',()=>{
 for(const [months,label] of [[2,'Bimestral'],[3,'Trimestral']]){
  const c=campaign('c',months,'2026-12');
  const [row]=buildClientFinanceReport(contracts,sites,[member(c,'s1')],[survey(c,'s1',5,300)],[],'2026-12-04');
  assert.deepEqual([row.periodicity,row.sites[0].lines[0].maximum,row.monthlyProjected],[label,5,1500/months]);
 }
});
test('sin valor o sin presupuesto devuelve solo lo que se conoce',()=>{
 const r=data().find(x=>x.id==='cuatro');r.monthlyBudget=null;
 let row=buildMonthlyBudgetSummary([r]).rows[0];assert.deepEqual([row.projected,row.difference],[800,null]);
 r.sites[0].monthlyProjected=null;
 row=buildMonthlyBudgetSummary([r]).rows[0];assert.deepEqual([row.projected,row.difference],[null,null]);
});
