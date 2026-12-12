import {DELIVERY_FINAL} from "./campaign-dispatch-balance.ts";

export const financeDeliveryStates=[...DELIVERY_FINAL,"Entregado"];

export const financeDeliveryFinal = (row:{status?:string; delivered_at?:unknown}) =>
 Boolean(row.delivered_at) && financeDeliveryStates.includes(row.status||"");

type Snapshot={quantity?:unknown;unit_net?:unknown;unit?:unknown;cost_version?:unknown;client_id?:unknown;business_center_id?:unknown;business_center_name?:unknown};
export type FinanceDispatchLine={delivered_qty?:unknown;dispatch_line_finance_snapshots?:Snapshot|Snapshot[]|null};

export const financeAmount=(v:unknown):number|null =>
 (typeof v==="number"||(typeof v==="string"&&v.trim()!==""))&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;

export const financeSnapshotColumns="dispatch_line_finance_snapshots(quantity,unit_net,unit,cost_version,client_id,business_center_id,business_center_name)" as const;

export function deliveryLineCost(line:FinanceDispatchLine){
 const raw=line.dispatch_line_finance_snapshots;
 const snap=Array.isArray(raw)?raw[0]:raw;
 const qty=financeAmount(snap?.quantity??line.delivered_qty);
 const unit=typeof snap?.unit==="string"&&snap.unit.trim()?snap.unit:null;
 const version=financeAmount(snap?.cost_version);
 const price=version===1&&unit?financeAmount(snap?.unit_net):null;
 const frozenPrice=price!==null&&price>0?price:null;
 return {qty,unit,version,price:frozenPrice,net:qty===0?0:qty===null||frozenPrice===null?null:qty*frozenPrice,
  clientId:typeof snap?.client_id==="string"?snap.client_id:null,
  centerId:typeof snap?.business_center_id==="string"?snap.business_center_id:null,
  centerName:typeof snap?.business_center_name==="string"?snap.business_center_name:null};
}

export function totalFinanceCosts(values:(number|null)[]){
 let total=0;
 for(const value of values){if(value===null)return null;total+=value;}
 return Number.isFinite(total)?total:null;
}
