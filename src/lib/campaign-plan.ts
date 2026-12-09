export type CampaignPlan={quantityBasis?:"monthly";months?:number;coverageStartMonth?:string;mode?:"direct"|"survey";periodicity?:string;name?:string;planningLeadDays?:number};
export function campaignPlan(label:string):CampaignPlan{try{return JSON.parse(label)||{}}catch{return{}}}
export function isMonthlyPlan(label:string){return campaignPlan(label).quantityBasis==="monthly";}
export function isDirectPlan(label:string){const p=campaignPlan(label);return p.quantityBasis==="monthly"&&p.mode==="direct";}
export function openSurveyCampaignIds(rows:readonly {id:string;label:string;status:string}[]){
 return [...new Set(rows.filter(row=>row.status==="Abierta"&&campaignPlan(row.label).mode!=="direct"&&!isDirectPlan(row.label)).map(row=>row.id))];
}
export function validMonths(value:unknown):number|null{const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=24?n:null}
export function normalizedSearch(value:string){return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-CL").trim();}
export function nextSupplyDate(date:string,months:number){if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!validMonths(months))throw Error("Fecha o período inválido");const d=new Date(date+"T00:00:00Z");if(d.toISOString().slice(0,10)!==date)throw Error("Fecha inválida");const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);const max=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,max));return d.toISOString().slice(0,10);}

export const coverageMonthsEs=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"] as const;
export function campaignCoverage(start:unknown,duration:unknown) {
 if(typeof start!=="string"||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(start))return null;
 const months=validMonths(duration);if(months===null)return null;
 const [year,month]=start.split("-").map(Number);
 const end=new Date(Date.UTC(year,month-2+months,1));
 const lastYear=end.getUTCFullYear(),lastMonth=end.getUTCMonth(),initial=coverageMonthsEs[month-1],final=coverageMonthsEs[lastMonth];
 const label=months===1?`${initial} de ${year}`:year===lastYear?`${initial} a ${final} de ${year}`:`${initial} de ${year} a ${final} de ${lastYear}`;
 return {startMonth:start,endMonth:end.toISOString().slice(0,7),label};
}
