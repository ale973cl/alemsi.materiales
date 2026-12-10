import {campaignPlan,nextSupplyDate} from "./campaign-plan.ts";
import {declaredMonths} from "./campaign-finance-reference.ts";
import {daysUntil} from "./central-calendar.ts";
const first=(v:any)=>Array.isArray(v)?v[0]:v;
const val=(v:unknown)=>v===null||v===undefined||v===""?null:Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const sum=(xs:any[],f:(x:any)=>number|null)=>{let t=0;for(const x of xs){const n=f(x);if(n===null)return null;t+=n}return t};
const periodicity=(months:number|null)=>months===null?"Sin periodicidad":({1:"Mensual",2:"Bimestral",3:"Trimestral",4:"Cuatrimestral",6:"Semestral"} as Record<number,string>)[months]??`${months} meses`;
const average=(amount:number|null,months:number|null)=>amount===null||months===null?null:amount/months;
const moneyDelta=(budget:number|null,planned:number|null)=>budget===null||planned===null?null:Math.round((budget-planned)*100)/100;
import {deliveryLineCost,financeDeliveryFinal,totalFinanceCosts} from "./dispatch-finance-cost.ts";
export function buildClientFinanceReport(contracts:any[],sites:any[],memberships:any[],surveys:any[],guides:any[],today:string){
 const byContract=new Map(contracts.map(x=>[x.id,x])),bySite=new Map(sites.map(x=>[x.id,x]));
 const surveyMap=new Map(surveys.map(s=>[s.campaign_id+":"+s.installation_id,s]));
 const docMap=new Map<string,any[]>();for(const d of guides){if(!bySite.has(d.installation_id)||d.status==="Anulado")continue;const c=d.campaign_id||String(d.observations||"").match(/CAMPAÑA:([0-9a-f-]{36})/i)?.[1];if(!c)continue;const k=c+":"+d.installation_id,a=docMap.get(k)||[];a.push(d);docMap.set(k,a);}
 const groups=new Map<string,any>(),latest=new Map<string,{id:string;date:string}>();
 for(const m of memberships){const c=first(m.campaigns);if(!c||!bySite.has(m.installation_id))continue;const old=latest.get(m.installation_id);if(!old||String(c.created_at)>old.date)latest.set(m.installation_id,{id:c.id,date:String(c.created_at)})}
 for(const m of memberships){
  const c=first(m.campaigns),s=bySite.get(m.installation_id);if(!c||!s)throw Error("Relación de campaña incompleta");const contract=byContract.get(s.contract_id);if(!contract)throw Error("Contrato fuera del expediente");
  const k=c.id+":"+contract.id,months=declaredMonths(c.label),p=campaignPlan(c.label),monthly=val(contract.net_budget);
  if(!groups.has(k))groups.set(k,{id:c.id,name:p.name||c.label,contractId:contract.id,contract:contract.name,status:c.status,createdAt:c.created_at,months,periodicity:periodicity(months),coverageStartMonth:p.coverageStartMonth??null,monthlyBudget:monthly,budget:months!==null&&monthly!==null?months*monthly:null,sites:[]});
  const survey=surveyMap.get(c.id+":"+s.id),confirmed=survey?.status==="Confirmada";
  const lines=(survey?.survey_lines||[]).map((l:any)=>({id:l.material_id,name:first(l.materials)?.name||"Material",unit:first(l.materials)?.unit||"",maximum:val(l.authorized_qty),remainder:confirmed&&p.mode!=="direct"?val(l.physical_remainder):null,required:confirmed?val(l.shortage_qty):null,price:val(l.unit_net_price)}));
  const projected=lines.length?sum(lines,l=>l.maximum===null||l.price===null?null:l.maximum*l.price):null,required=confirmed&&lines.length?sum(lines,l=>l.required===null||l.price===null?null:l.required*l.price):null;
  const docs=(docMap.get(c.id+":"+s.id)||[]).map(d=>{const final=financeDeliveryFinal(d),items=(d.dispatch_lines||[]).map((l:any)=>{const cost=final?deliveryLineCost(l):null;return {id:l.material_id,name:first(l.materials)?.name||"Material",required:val(l.required_qty),delivered:cost?.qty??null,price:cost?.price??null,unit:cost?.unit??null,costVersion:cost?.version??null,net:cost?.net??null,clientId:cost?.clientId??null,centerId:cost?.centerId??null,centerName:cost?.centerName??null};});return{id:d.id,number:d.internal_number||d.guide_number||"Guía",status:d.status,date:d.delivered_at,final,net:final&&items.length?totalFinanceCosts(items.map((l:{net:number|null})=>l.net)):null,items}});
  const delivered=sum(docs.filter(d=>d.final),d=>d.net);
  const lastDate=docs.filter(d=>d.final&&d.date&&d.status!=="Rechazado/No entregado"&&d.items.some((l:{delivered:number|null})=>(l.delivered??0)>0)).map(d=>String(d.date).slice(0,10)).sort().at(-1);
  const next=lastDate&&months&&latest.get(s.id)?.id===c.id?nextSupplyDate(lastDate,months):null,days=next?daysUntil(next,today):null,lead=Number.isInteger(p.planningLeadDays)&&p.planningLeadDays!>=1&&p.planningLeadDays!<=90?p.planningLeadDays!:30;
  groups.get(k).sites.push({id:s.id,name:s.name,status:m.status,projected,monthlyProjected:average(projected,months),required,delivered,lines,docs,next,days,lead});
 }
 return [...groups.values()].map(g=>{
  const projected=sum(g.sites,s=>s.projected),monthlyProjected=average(projected,g.months);
  return {...g,projected,monthlyProjected,monthlyDifference:moneyDelta(g.monthlyBudget,monthlyProjected),required:sum(g.sites,s=>s.required),delivered:sum(g.sites,s=>s.delivered)};
 }).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
}

