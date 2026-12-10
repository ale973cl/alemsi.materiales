import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryLineCost,financeDeliveryFinal,totalFinanceCosts} from '../src/lib/dispatch-finance-cost.ts';
import {campaignFinance} from '../src/lib/campaign-finance-reference.ts';
import {buildClientFinanceReport} from '../src/lib/finance-client-report.ts';
const k={id:'k',name:'Contrato',net_budget:500},c={id:'c',label:'{"periodicity":"Mensual"}',status:'Abierta',created_at:'2026-12-09'},i={id:'i',name:'Sede',contract_id:'k'};
const linkage={installation_id:'i',installations:{contract_id:'k',contracts:k},campaigns:c};
const guide=(status,line)=>({id:'g',campaign_id:'c',installation_id:'i',status,delivered_at:'2026-12-10',dispatch_lines:[line]});
const priced={quantity:2,unit:'pack',unit_net:100,cost_version:1,client_id:'client',business_center_id:'original',business_center_name:'Centro original'};

test('mismo costo para estados de entrega y niveles de reporte; editar maestro no revaloriza',()=>{
 for(const status of ['Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Entregado']){
  for(const mutablePrice of [100,130,0]){
   const l={delivered_qty:2,materials:{current_net_price:mutablePrice},dispatch_line_finance_snapshots:priced},g=guide(status,l);
   assert.equal(financeDeliveryFinal(g),true);
   assert.equal(totalFinanceCosts([deliveryLineCost(l).net]),200);
   assert.equal(campaignFinance(c.label,'c',[linkage],[g])[0].used,200);
   const [details]=buildClientFinanceReport([k],[i],[linkage],[],[g],'2026-12-10');
   assert.equal(details.delivered,200);
   assert.equal(details.sites[0].docs[0].items[0].centerName,'Centro original');
  }
 }
});

test('legado, dato no verificable o versión no admitida no se valoran con el maestro',()=>{
 for(const snap of [undefined,{...priced,unit:null},{...priced,cost_version:2},{...priced,unit_net:null},{...priced,unit_net:0}]){
  const l={delivered_qty:2,materials:{current_net_price:130},dispatch_line_finance_snapshots:snap};
  assert.equal(deliveryLineCost(l).net,null);
  assert.equal(totalFinanceCosts([50,deliveryLineCost(l).net]),null);
  assert.equal(campaignFinance(c.label,'c',[linkage],[guide('Entrega parcial',l)])[0].remaining,null);
 }
 assert.equal(deliveryLineCost({delivered_qty:0}).net,0);
 assert.equal(financeDeliveryFinal({status:'En tránsito',delivered_at:'2026-12-10'}),false);
 assert.equal(financeDeliveryFinal({status:'Entrega parcial',delivered_at:null}),false);
});
