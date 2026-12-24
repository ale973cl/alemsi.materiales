import {parseSupplyScope} from "@/lib/supply-scope";
import {operationalView} from "@/lib/operational-view";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import OperationalApp from "@/components/OperationalApp";
import type {BusinessCenter} from "@/lib/business-centers";
import {loadInstallationDirectory} from "@/lib/installation-directory";
import type {ContactRow} from "@/components/modules/InstallationContacts";
import {openSurveyCampaignIds} from "@/lib/campaign-plan";
import {dispatchInProcessStatuses,dispatchInTransitStatus,summarizeDeliveries,type HomeInsights} from "@/lib/home-insights";
import {buildBudgetReport,type BudgetReport} from "@/lib/material-budget-report";

const MATERIAL_CATALOG_VIEWS=["material_master_catalog"] as const;
const first=(row:any,keys:string[])=>keys.map(key=>row?.[key]).find(value=>value!==undefined&&value!==null);
const clean=(value:any)=>String(value??"").trim().toLocaleLowerCase("es-CL").replace(/\s+/g," ");

const loadMaterialCatalog=async(supabase:any)=>{
 let lastError:any=null;
 for(const view of MATERIAL_CATALOG_VIEWS){
  const result=await supabase.from(view).select("*").eq("active",true).order("family").order("product");
  if(!result.error){
   const source=(result.data||[]).map((row:any)=>({
    id:first(row,["id","material_id"]),family:first(row,["family","family_name","familia"]),
    supplier:first(row,["supplier","supplier_name","provider","provider_name","proveedor"]),
    supplier_code:first(row,["supplier_code","code","codigo"]),
    product:first(row,["product","product_name","material","material_name","name","producto"]),
    presentation:first(row,["presentation","presentacion"]),unit:first(row,["unit","unidad"]),
    net_value:first(row,["net_value","current_net_price","unit_price_net","price_net","valor_neto"]),
    availability:first(row,["availability","available_quantity","available_stock","stock","disponibilidad"])
   }));
   const unique=new Map<string,any>();
   for(const row of source){
    const code=clean(row.supplier_code);
    const key=code?`code|${clean(row.supplier)}|${code}`:`product|${clean(row.family)}|${clean(row.product)}|${clean(row.presentation)}|${clean(row.unit)}|${clean(row.supplier)}`;
    const current=unique.get(key);
    if(!current){unique.set(key,{...row,duplicate_count:1});continue}
    unique.set(key,{...current,family:current.family||row.family,supplier:current.supplier||row.supplier,supplier_code:current.supplier_code||row.supplier_code,product:current.product||row.product,presentation:current.presentation||row.presentation,unit:current.unit||row.unit,net_value:current.net_value??row.net_value,availability:Number(current.availability||0)+Number(row.availability||0),duplicate_count:current.duplicate_count+1});
   }
   return{rows:[...unique.values()],sourceCount:source.length,error:null};
  }
  lastError=result.error;
 }
 const fallback=await supabase.from("materials").select("id,family,name,presentation,unit,supplier_code,current_net_price,active").eq("active",true).order("family").order("name");
 if(!fallback.error){
  const rows=(fallback.data||[]).map((row:any)=>({id:row.id,family:row.family,supplier:null,supplier_code:row.supplier_code,product:row.name,presentation:row.presentation,unit:row.unit,net_value:row.current_net_price,availability:0,duplicate_count:1}));
  return{rows,sourceCount:rows.length,error:null};
 }
 return{rows:[],sourceCount:0,error:lastError?.message||fallback.error?.message||"El maestro no está accesible para este perfil."};
};

const count=async(supabase:any,table:string,filter?:[string,string]):Promise<number|null>=>{
 let query=supabase.from(table).select("*",{count:"exact",head:true});
 if(filter)query=query.eq(filter[0],filter[1]);
 const {count:value,error}=await query;
 return error||value===null?null:value;
};

