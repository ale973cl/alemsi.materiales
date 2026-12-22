import {supplyBalance,guideCoverage,campaignReference,deliveredState,type CampaignSupplyBalance} from "./campaign-supply-balance";
import {inventoryBalance,isUnsignedDelivery} from "./campaign-dispatch-balance";
import {isCancelledPurchaseOrder,isClosedPurchaseOrder} from "./purchase-order-balance";
const n=(v:unknown)=>Number(v)||0;
const check=(r:any,label:string)=>{if(r.error||r.count!==null&&r.count!==undefined&&r.count!==(r.data||[]).length)throw Error("Consulta incompleta de "+label);return r.data||[];};
export async function loadCampaignSupplyBalance(db:any,campaignId:string):Promise<Record<string,CampaignSupplyBalance>>{
 const surveys=check(await db.from("surveys").select("id,installation_id,survey_lines(material_id,shortage_qty)",{count:"exact"}).eq("campaign_id",campaignId).eq("status","Confirmada").not("confirmed_at","is",null),"levantamientos");
 const required=new Map<string,number>(),bySite=new Map<string,number>();
 for(const s of surveys)for(const l of s.survey_lines||[]){const id=String(l.material_id),q=Math.max(0,n(l.shortage_qty));required.set(id,(required.get(id)||0)+q);const key=s.installation_id+"|"+id;bySite.set(key,(bySite.get(key)||0)+q);}
 const ids=[...required.keys()];if(!ids.length)return {};
 const [movementResult,dispatchResult,runResult]=await Promise.all([
  db.from("inventory_movements").select("material_id,signed_quantity,movement_type,dispatch_line_id",{count:"exact"}).in("material_id",ids),
  db.from("dispatches").select("id,installation_id,campaign_id,observations,status,delivered_at,recipient_signature,dispatch_lines(*)",{count:"exact"}).neq("status","Anulado"),
  db.from("supply_runs").select("id",{count:"exact"}).eq("campaign_id",campaignId)
 ]);
 const dispatchRows=check(dispatchResult,"guías");
 const {stock,reserved}=inventoryBalance(check(movementResult,"movimientos de bodega"),dispatchRows);
 const covered=new Map<string,number>(),incoming=new Map<string,number>(),draftIncoming=new Map<string,number>();
 const finalized=new Map<string,number>(),unsettledMaterials=new Set<string>();
 for(const d of dispatchRows)for(const l of d.dispatch_lines||[]){
  if(!required.has(l.material_id))continue;
  if(campaignReference(d,campaignId)){const key=d.installation_id+"|"+l.material_id;const status=d.status==="Entregado"?"Entregado conforme":d.status;const qty=guideCoverage(status,l.required_qty,l.delivered_qty,l.replacement_cancelled_qty);covered.set(key,(covered.get(key)||0)+qty);if(deliveredState(status)&&status!=="Entrega parcial"&&Number(l.pending_qty??0)===0&&d.delivered_at&&(d.recipient_signature||isUnsignedDelivery(d)))finalized.set(key,(finalized.get(key)||0)+qty);else unsettledMaterials.add(l.material_id);}
 }
 const finalByMaterial=new Map<string,number>();for(const [key,q] of bySite){const id=key.split("|")[1];finalByMaterial.set(id,(finalByMaterial.get(id)||0)+Math.min(q,finalized.get(key)||0));}
 const coveredByMaterial=new Map<string,number>();
 for(const [key,q] of bySite){const id=key.split("|")[1];coveredByMaterial.set(id,(coveredByMaterial.get(id)||0)+Math.min(q,covered.get(key)||0));}
 const runs=check(runResult,"consolidados");if(runs.length){
  const orders=check(await db.from("purchase_orders").select("id,status,order_type,purchase_order_lines(id,material_id,ordered_qty)",{count:"exact"}).in("supply_run_id",runs.map((r:any)=>r.id)),"órdenes");
  const open=orders.filter((o:any)=>o.order_type!=="Cotización"&&!isCancelledPurchaseOrder(o.status)&&!isClosedPurchaseOrder(o.status));
  if(open.length){
   const receipts=check(await db.from("receipts").select("id,receipt_lines(purchase_order_line_id,received_qty)",{count:"exact"}).in("purchase_order_id",open.map((o:any)=>o.id)).eq("inventory_posted",true),"recepciones");
   const posted=new Map<string,number>();for(const r of receipts)for(const l of r.receipt_lines||[])posted.set(l.purchase_order_line_id,(posted.get(l.purchase_order_line_id)||0)+n(l.received_qty));
   for(const o of open)for(const l of o.purchase_order_lines||[]){
    const pending=Math.max(0,n(l.ordered_qty)-(posted.get(l.id)||0));
    incoming.set(l.material_id,(incoming.get(l.material_id)||0)+pending);
    if(/^borrador$/i.test(String(o.status||"").trim()))draftIncoming.set(l.material_id,(draftIncoming.get(l.material_id)||0)+pending);
   }
  }
 }
 return Object.fromEntries(ids.map(id=>[id,{...supplyBalance(required.get(id),coveredByMaterial.get(id),stock.get(id),reserved.get(id),incoming.get(id)),draftIncoming:draftIncoming.get(id)||0,resolved:unsettledMaterials.has(id)?0:finalByMaterial.get(id)||0}]));
}
