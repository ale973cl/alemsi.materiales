export type SupplyBalance={required:number;covered:number;available:number;incoming:number;purchaseRequired:number};
const positive=(v:unknown)=>Math.max(0,Number(v)||0);
export function supplyBalance(required:unknown,covered:unknown,stock:unknown,reserved:unknown,incoming:unknown):SupplyBalance{
 const need=positive(required),coverage=Math.min(need,positive(covered)),available=Math.max(0,Number(stock||0)-positive(reserved)),inbound=positive(incoming);
 return{required:need,covered:coverage,available,incoming:inbound,purchaseRequired:Math.max(0,need-coverage-available-inbound)};
}
export {preOutput,coveredCampaignQuantity as guideCoverage} from "./campaign-dispatch-balance.ts";
import {DELIVERY_FINAL} from "./campaign-dispatch-balance.ts";
export const deliveredState=(status:string)=>DELIVERY_FINAL.has(status);
export function campaignReference(row:{campaign_id?:string|null;observations?:string|null},campaignId:string){
 return row.campaign_id?row.campaign_id===campaignId:String(row.observations||"").includes("CAMPAÑA:"+campaignId);
}