const countStatuses=async(supabase:any,table:string,states:string[]):Promise<number|null>=>{
 const {count:value,error}=await supabase.from(table).select("id",{count:"exact",head:true}).in("status",states);
 return error||value===null?null:value;
};

const loadConfirmedSurveys=(supabase:any)=>supabase.from("surveys")
 .select("id,campaign_id,installation_id,status,confirmed_at,shortage_net,campaigns(id,label,status),installations(id,name,region,contracts(id,name,clients(id,legal_name))),survey_lines(id,material_id,authorized_qty,physical_remainder,shortage_qty,unit_net_price,line_net,materials(id,name,family,presentation,unit,supplier_code))")
 .eq("status","Confirmada").order("confirmed_at",{ascending:false});

const loadActiveCampaigns=async(supabase:any)=>{
 const {data:campaigns,error}=await supabase.from("campaigns")
  .select("id,label,status,created_at,operational_closed_at,campaign_installations(campaign_id,installation_id,status,justification,installations(id,name,region,city,commune,contract_id,contracts(id,name,clients(id,legal_name))))")
  .eq("status","Abierta").order("created_at",{ascending:false});
 if(error)return{data:[],error};
 const contractIds=[...new Set((campaigns||[]).flatMap((campaign:any)=>(campaign.campaign_installations||[]).map((row:any)=>row.installations?.contract_id).filter(Boolean)))];
 if(!contractIds.length)return{data:campaigns||[],error:null};
 const {data:profiles,error:profileError}=await supabase.from("contract_materials")
  .select("id,contract_id,installation_id,material_id,authorized,authorized_qty,coverage_status,materials(id,name,family,presentation,unit,current_net_price)")
  .in("contract_id",contractIds);
 if(profileError)return{data:campaigns||[],error:profileError};
 const byContract=new Map<string,any[]>();
 for(const row of profiles||[]){const list=byContract.get(row.contract_id)||[];list.push(row);byContract.set(row.contract_id,list)}
 const merged=(campaigns||[]).map((campaign:any)=>({...campaign,campaign_installations:(campaign.campaign_installations||[]).map((row:any)=>{
  const installation=row.installations;
  const contract=installation?.contracts;
  return{...row,installations:installation?{...installation,contracts:contract?{...contract,contract_materials:byContract.get(installation.contract_id)||[]}:contract}:installation};
 })}));
 return{data:merged,error:null};
};

const loadDispatches=(supabase:any)=>supabase.from("dispatches")
 .select("id,campaign_id,installation_id,guide_number,internal_number,status,observations,parent_dispatch_id,recipient_name,recipient_email,recipient_phone,recipient_rut,recipient_role,recipient_signature,created_at,prepared_at,ready_at,in_transit_at,dispatched_at,delivered_at,cancelled_at,cancellation_reason,email_status,storage_status,complementary_dispatches:dispatches!parent_dispatch_id(id,status,internal_number,guide_number),delivery_route_dispatches(delivery_routes(status)),installations(id,name,address,region,city,commune,delivery_contact_name,delivery_email,delivery_phone,contracts(id,name,code,clients(id,legal_name,rut))),dispatch_lines(*,materials(id,family,name,supplier_code,presentation,unit))")
 .order("created_at",{ascending:false}).order("id",{ascending:false});

