export type CampaignPlan={quantityBasis?:"monthly";months?:number;coverageStartMonth?:string;mode?:"direct"|"survey";periodicity?:string;name?:string;planningLeadDays?:number};
export function campaignPlan(label:string):CampaignPlan{try{return JSON.parse(label)||{}}catch{return{}}}
export function isMonthlyPlan(label:string){return campaignPlan(label).quantityBasis==="monthly";}
export function isDirectPlan(label:string){const p=campaignPlan(label);return p.quantityBasis==="monthly"&&p.mode==="direct";}
export function validMonths(value:unknown):number|null{const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=24?n:null}
export function normalizedSearch(value:string){return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-CL").trim();}
export function nextSupplyDate(date:string,months:number){if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!validMonths(months))throw Error("Fecha o período inválido");const d=new Date(date+"T00:00:00Z");if(d.toISOString().slice(0,10)!==date)throw Error("Fecha inválida");const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);const max=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,max));return d.toISOString().slice(0,10);}
