export type SupplyBalance={required:number;covered:number;available:number;incoming:number;purchaseRequired:number};
export type CampaignSupplyBalance=SupplyBalance&{draftIncoming:number;inTransit?:number};
export function supplyDisplayState(balance:CampaignSupplyBalance|null){
 if(!balance)return null;
 if(balance.purchaseRequired>0)return "Por comprar";
 const uncoveredAfterStock=Math.max(0,balance.required-balance.covered-balance.available);
 if(uncoveredAfterStock>0){
  const issued=Math.max(0,balance.incoming-balance.draftIncoming);
  if(issued>=uncoveredAfterStock)return "Solicitado · por recibir";
  if(balance.draftIncoming>0)return "OC en borrador";
 }
 if(balance.covered>=balance.required)return balance.inTransit?"En ruta · falta confirmar entrega":"Cubierto por guías";
 if(balance.available>0)return "Disponible en bodega";
 return null;
}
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

/** Primary vendor is the existing master association, never an arbitrary supplier. */
export function primarySupplierIds(links:{material_id:string;supplier_id:string;priority:number|null}[],activeIds:ReadonlySet<string>):Record<string,string>{
 const candidates=new Map<string,Set<string>>();
 for(const row of links){if(row.priority!==1||!activeIds.has(row.supplier_id))continue;const ids=candidates.get(row.material_id)||new Set<string>();ids.add(row.supplier_id);candidates.set(row.material_id,ids);}
 return Object.fromEntries([...candidates].filter(([,ids])=>ids.size===1).map(([id,ids])=>[id,[...ids][0]]));
}
export function selectedSupplierForMaterial(materialId:string,overrides:Record<string,string>,defaults:Record<string,string>):string{
 return overrides[materialId]??defaults[materialId]??"";
}