export default async function Page({searchParams}:{searchParams:Promise<{vista?:string;campana?:string|string[];instalacion?:string|string[];cliente?:string;modo?:string;guiaEstado?:string}>}){
 const {vista,campana,instalacion,cliente,modo,guiaEstado}=await searchParams;
 const guideFilter=guiaEstado==="conforme"||guiaEstado==="incidencia"||guiaEstado==="todas"?guiaEstado:null;
 const view=operationalView(vista);
 const supplyScope=view==="consolidado"?parseSupplyScope(campana,instalacion):undefined;
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)redirect("/login");
 let {data:profile}=await supabase.from("user_profiles").select("id,full_name,email,role,active").eq("id",user.id).maybeSingle();
 if(!profile){
  await supabase.rpc("ensure_my_profile");
  ({data:profile}=await supabase.from("user_profiles").select("id,full_name,email,role,active").eq("id",user.id).maybeSingle());
 }
 if(!profile?.active)return <main className="blocked"><h1>Acceso pendiente</h1><p>Tu usuario existe, pero todavía no está habilitado por Administración.</p></main>;

 let budgetReport:BudgetReport|null=null;
 let homeInsights:HomeInsights={deliveries:null,budgets:null};
 let summary:Record<"clients"|"installations"|"materials"|"openCampaigns"|"pendingSurveys"|"openPOs"|"partialReceipts"|"openDispatches"|"inTransitDispatches"|"financePending",number|null>={clients:0,installations:0,materials:0,openCampaigns:0,pendingSurveys:0,openPOs:0,partialReceipts:0,openDispatches:0,inTransitDispatches:0,financePending:0};
 let campaigns:any[]=[];
 let activeCampaigns:any[]=[];
 let consolidatedSurveys:any[]=[];
 let dispatches:any[]=[];
 let materialCatalog:any[]=[];
 let materialCatalogSourceCount=0;
 let materialCatalogError:string|null=null;
 let masterMaterialCatalog:any[]=[];
 let clientInstallations:any[]=[];
 let masterClientInstallations:any[]=[];
 let directoryContacts:ContactRow[]=[],directoryError=false;
 let users:any[]=[];
 let businessCenters:BusinessCenter[]|null=null;

 if(view==="inicio"){
  const values=await Promise.all([
   count(supabase,"clients",["active","true"]),count(supabase,"installations",["active","true"]),count(supabase,"materials",["active","true"]),
   count(supabase,"campaigns",["status","Abierta"]),
   count(supabase,"purchase_orders",["status","Emitida"]),count(supabase,"receipts",["status","Parcial"]),
   countStatuses(supabase,"dispatches",dispatchInProcessStatuses),count(supabase,"dispatches",["status",dispatchInTransitStatus]),count(supabase,"finance_movements",["status","Pendiente"])
  ]);
  summary={clients:values[0],installations:values[1],materials:values[2],openCampaigns:values[3],pendingSurveys:null,openPOs:values[4],partialReceipts:values[5],openDispatches:values[6],inTransitDispatches:values[7],financePending:values[8]};
  const [contractResult,campaignResult,deliveriesResult,openCampaignResult]=await Promise.all([
   supabase.from("contracts").select("id,name,net_budget,clients(id,legal_name)").eq("active",true).limit(500),
   supabase.from("campaigns").select("id,label").limit(1000),
   supabase.from("dispatches").select("id,campaign_id,status,created_at,delivered_at,observations,installations(id,contracts(id,clients(id,legal_name)))").order("created_at",{ascending:false}).order("id",{ascending:false}).limit(1001),
   supabase.from("campaigns").select("id,label,status").eq("status","Abierta")
  ]);
  if(!openCampaignResult.error){
   const ids=openSurveyCampaignIds(openCampaignResult.data||[]);
   homeInsights.surveyCampaignIds=ids;
   if(!ids.length)summary.pendingSurveys=0;
   else {
    const result=await supabase.from("campaign_installations").select("installation_id",{count:"exact",head:true}).eq("status","Pendiente").in("campaign_id",ids);
    if(!result.error)summary.pendingSurveys=result.count??0;
   }
  }
  if(!contractResult.error)homeInsights.budgets=(contractResult.data||[]).map((row:any)=>{const client=Array.isArray(row.clients)?row.clients[0]:row.clients;return {id:String(row.id),contract:String(row.name||"Contrato sin nombre"),client:String(client?.legal_name||"Sin cliente"),netBudget:row.net_budget===null?null:Number(row.net_budget)}}).sort((a:any,b:any)=>a.client.localeCompare(b.client,"es"));
  if(!campaignResult.error&&!deliveriesResult.error){
   const visible=(deliveriesResult.data||[]).slice(0,1000);
   homeInsights.deliveries=summarizeDeliveries(visible,campaignResult.data||[],(deliveriesResult.data||[]).length>1000);
  }

 }

 if(view==="campañas"){
  const [campaignResult,clientsResult]=await Promise.all([
   supabase.from("campaigns").select("id,label,status,created_at,operational_closed_at,contracts(name,clients(legal_name)),campaign_installations(campaign_id,installation_id,status,justification,installations(id,name,region,city,commune,contracts(id,name,clients(id,legal_name))))").order("created_at",{ascending:false}),
   supabase.from("clients").select("id,legal_name,rut,business_center,contracts!inner(id,name,code,net_budget,rules,active,installations(id,name,address,region,city,commune,surface_m2,collaborator_count,delivery_contact_name,delivery_email,delivery_phone,phone,general_email,active))").eq("active",true).eq("contracts.active",true).eq("contracts.installations.active",true).order("legal_name")
  ]);
  campaigns=campaignResult.data||[];clientInstallations=clientsResult.data||[];
 }

 if(view==="matriz"&&["Admin Total","Gerencia","Admin"].includes(profile.role)){
  const clientsResult=await supabase.from("clients").select("id,legal_name,rut,business_center,contracts!inner(id,name,code,net_budget,rules,active,installations(id,name,address,region,city,commune,active))").eq("active",true).eq("contracts.active",true).eq("contracts.installations.active",true).order("legal_name");
  if(clientsResult.error)throw new Error("No fue posible cargar los contratos de planificación.");
  clientInstallations=clientsResult.data||[];
 }

 if(view==="levantamientos"){
  const [active,surveys]=await Promise.all([loadActiveCampaigns(supabase),loadConfirmedSurveys(supabase)]);
  if(active.error||surveys.error)throw new Error("No fue posible cargar los requerimientos");
  activeCampaigns=active.data||[];consolidatedSurveys=surveys.data||[];
  const ids=activeCampaigns.map(c=>c.id);
  if(ids.length){
   const planned=await supabase.from("surveys").select("campaign_id,installation_id,survey_lines(material_id,authorized_qty,unit_net_price,materials(id,name,family,presentation,unit))",{count:"exact"}).in("campaign_id",ids);
   if(planned.error||planned.count!==planned.data?.length)throw new Error("Programaciones incompletas; no se permiten conteos parciales");
   const bySite=new Map((planned.data||[]).map(s=>[s.campaign_id+":"+s.installation_id,s.survey_lines]));
   activeCampaigns=activeCampaigns.map(c=>({...c,campaign_installations:(c.campaign_installations||[]).map((r:any)=>({...r,planned_lines:bySite.get(c.id+":"+r.installation_id)||[]}))}));
  }
 }

 if(view==="consolidado"||view==="compras"){
  const query=loadConfirmedSurveys(supabase);
  if(supplyScope?.kind==="site")query.eq("campaign_id",supplyScope.campaignId).eq("installation_id",supplyScope.installationId);
  const surveys=supplyScope?.kind==="invalid"?{data:[],error:null}:await query;
  if(supplyScope?.kind==="site"&&surveys.error)throw new Error("No se pudieron cargar las necesidades de esta instalación");
  consolidatedSurveys=surveys.data||[];

 }

 if(view==="entregas"||view==="preparacion"){
  const [dispatchResult,campaignResult,clientsResult,catalogResult,usersResult]=await Promise.all([
   loadDispatches(supabase),
   supabase.from("campaigns").select("id,label,status,created_at,operational_closed_at,contracts(name,clients(legal_name)),campaign_installations(campaign_id,installation_id,status,justification,installations(id,name,region,city,commune,contracts(id,name,clients(id,legal_name))))").order("created_at",{ascending:false}),
   supabase.from("clients").select("id,legal_name,rut,business_center,contracts!inner(id,name,code,net_budget,rules,active,installations(id,name,address,region,city,commune,surface_m2,collaborator_count,delivery_contact_name,delivery_email,delivery_phone,phone,general_email,active))").eq("active",true).eq("contracts.active",true).eq("contracts.installations.active",true).order("legal_name"),
   loadMaterialCatalog(supabase),
   supabase.from("user_profiles").select("id,full_name,email,role,active,created_at").eq("active",true).order("full_name")
  ]);
  dispatches=dispatchResult.data||[];campaigns=campaignResult.data||[];clientInstallations=clientsResult.data||[];
  materialCatalog=catalogResult.rows;materialCatalogSourceCount=catalogResult.sourceCount;materialCatalogError=catalogResult.error;users=usersResult.data||[];
 }

 if(view==="directorio"){const result=await loadInstallationDirectory(supabase);directoryContacts=result.rows;directoryError=Boolean(result.error);}

 if(view==="clientes"){
  const [catalogResult,inactiveResult,clientsResult,campaignResult,usersResult]=await Promise.all([
   loadMaterialCatalog(supabase),
   supabase.from("materials").select("id,family,name,presentation,unit,supplier_code,current_net_price,active").eq("active",false).order("family").order("name"),
   supabase.from("clients").select("id,legal_name,rut,business_center,active,address,central_phone,central_email,tender_data,contracts(id,name,code,net_budget,start_date,end_date,rules,active,installations(id,name,address,region,city,commune,surface_m2,collaborator_count,base_data,delivery_contact_name,delivery_email,delivery_phone,phone,general_email,active))").order("legal_name"),
   supabase.from("campaigns").select("id,label,status,created_at,operational_closed_at,campaign_installations(campaign_id,installation_id,status,justification,installations(id,name))").order("created_at",{ascending:false}),
   supabase.from("user_profiles").select("id,full_name,email,role,active,created_at").order("full_name")
  ]);
  materialCatalog=catalogResult.rows;materialCatalogSourceCount=catalogResult.sourceCount;materialCatalogError=catalogResult.error;
  masterMaterialCatalog=[
   ...catalogResult.rows.map((row:any)=>({...row,active:true})),
   ...(inactiveResult.data||[]).map((row:any)=>({id:row.id,family:row.family,supplier:null,supplier_code:row.supplier_code,product:row.name,presentation:row.presentation,unit:row.unit,net_value:row.current_net_price,availability:0,duplicate_count:1,active:false}))
  ];
  masterClientInstallations=clientsResult.data||[];
  if(["Admin Total","Gerencia","Admin"].includes(profile.role)){
   const [centers,links]=await Promise.all([supabase.from("business_centers").select("id,name,rut").order("name"),supabase.from("clients").select("id,business_center_id").not("business_center_id","is",null)]);
   if(!centers.error&&!links.error){
    businessCenters=centers.data||[];
    const byClient=new Map((links.data||[]).map((row:{id:string;business_center_id:string})=>[row.id,row.business_center_id]));
    masterClientInstallations=masterClientInstallations.map(row=>({...row,business_center_id:byClient.get(row.id)??null}));
   }
  }
  campaigns=campaignResult.data||[];users=usersResult.data||[];
 }

 if(view==="maestro"&&["Admin Total","Gerencia","Admin"].includes(profile.role)){
  const [catalogResult,inactiveResult]=await Promise.all([
   loadMaterialCatalog(supabase),
   supabase.from("materials").select("id,family,name,presentation,unit,supplier_code,current_net_price,active").eq("active",false).order("family").order("name")
  ]);
  materialCatalog=catalogResult.rows;materialCatalogSourceCount=catalogResult.sourceCount;
  materialCatalogError=catalogResult.error||inactiveResult.error?.message||null;
  masterMaterialCatalog=[
   ...catalogResult.rows.map((row:any)=>({...row,active:true})),
   ...(inactiveResult.data||[]).map((row:any)=>({id:row.id,family:row.family,supplier:null,supplier_code:row.supplier_code,product:row.name,presentation:row.presentation,unit:row.unit,net_value:row.current_net_price,availability:0,duplicate_count:1,active:false}))
  ];
 }

 if(view==="finanzas"&&["Admin Total","Gerencia","Admin","Finanzas"].includes(profile.role)){
  const [result,customers]=await Promise.all([
   supabase.from("campaigns").select("id,label,status,campaign_installations(installation_id,installations(contracts(client_id)))",{count:"exact"}).order("created_at",{ascending:false}),
   supabase.from("clients").select("id,legal_name,rut,contracts(id,name,net_budget,active)",{count:"exact"}).order("legal_name")
  ]);
  if(result.error||customers.error||result.count!==result.data?.length||customers.count!==customers.data?.length)throw new Error("No fue posible consultar el expediente financiero completo");
  campaigns=result.data||[];clientInstallations=customers.data||[];
 }

 if(view==="presupuesto"&&["Admin Total","Gerencia","Admin","Finanzas"].includes(profile.role)){
  const [contracts,receipts,lines,purchaseLines,supplyLines,runs]=await Promise.all([
   supabase.from("contracts").select("id,client_id,name,net_budget,clients(legal_name)").order("name").limit(1001),
   supabase.from("receipts").select("id,inventory_posted,invoice_number,document_folio,invoice_date,document_date,received_at,created_at").eq("inventory_posted",true).limit(1001),
   supabase.from("receipt_lines").select("id,receipt_id,purchase_order_line_id,line_net").limit(1001),
   supabase.from("purchase_order_lines").select("id,supply_line_id").limit(1001),
   supabase.from("supply_lines").select("id,supply_run_id").limit(1001),
   supabase.from("supply_runs").select("id,contract_id").limit(1001)
  ]);
  const sources=[contracts,receipts,lines,purchaseLines,supplyLines,runs];
  const failures=sources.flatMap((r,i)=>r.error?["Error de acceso a "+["contratos","recepciones","líneas de factura","líneas de OC","líneas de abastecimiento","consolidados"][i]]:[]);
  if(sources.some(r=>(r.data||[]).length>1000))failures.push("El informe supera 1.000 registros por origen");
  if(failures.length)budgetReport={contracts:[],movements:[],unattributedNet:0,unattributedLines:0,errors:failures,loadedCount:0};
  else budgetReport=buildBudgetReport({contracts:contracts.data||[],receipts:receipts.data||[],lines:lines.data||[],purchaseLines:purchaseLines.data||[],supplyLines:supplyLines.data||[],runs:runs.data||[]});
 }

 return <OperationalApp key={view} initialTab={view} guideFilter={guideFilter} supplyScope={supplyScope} profile={profile} summary={summary} businessCenters={businessCenters} homeInsights={homeInsights} budgetReport={budgetReport}
  campaigns={campaigns} activeCampaigns={activeCampaigns} consolidatedSurveys={consolidatedSurveys}
  orders={[]} dispatches={dispatches} audit={[]}
  materialCatalog={materialCatalog} materialCatalogSourceCount={materialCatalogSourceCount} materialCatalogError={materialCatalogError}
  masterMaterialCatalog={masterMaterialCatalog} clientInstallations={clientInstallations} masterClientInstallations={masterClientInstallations}
  directoryContacts={directoryContacts} directoryError={directoryError} directoryInitialClient={typeof cliente==="string"?cliente:undefined} directoryInitialId={typeof instalacion==="string"?instalacion:undefined} directoryEditMode={modo==="editar"} users={users}/>;
}
