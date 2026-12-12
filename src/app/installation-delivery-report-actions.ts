"use server";
import {financeSnapshotColumns} from "@/lib/dispatch-finance-cost";
import {createClient} from "@/lib/supabase/server";
import {FINAL_DELIVERY_STATES,installationDeliveryReport,type Site,type Allocation,type Dispatch} from "@/lib/installation-delivery-report";
import {clientDeliveryHistory,type ClientGuide,type HistoricalDelivery} from "@/lib/client-delivery-history";
export async function loadInstallationDeliveryReport(contractId:string,from:string,to:string){
 try{
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(from)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(to)||from>to)throw Error("Selecciona un período válido.");
  const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)throw Error("Sesión no válida");
  const {data:profile}=await db.from("user_profiles").select("active,role").eq("id",user.id).single();if(!profile?.active||!["Admin Total","Gerencia","Admin","Finanzas"].includes(profile.role))throw Error("Sin permisos para consultar esta información");
  const {data:sites,error}=await db.from("installations").select("id,name").eq("contract_id",contractId).order("id").limit(1000);if(error||!sites)throw Error("No se pudo leer instalaciones");
  if(sites.length>=1000)throw Error("El contrato supera el límite de consulta; informe incompleto");
  if(!sites.length)return{ok:true as const,rows:[],history:[]};
  const {data:allocations,error:ae}=await db.from("contract_budget_allocations").select("installation_id,allocated_net").eq("contract_id",contractId).limit(1000);
  if(ae||!allocations||allocations.length>=1000)throw Error("No se pudo verificar la distribución presupuestaria");
  const dispatches:(Dispatch&ClientGuide)[]=[];
  const historical:HistoricalDelivery[]=[];
  // Scope by the installation, not by a legacy dispatch contract_id that may be null.
  const ids=sites.map(s=>s.id);
  for(let offset=0;offset<ids.length;offset+=50){
   for(let page=0;page<20;page++){
    const {data,error:de}=await db.from("dispatches").select(`id,installation_id,campaign_id,guide_number,internal_number,status,delivered_at,dispatch_lines(id,delivered_qty,${financeSnapshotColumns})`).in("installation_id",ids.slice(offset,offset+50)).in("status",FINAL_DELIVERY_STATES).order("id").range(page*250,page*250+249);
    if(de||!data)throw Error("No se pudo verificar las guías entregadas");
    dispatches.push(...data as unknown as (Dispatch&ClientGuide)[]);if(data.length<250)break;if(page===19)throw Error("Demasiadas guías; consulta incompleta");
   }
   for(let page=0;page<20;page++){
    const {data,error:he}=await db.from("historical_material_records").select("id,installation_id,product_name_source,quantity,period_label,source_sheet,delivery_date").eq("contract_id",contractId).in("installation_id",ids.slice(offset,offset+50)).order("id").range(page*250,page*250+249);
    if(he||!data)throw Error("No se pudo consultar el historial de referencia");
    historical.push(...data as HistoricalDelivery[]);if(data.length<250)break;if(page===19)throw Error("Demasiados registros históricos; consulta incompleta");
   }
  }
  const campaignIds=[...new Set(dispatches.flatMap(d=>d.campaign_id?[d.campaign_id]:[]))];
  const campaigns:{id:string;label:string}[]=[];
  for(let offset=0;offset<campaignIds.length;offset+=50){
   const {data,error:ce}=await db.from("campaigns").select("id,label").in("id",campaignIds.slice(offset,offset+50));
   if(ce||!data)throw Error("No se pudo consultar el nombre de las campañas");
   campaigns.push(...data);
  }
  return{ok:true as const,rows:installationDeliveryReport(sites as Site[],allocations as Allocation[],dispatches,from,to),
   history:clientDeliveryHistory(sites,dispatches,historical,campaigns,from,to)};
 }catch(e){return{ok:false as const,error:e instanceof Error?e.message:"Informe no disponible"};}
}
