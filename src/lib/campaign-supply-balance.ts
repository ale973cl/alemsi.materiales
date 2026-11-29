export type SupplyBalance={required:number;covered:number;available:number;incoming:number;purchaseRequired:number};
const positive=(v:unknown)=>Math.max(0,Number(v)||0);
export function supplyBalance(required:unknown,covered:unknown,stock:unknown,reserved:unknown,incoming:unknown):SupplyBalance{
 const need=positive(required),coverage=Math.min(need,positive(covered)),available=Math.max(0,Number(stock||0)-positive(reserved)),inbound=positive(incoming);
 return{required:need,covered:coverage,available,incoming:inbound,purchaseRequired:Math.max(0,need-coverage-available-inbound)};
}
export const preOutput=(status:string)=>["Borrador","Pendiente","En preparación","Preparado","Listo para despacho","Listo para ruta"].includes(status);
export const deliveredState=(status:string)=>["Entregado conforme","Entrega con observaciones","Entrega parcial","Entrega parcial regularizada","Rechazado/No entregado"].includes(status);
export function guideCoverage(status:string,required:unknown,delivered:unknown){
 if(status==="Anulado")return 0;
 if(deliveredState(status))return Math.min(positive(required),positive(delivered));
 if(preOutput(status)||status==="En tránsito")return positive(required);
 return 0;
}
export function campaignReference(row:{campaign_id?:string|null;observations?:string|null},campaignId:string){
 return row.campaign_id?row.campaign_id===campaignId:String(row.observations||"").includes("CAMPAÑA:"+campaignId);
}
