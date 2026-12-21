import {isIncludedAssignment,type MaterialAssignment} from "./material-profile-effective.ts";

export type InstallationPeriodAssignment=MaterialAssignment & {contract_id:string;campaign_quantity_span_months?:number|null;materials?:{active?:boolean}|{active?:boolean}[]|null};

function effectiveSiteRows(rows:readonly InstallationPeriodAssignment[],siteId:string) {
 const selected=new Map<string,InstallationPeriodAssignment>();
 // Rows arrive from oldest to newest. A site override, including zero,
 // always wins over the contract-wide row.
 for(const row of rows){
  if(row.installation_id&&row.installation_id!==siteId)continue;
  if(!selected.get(row.material_id)?.installation_id||row.installation_id===siteId)selected.set(row.material_id,row);
 }
 return [...selected.values()].filter(r=>isIncludedAssignment(r)&&Number.isFinite(Number(r.authorized_qty))&&Number(r.authorized_qty)>0&&(Array.isArray(r.materials)?r.materials[0]:r.materials)?.active!==false);
}

export function siteCampaignSpans(rows:readonly InstallationPeriodAssignment[],siteId:string):number[]{
 return [...new Set(effectiveSiteRows(rows,siteId).map(row=>row.campaign_quantity_span_months??1))].sort((a,b)=>a-b);
}

export function supportsCampaignCoverage(spans:readonly number[]|undefined,months:number):boolean{
 return Boolean(spans?.length&&spans.every(span=>span===1||span===months));
}

export function siteCampaignPeriod(rows:readonly InstallationPeriodAssignment[],siteId:string):number|null {
 const effective=effectiveSiteRows(rows,siteId);
 if(!effective.length)return null;
 const spans=new Set(effective.map(r=>r.campaign_quantity_span_months));
 if(spans.size!==1)return null;
 const [span]=spans;
 return typeof span==="number"&&Number.isInteger(span)&&span>=1&&span<=4?span:null;
}

export const siteCampaignPeriodName=(span:number|null|undefined)=>span?({1:"Mensual",2:"Bimestral",3:"Trimestral",4:"Cuatrimestral"} as Record<number,string>)[span]??"Sin periodicidad definida":"Sin periodicidad definida";
