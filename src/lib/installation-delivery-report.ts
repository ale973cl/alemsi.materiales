import {santiagoDate} from "./central-calendar.ts";
import {deliveryLineCost,financeDeliveryStates,type FinanceDispatchLine} from "./dispatch-finance-cost.ts";
export const FINAL_DELIVERY_STATES=financeDeliveryStates;
export type Site={id:string;name:string};
export type Allocation={installation_id:string;allocated_net:number|string|null};
export type Line={id:string}&FinanceDispatchLine;
export type Dispatch={id:string;installation_id:string;status:string;delivered_at:string|null;dispatch_lines:Line[]};
const numeric=(v:unknown)=>v===null||v===undefined||v===""?null:Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
export function installationDeliveryReport(sites:Site[],allocations:Allocation[],dispatches:Dispatch[],from:string,to:string){
 const month=/^\d{4}-(0[1-9]|1[0-2])$/;if(!month.test(from)||!month.test(to)||from>to)throw Error("Período inválido");
 const unique=new Set<string>();const seenLines=new Set<string>();
 return sites.map(site=>{
  const bs=allocations.filter(x=>x.installation_id===site.id);
  const allocation=bs.length===1?numeric(bs[0].allocated_net):null;
  let net=0,missingPrices=0,undated=0,guideCount=0,lines=0;
  for(const d of dispatches.filter(d=>d.installation_id===site.id&&FINAL_DELIVERY_STATES.includes(d.status))){
   if(unique.has(d.id))throw Error("Guía duplicada en informe");unique.add(d.id);
   if(!d.delivered_at||!Number.isFinite(Date.parse(d.delivered_at))){undated++;continue;}
   const m=santiagoDate(new Date(d.delivered_at)).slice(0,7);if(m<from||m>to)continue;
   guideCount++;if(!d.dispatch_lines.length)missingPrices++;
   for(const l of d.dispatch_lines){if(seenLines.has(l.id))throw Error("Línea de entrega duplicada");seenLines.add(l.id);const cost=deliveryLineCost(l);if(cost.net===null){missingPrices++;continue;}if(cost.qty===0)continue;lines++;net+=cost.net;}
  }
  return{installationId:site.id,installationName:site.name,allocation,guideCount,lines,missingPrices,undated,deliveredReferenceNet:missingPrices||undated?null:net};
 });
}
