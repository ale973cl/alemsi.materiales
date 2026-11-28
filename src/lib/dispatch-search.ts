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
