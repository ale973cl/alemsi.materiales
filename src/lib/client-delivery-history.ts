import {santiagoDate} from "./central-calendar.ts";
import {FINAL_DELIVERY_STATES,type Site} from "./installation-delivery-report.ts";

export type HistoricalDelivery={id:string;installation_id:string|null;product_name_source:string|null;quantity:number|null;period_label:string|null;source_sheet:string|null;delivery_date:string|null};
export type ClientGuide={id:string;installation_id:string;campaign_id:string|null;guide_number:string|null;internal_number:string|null;status:string;delivered_at:string|null};
export type CampaignName={id:string;label:string};
const matchesPeriod=(date:string|null,from:string,to:string,local=false)=>{
 if(!date)return true;
 const parsed=new Date(date);
 if(!Number.isFinite(parsed.valueOf()))return true;
 const month=local?date.slice(0,7):santiagoDate(parsed).slice(0,7);
 return month>=from&&month<=to;
};
function campaignTitle(label:string){
 try{const value=JSON.parse(label);if(typeof value?.name==="string")return value.name;}catch{}
 return label;
}
export function clientDeliveryHistory(sites:Site[],guides:ClientGuide[],historical:HistoricalDelivery[],campaigns:CampaignName[],from:string,to:string){
 const visibleSites=new Map(sites.map(s=>[s.id,s]));
 const titles=new Map(campaigns.map(c=>[c.id,campaignTitle(c.label)]));
 const entries=new Map([...visibleSites.keys()].map(id=>[id,{guides:[] as (ClientGuide&{campaignName:string|null})[],historical:[] as HistoricalDelivery[]}]));
 const seenGuides=new Set<string>(),seenHistorical=new Set<string>();
 for(const g of guides){
  const entry=entries.get(g.installation_id);
  if(!entry||seenGuides.has(g.id)||!FINAL_DELIVERY_STATES.includes(g.status)||!matchesPeriod(g.delivered_at,from,to))continue;
  entry.guides.push({...g,campaignName:g.campaign_id?titles.get(g.campaign_id)||"Campaña asociada":null});seenGuides.add(g.id);
 }
 for(const h of historical){
  const entry=h.installation_id?entries.get(h.installation_id):undefined;
  if(!entry||seenHistorical.has(h.id)||!matchesPeriod(h.delivery_date,from,to,true))continue;
  entry.historical.push(h);seenHistorical.add(h.id);
 }
 return [...visibleSites.values()].map(s=>({installationId:s.id,installationName:s.name,...entries.get(s.id)!}));
}
