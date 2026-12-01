export type SearchScope={q:string;client:string;contract:string;installation:string;region:string;campaign:string};
export type DispatchSearchRecord={clientId:string;contractId:string;installationId:string;region:string;campaignId:string;searchText:string};
export function matchesDispatchSearch(record:DispatchSearchRecord,filters:SearchScope):boolean{
 const search=String(record.searchText||"").toLocaleLowerCase("es-CL");
 return (!filters.client||record.clientId===filters.client)
  &&(!filters.contract||record.contractId===filters.contract)
  &&(!filters.installation||record.installationId===filters.installation)
  &&(!filters.region||record.region===filters.region)
  &&(!filters.campaign||record.campaignId===filters.campaign)
  &&(!filters.q||search.includes(filters.q.trim().toLocaleLowerCase("es-CL")));
}

export type DispatchFacet="campaign"|"client"|"contract"|"installation"|"region"|"guide"|"route"|"material"|"family"|"supplier"|"city"|"status"|"order"|"invoice";
export type DispatchTag={kind:DispatchFacet;id:string;label:string;detail?:string};
export type DispatchContextRecord={tags:DispatchTag[];text:string};
export const normalizeDispatchText=(v:unknown)=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-CL").trim();
export const sameDispatchTag=(a:DispatchTag,b:DispatchTag)=>a.kind===b.kind&&a.id===b.id;
export function matchesDispatchContext(record:DispatchContextRecord,tags:DispatchTag[],query=""){
 const kinds=[...new Set(tags.map(t=>t.kind))];
 return kinds.every(k=>tags.some(t=>t.kind===k&&record.tags.some(r=>sameDispatchTag(r,t))))&&normalizeDispatchText(record.text+" "+record.tags.map(t=>t.label+" "+(t.detail||"")).join(" ")).includes(normalizeDispatchText(query));
}
export function dispatchContextOptions(records:DispatchContextRecord[],tags:DispatchTag[],query:string){
 const map=new Map<string,DispatchTag>(),q=normalizeDispatchText(query);
 if(!q)return [];
 for(const r of records)for(const t of r.tags){
  if(!t.id||!t.label||tags.some(x=>sameDispatchTag(x,t)))continue;
  if(!matchesDispatchContext(r,tags.filter(x=>x.kind!==t.kind)))continue;
  if(!normalizeDispatchText(t.label+" "+(t.detail||"")).includes(q))continue;
  map.set(t.kind+":"+t.id,t);
 }
 return [...map.values()].sort((a,b)=>Number(!normalizeDispatchText(a.label).startsWith(q))-Number(!normalizeDispatchText(b.label).startsWith(q))||a.label.localeCompare(b.label,"es")).slice(0,8);
}
export function campaignIdForDispatch(d:{campaign_id?:string|null;observations?:string|null}){return d.campaign_id||String(d.observations||"").match(/CAMPAÑA:([0-9a-f-]{36})/i)?.[1]||""}

export function contextTag(kind:DispatchFacet,id:unknown,label:unknown,detail?:unknown):DispatchTag[]{
 const i=String(id??"").trim(),l=String(label??"").trim();
 return i&&l?[{kind,id:i,label:l,detail:detail==null?undefined:String(detail)}]:[];
}
export function materialSearchContext(m:{id?:unknown;material_id?:unknown;name?:unknown;family?:unknown;presentation?:unknown;unit?:unknown;supplier_code?:unknown}):DispatchContextRecord{
 return {text:[m.name,m.family,m.presentation,m.unit,m.supplier_code].join(" "),tags:[...contextTag("material",m.id??m.material_id,m.name,[m.presentation,m.supplier_code].filter(Boolean).join(" · ")),...contextTag("family",m.family,m.family)]};
}
export function installationSearchContext(i:{id?:unknown;name?:unknown;region?:unknown;city?:unknown;commune?:unknown;address?:unknown},c:{id?:unknown;name?:unknown},cl:{id?:unknown;legal_name?:unknown;rut?:unknown}):DispatchContextRecord{
 return {text:[i.name,i.region,i.city,i.commune,i.address,c.name,cl.legal_name,cl.rut].join(" "),tags:[...contextTag("installation",i.id,i.name,[cl.legal_name,c.name].filter(Boolean).join(" · ")),...contextTag("region",normalizeDispatchText(i.region),i.region),...contextTag("city",normalizeDispatchText(i.city||i.commune),i.city||i.commune),...contextTag("contract",c.id,c.name,cl.legal_name),...contextTag("client",cl.id,cl.legal_name,cl.rut)]};
}
