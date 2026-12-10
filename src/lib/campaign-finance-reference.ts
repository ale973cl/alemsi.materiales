import {campaignReference} from "./campaign-supply-balance.ts";
import {deliveryLineCost,financeDeliveryFinal} from "./dispatch-finance-cost.ts";
export const declaredMonths=(label:string):number|null=>{try{const info=JSON.parse(label);if(info.quantityBasis==="monthly")return Number.isInteger(info.months)&&info.months>=1&&info.months<=24?info.months:null;const p=info.periodicity;return ({Mensual:1,Bimensual:2,Trimestral:3,Cuatrimestral:4,Semestral:6} as Record<string,number>)[p]??null}catch{return null}};
const val=(v:unknown)=>v===null||v===undefined||v===""?null:Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
export function campaignFinance(label:string,campaignId:string,links:any[],guides:any[]){
 const months=declaredMonths(label),first=(x:any)=>Array.isArray(x)?x[0]:x;
 const owners=new Map<string,string>(),groups=new Map<string,{id:string;name:string;client:string;monthly:number|null;budget:number|null;delivered:number;missing:number;guides:number}>();
 for(const link of links){const i=first(link.installations),c=first(i?.contracts);if(!i?.contract_id||!c)continue;const id=String(i.contract_id);owners.set(link.installation_id,id);if(!groups.has(id)){const monthly=val(c.net_budget);groups.set(id,{id,name:c.name||"Contrato",client:first(c.clients)?.legal_name||"Cliente",monthly,budget:months!==null&&monthly!==null?monthly*months:null,delivered:0,missing:0,guides:0})}}
 for(const d of guides){if(!campaignReference(d,campaignId)||!financeDeliveryFinal(d))continue;const g=groups.get(owners.get(d.installation_id)||"");if(!g)continue;g.guides++;if(!d.dispatch_lines?.length)g.missing++;for(const l of d.dispatch_lines||[]){const {net}=deliveryLineCost(l);if(net===null){g.missing++;continue}g.delivered+=net;}}
 return [...groups.values()].map(g=>({...g,used:g.missing?null:g.delivered,remaining:g.missing||g.budget===null?null:g.budget-g.delivered,excess:g.missing||g.budget===null?null:Math.max(0,g.delivered-g.budget)}));
}
