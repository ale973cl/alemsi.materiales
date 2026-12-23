import {isDirectCampaignGuide} from "./campaign-dispatch-balance.ts";
export const MAX_PRINT_GUIDES=250;
export function parsePrintGuideIds(input:unknown){
 if(!Array.isArray(input)||!input.length||input.length>MAX_PRINT_GUIDES||input.some(id=>typeof id!=="string"||!/^\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b$/i.test(id)))return null;
 return [...new Set((input as string[]).map(id=>id.toLowerCase()))];
}
export function canPrintIssuedGuide(d:{status?:string|null;observations?:string|null;delivered_at?:string|null;dispatched_at?:string|null},routeStatuses:(string|null|undefined)[]){
 return d.status==="En tránsito"&&Boolean(d.dispatched_at)&&!d.delivered_at&&isDirectCampaignGuide(d)&&routeStatuses.every(status=>status==="Anulada");
}
