import {campaignPlan,nextSupplyDate} from "./campaign-plan.ts";
import {declaredMonths} from "./campaign-finance-reference.ts";
import {daysUntil} from "./central-calendar.ts";
const first=(v:any)=>Array.isArray(v)?v[0]:v;
const val=(v:unknown)=>v===null||v===undefined||v===""?null:Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const sum=(xs:any[],f:(x:any)=>number|null)=>{let t=0;for(const x of xs){const n=f(x);if(n===null)return null;t+=n}return t};
const finalStates=["Entregado conforme","Entrega con observaciones","Entrega parcial","Entrega parcial regularizada","Rechazado/No entregado"];
export function buildClientFinanceReport(contracts:any[],sites:any[],memberships:any[],surveys:any[],guides:any[],today:string){
 const byContract=new Map(contracts.map(x=>[x.id,x])),bySite=new Map(sites.map(x=>[x.id,x]));
 const surveyMap=new Map(surveys.map(s=>[s.campaign_id+":"+s.installation_id,s]));
 const docMap=new Map<string,any[]>();for(const d of guides){if(!bySite.has(d.installation_id)||d.status==="Anulado")continue;const c=d.campaign_id||String(d.observations||"").match(/CAMPAÑA:([0-9a-f-]{36})/i)?.[1];if(!c)continue;const k=c+":"+d.installation_id,a=docMap.get(k)||[];a.push(d);docMap.set(k,a);}
 const groups=new Map<string,any>(),latest=new Map<string,{id:string;date:string}>();
 for(const m of memberships){const c=first(m.campaigns);if(!c||!bySite.has(m.installation_id))continue;const old=latest.get(m.installation_id);if(!old||String(c.created_at)>old.date)latest.set(m.installation_id,{id:c.id,date:String(c.created_at)})}
 for(const m of memberships){
  const c=first(m.campaigns),s=bySite.get(m.installation_id);if(!c||!s)throw Error("Relación de campaña incompleta");const contract=byContract.get(s.contract_id);if(!contract)throw Error("Contrato fuera del expediente");
  const k=c.id+":"+contract.id,months=declaredMonths(c.label),p=campaignPlan(c.label),monthly=val(contract.net_budget);
  if(!groups.has(k))groups.set(k,{id:c.id,name:p.name||c.label,contractId:contract.id,contract:contract.name,status:c.status,createdAt:c.created_at,months,budget:months!==null&&monthly!==null?months*monthly:null,sites:[]});
  const survey=surveyMap.get(c.id+":"+s.id),confirmed=survey?.status==="Confirmada";
  const lines=(survey?.survey_lines||[]).map((l:any)=>({id:l.material_id,name:first(l.materials)?.name||"Material",unit:first(l.materials)?.unit||"",maximum:val(l.authorized_qty),remainder:confirmed&&p.mode!=="direct"?val(l.physical_remainder):null,required:confirmed?val(l.shortage_qty):null,price:val(l.unit_net_price)}));
  const projected=lines.length?sum(lines,l=>l.maximum===null||l.price===null?null:l.maximum*l.price):null,required=confirmed&&lines.length?sum(lines,l=>l.required===null||l.price===null?null:l.required*l.price):null;
  const docs=(docMap.get(c.id+":"+s.id)||[]).map(d=>{const final=!!d.delivered_at&&finalStates.includes(d.status),items=(d.dispatch_lines||[]).map((l:any)=>({id:l.material_id,name:first(l.materials)?.name||"Material",required:val(l.required_qty),delivered:final?val(l.delivered_qty):null,price:val(first(l.materials)?.current_net_price)}));return{id:d.id,number:d.internal_number||d.guide_number||"Guía",status:d.status,date:d.delivered_at,final,net:final?sum(items,l=>l.delivered===null||l.delivered>0&&l.price===null?null:l.delivered*(l.price??0)):null,items}});
  const delivered=sum(docs.filter(d=>d.final),d=>d.net);
  const lastDate=docs.filter(d=>d.final&&d.date&&d.status!=="Rechazado/No entregado"&&d.items.some((l:{delivered:number|null})=>(l.delivered??0)>0)).map(d=>String(d.date).slice(0,10)).sort().at(-1);
  const next=lastDate&&months&&latest.get(s.id)?.id===c.id?nextSupplyDate(lastDate,months):null,days=next?daysUntil(next,today):null,lead=Number.isInteger(p.planningLeadDays)&&p.planningLeadDays!>=1&&p.planningLeadDays!<=90?p.planningLeadDays!:30;
  groups.get(k).sites.push({id:s.id,name:s.name,status:m.status,projected,required,delivered,lines,docs,next,days,lead});
 }
 return [...groups.values()].map(g=>({...g,projected:sum(g.sites,s=>s.projected),required:sum(g.sites,s=>s.required),delivered:sum(g.sites,s=>s.delivered)})).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
}