type MonthlyCampaign={id:string;contractId:string;contract:string;status:string;months:number|null;coverageStartMonth:string|null;monthlyBudget:number|null;sites:{id:string;monthlyProjected:number|null}[]};

// A client's campaigns can use different durations. Charge each site only to
// the calendar months it covers. Never pool budgets or add the same site twice.
export function buildMonthlyBudgetSummary(campaigns:MonthlyCampaign[]){
 const groups=new Map<string,{contractId:string;contract:string;month:string;budget:number|null;installations:Map<string,number|null>;campaignIds:Set<string>;overlaps:Set<string>}>();
 let withoutCoverage=0;
 for(const c of campaigns){
  if(["Anulada","Cancelada"].includes(c.status))continue;
  const start=c.coverageStartMonth,months=c.months;
  if(!start||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(start)||months===null||!Number.isInteger(months)||months<1||months>24){withoutCoverage++;continue}
  const date=new Date(start+"-01T00:00:00Z");
  for(let i=0;i<months;i++,date.setUTCMonth(date.getUTCMonth()+1)){
   const month=date.toISOString().slice(0,7),key=c.contractId+":"+month;
   if(!groups.has(key))groups.set(key,{contractId:c.contractId,contract:c.contract,month,budget:c.monthlyBudget,installations:new Map(),campaignIds:new Set(),overlaps:new Set()});
   const row=groups.get(key)!;
   if(row.campaignIds.has(c.id))continue;
   row.campaignIds.add(c.id);
   for(const site of c.sites){
    if(row.installations.has(site.id)){row.overlaps.add(site.id);continue}
    row.installations.set(site.id,site.monthlyProjected);
   }
  }
 }
 return {withoutCoverage,rows:[...groups.values()].map(({installations,campaignIds,overlaps,...row})=>{
  const projected=overlaps.size?null:sum([...installations.values()],n=>n);
  return {...row,projected,difference:moneyDelta(row.budget,projected),installationCount:installations.size,overlaps:overlaps.size,campaignCount:campaignIds.size};
 }).sort((a,b)=>b.month.localeCompare(a.month)||a.contract.localeCompare(b.contract))};
}
