import {santiagoDate} from "./central-calendar.ts";
export const FINAL_DELIVERY_STATES=["Entregado conforme","Entrega con observaciones","Entrega parcial","Entrega parcial regularizada","Entregado","Rechazado/No entregado"];
export type Site={id:string;name:string};
export type Allocation={installation_id:string;allocated_net:number|string|null};
export type Line={id:string;delivered_qty:number|string|null;materials:{current_net_price:number|string|null}|{current_net_price:number|string|null}[]|null};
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
   guideCount++;
   for(const l of d.dispatch_lines){if(seenLines.has(l.id))throw Error("Línea de entrega duplicada");seenLines.add(l.id);const q=numeric(l.delivered_qty);if(q===null){missingPrices++;continue;}if(q===0)continue;lines++;const mat=Array.isArray(l.materials)?l.materials[0]:l.materials,price=numeric(mat?.current_net_price);if(price===null){missingPrices++;continue;}net+=q*price;}
  }
  return{installationId:site.id,installationName:site.name,allocation,guideCount,lines,missingPrices,undated,deliveredReferenceNet:missingPrices||undated?null:net};
 });
}

/** El presupuesto es mensual por contrato; nunca se inventan repartos entre sedes. */
export function contractDeliverySummary(rows:{deliveredReferenceNet:number|null}[],monthlyBudget:number|null,from:string,to:string){
 const delivered=rows.some(r=>r.deliveredReferenceNet===null)?null:rows.reduce((sum,r)=>sum+(r.deliveredReferenceNet??0),0);
 const balance=from!==to||monthlyBudget===null||delivered===null?null:monthlyBudget-delivered;
 return {delivered,balance,overBudget:balance!==null&&balance<0};
}
