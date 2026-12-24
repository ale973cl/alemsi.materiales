export type FinancePurchaseAssociation={clientId:string|null;client:string|null;contract:string|null;campaign:string|null};
export type PurchaseContext={clients:{id:string;legal_name:string;contracts?:{id:string;name:string}[]}[];supplyRuns:{id:string;contract_id:string|null;campaign_id:string|null;campaigns?:{id:string;label:string;contract_id?:string|null}|{id:string;label:string;contract_id?:string|null}[]|null}[]};
function first<T>(v:T|T[]|null|undefined):T|undefined{return Array.isArray(v)?v[0]:v??undefined;}
const name=(label:string)=>{try{return JSON.parse(label)?.name||label}catch{return label}};
export function invoiceAssociation(purchase:{purchase_orders?:{supply_run_id?:string|null}|{supply_run_id?:string|null}[]|null},context:PurchaseContext):FinancePurchaseAssociation{
 const runId=first(purchase.purchase_orders)?.supply_run_id;
 const run=context.supplyRuns.find(r=>r.id===runId);
 const campaign=first(run?.campaigns);
 const selected=run?.contract_id||campaign?.contract_id;
 const conflict=Boolean(run?.contract_id&&campaign?.contract_id&&run.contract_id!==campaign.contract_id);
 const matching=conflict||!selected?[]:context.clients.flatMap(client=>(client.contracts||[]).filter(c=>c.id===selected).map(c=>({client,c})));
 const match=matching.length===1?matching[0]:null;
 return {clientId:match?.client.id??null,client:match?.client.legal_name??null,contract:match?.c.name??null,campaign:campaign?name(campaign.label):null};
}
export function purchaseMatchesFilters(r:{supplier_id?:string|null;document_date?:string|null},association:FinancePurchaseAssociation,filter:{supplier:string;client:string;from:string;to:string}){
 const date=r.document_date?.slice(0,10)||"";
 return (!filter.supplier||r.supplier_id===filter.supplier)&&(!filter.client||(filter.client==="unassigned"?association.clientId===null:association.clientId===filter.client))&&(!filter.from||Boolean(date&&date>=filter.from))&&(!filter.to||Boolean(date&&date<=filter.to));
}
