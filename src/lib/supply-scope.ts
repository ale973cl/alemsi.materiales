export type SupplyScope={kind:"list"}|{kind:"invalid"}|{kind:"campaign";campaignId:string}|{kind:"site";campaignId:string;installationId:string};

const isId=(value:unknown):value is string=>typeof value==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export function parseSupplyScope(campaign:unknown,installation:unknown):SupplyScope{
 if(campaign===undefined&&installation===undefined)return {kind:"list"};
 if(!isId(campaign))return {kind:"invalid"};
 if(installation===undefined)return {kind:"campaign",campaignId:campaign};
 return isId(installation)?{kind:"site",campaignId:campaign,installationId:installation}:{kind:"invalid"};
}

export function supplyNeedsHref(campaignId:string,installationId?:string){
 const params=new URLSearchParams({vista:"consolidado",campana:campaignId});
 if(installationId)params.set("instalacion",installationId);
 return "/?"+params.toString();
}

export function confirmedSupplyForSite<T extends {campaign_id:string;installation_id:string;status:string}>(rows:T[],scope:Extract<SupplyScope,{kind:"site"}>){
 return rows.filter(row=>row.status==="Confirmada"&&row.campaign_id===scope.campaignId&&row.installation_id===scope.installationId);
}
