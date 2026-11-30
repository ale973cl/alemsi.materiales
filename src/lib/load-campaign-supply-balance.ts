import {supplyBalance,guideCoverage,preOutput,campaignReference,type SupplyBalance} from "./campaign-supply-balance";
import {legacyUnverifiedCredits} from "./campaign-dispatch-balance";
import {isCancelledPurchaseOrder,isClosedPurchaseOrder} from "./purchase-order-balance";
const n=(v:unknown)=>Number(v)||0;
const check=(r:any,label:string)=>{if(r.error||r.count!==null&&r.count!==undefined&&r.count!==(r.data||[]).length)throw Error("Consulta incompleta de "+label);return r.data||[];};
export async function loadCampaignSupplyBalance(db:any,campaignId:string):Promise<Record<string,SupplyBalance>>{
 const surveys=check(await db.from("surveys").select("id,installation_id,survey_lines(material_id,shortage_qty)",{count:"exact"}).eq("campaign_id",campaignId).eq("status","Confirmada").not("confirmed_at","is",null),"levantamientos");
 const required=new Map<string,number>(),bySite=new Map<string,number>();
 for(const s of surveys)for(const l of s.survey_lines||[]){const id=String(l.material_id),q=Math.max(0,n(l.shortage_qty));required.set(id,(required.get(id)||0)+q);const key=s.installation_id+"|"+id;bySite.set(key,(bySite.get(key)||0)+q);}
 const ids=[...required.keys()];if(!ids.length)return {};
 const [movementResult,dispatchResult,runResult]=await Promise.all([
  db.from("inventory_movements").select("material_id,signed_quantity,movement_type,dispatch_line_id",{count:"exact"}).in("material_id",ids),
  db.from("dispatches").select("id,installation_id,campaign_id,observations,status,dispatch_lines(id,material_id,required_qty,delivered_qty,pending_qty)",{count:"exact"}).neq("status","Anulado"),
  db.from("supply_runs").select("id",{count:"exact"}).eq("campaign_id",campaignId)
 ]);
 const stock=new Map<string,number>(),reserved=new Map<string,number>(),covered=new Map<string,number>(),incoming=new Map<string,number>();
 for(const m of check(movementResult,"movimientos de bodega"))stock.set(m.material_id,(stock.get(m.material_id)||0)+n(m.signed_quantity));
 const dispatchRows=check(dispatchResult,"guías");
 const unverified=legacyUnverifiedCredits(check(movementResult,"movimientos"),new Set<string>(dispatchRows.filter((d:any)=>d.status==="Entrega parcial").flatMap((d:any)=>(d.dispatch_lines||[]).filter((l:any)=>Number(l.pending_qty)>0).map((l:any)=>String(l.id)))));for(const [id,q] of unverified)stock.set(id,(stock.get(id)||0)-q);
 for(const d of dispatchRows)for(const l of d.dispatch_lines||[]){
  if(!required.has(l.material_id))continue;
  if(preOutput(d.status))reserved.set(l.material_id,(reserved.get(l.material_id)||0)+Math.max(0,n(l.required_qty)));
  if(campaignReference(d,campaignId)){const key=d.installation_id+"|"+l.material_id;covered.set(key,(covered.get(key)||0)+guideCoverage(d.status,l.required_qty,l.delivered_qty));}
 }
 const coveredByMaterial=new Map<string,number>();
 for(const [key,q] of bySite){const id=key.split("|")[1];coveredByMaterial.set(id,(coveredByMaterial.get(id)||0)+Math.min(q,covered.get(key)||0));}
 const runs=check(runResult,"consolidados");if(runs.length){
  const orders=check(await db.from("purchase_orders").select("id,status,order_type,purchase_order_lines(id,material_id,ordered_qty)",{count:"exact"}).in("supply_run_id",runs.map((r:any)=>r.id)),"órdenes");
  const open=orders.filter((o:any)=>o.order_type!=="Cotización"&&!isCancelledPurchaseOrder(o.status)&&!isClosedPurchaseOrder(o.status));
  if(open.length){
   const receipts=check(await db.from("receipts").select("id,receipt_lines(purchase_order_line_id,received_qty)",{count:"exact"}).in("purchase_order_id",open.map((o:any)=>o.id)).eq("inventory_posted",true),"recepciones");
   const posted=new Map<string,number>();for(const r of receipts)for(const l of r.receipt_lines||[])posted.set(l.purchase_order_line_id,(posted.get(l.purchase_order_line_id)||0)+n(l.received_qty));
   for(const o of open)for(const l of o.purchase_order_lines||[])incoming.set(l.material_id,(incoming.get(l.material_id)||0)+Math.max(0,n(l.ordered_qty)-(posted.get(l.id)||0)));
  }
 }
 return Object.fromEntries(ids.map(id=>[id,supplyBalance(required.get(id),coveredByMaterial.get(id),stock.get(id),reserved.get(id),incoming.get(id))]));
}
