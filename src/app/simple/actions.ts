"use server";
import {createClient} from "@/lib/supabase/server";
import {loadContractMaterialMatrix,saveContractMatrixQuantities} from "@/app/material-profile-actions";
import {createDispatchV1} from "@/app/actions";
import {createCampaignDispatch} from "@/app/dispatch-actions";
import {calculateSimpleMatrix} from "@/lib/simple-matrix-calculations";
import {revalidatePath} from "next/cache";

const writable=()=>process.env.ALEMSI_SIMPLE_TEST_DB==="true"&&process.env.VERCEL_ENV!=="production";
async function permitted(){
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)throw new Error("Sesión caducada");
 const {data:profile}=await supabase.from("user_profiles").select("role,active").eq("id",user.id).single();
 if(!profile?.active||!["Admin Total","Gerencia","Admin","Bodega"].includes(profile.role))throw new Error("Perfil no autorizado");
 return{supabase,role:String(profile.role)};
}
export async function loadSimpleWorkspace(contractId:string){
 const {supabase}=await permitted();
 const matrix=await loadContractMaterialMatrix(contractId);
 const siteIds=(matrix.installations||[]).map((s:{id:string})=>s.id);
 let guides:any[]=[];
 let truncated=false;
 if(siteIds.length){
  const result=await supabase.from("dispatches").select("id,installation_id,guide_number,internal_number,status,observations,created_at,delivered_at,recipient_signature").in("installation_id",siteIds).order("created_at",{ascending:false}).limit(501);
  if(result.error)throw new Error("No se pudo consultar el histórico: "+result.error.message);
  truncated=(result.data||[]).length>500;
  guides=(result.data||[]).slice(0,500);
 }
 const campaignIds=[...new Set(guides.map((g:any)=>String(g.observations||"").match(/CAMPAÑA:([a-f0-9-]{36})/i)?.[1]).filter(Boolean))] as string[];
 const campaigns=campaignIds.length?await supabase.from("campaigns").select("id,label").in("id",campaignIds):{data:[],error:null};
 if(campaigns.error)throw new Error("No se pudieron cargar campañas del histórico: "+campaigns.error.message);
 let planningCampaigns:{id:string;label:string;status:string;installationIds:string[]}[]=[];
 let confirmedSurveys:any[]=[];
 if(siteIds.length){
  const [links,records]=await Promise.all([
   supabase.from("campaign_installations").select("campaign_id,installation_id,campaigns(id,label,status)").in("installation_id",siteIds).limit(1000),
   supabase.from("surveys").select("id,campaign_id,installation_id,confirmed_at,survey_lines(material_id,shortage_qty,authorized_qty,physical_remainder)").eq("status","Confirmada").in("installation_id",siteIds).order("confirmed_at",{ascending:false}).limit(1000)
  ]);
  if(links.error)throw new Error("No se pudieron consultar campañas: "+links.error.message);
  if(records.error)throw new Error("No se pudieron consultar levantamientos confirmados: "+records.error.message);
  const perCampaign=new Map<string,{id:string;label:string;status:string;installationIds:string[]}>();
  for(const link of links.data||[]){
   const raw:any=link.campaigns,info:any=Array.isArray(raw)?raw[0]:raw;
   if(!info)continue;
   const id=String(link.campaign_id);
   if(!perCampaign.has(id))perCampaign.set(id,{id,label:String(info.label||id),status:String(info.status||""),installationIds:[]});
   const item=perCampaign.get(id)!;
   if(!item.installationIds.includes(String(link.installation_id)))item.installationIds.push(String(link.installation_id));
  }
  planningCampaigns=[...perCampaign.values()];
  confirmedSurveys=records.data||[];
 }
 return{...matrix,guides,campaigns:campaigns.data||[],planningCampaigns,confirmedSurveys,truncated};
}
export async function saveSimpleMaterialRow(input:{contractId:string;materialId:string;changes:{installation_id:string;quantity:number|null}[]}){
 if(!writable())throw new Error("Vista de evaluación: para guardar hay que habilitar un Supabase de pruebas aislado.");
 await permitted();
 if(!input.changes.length)return {ok:true};
 if(input.changes.some(c=>c.quantity!==null&&(!Number.isFinite(c.quantity)||c.quantity<0)))throw new Error("Cantidades inválidas");
 return saveContractMatrixQuantities({contract_id:input.contractId,material_id:input.materialId,changes:input.changes,reason:"Ajuste autorizado desde matriz simple"});
}
export async function prepareSimpleGuide(input:{contractId:string;installationId:string;period:string;campaignId?:string}){
 if(!writable())throw new Error("Vista de evaluación: la emisión de guías necesita una base de pruebas independiente.");
 const {supabase,role}=await permitted();
 if(!["Admin Total","Admin","Bodega"].includes(role))throw new Error("Tu perfil no puede emitir guías");
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period))throw new Error("Período inválido");
 const matrix=await loadContractMaterialMatrix(input.contractId);
 if(!(matrix.installations||[]).some((i:{id:string})=>i.id===input.installationId))throw new Error("Instalación ajena al contrato");
 const materials=(matrix.catalogMaterials||[]).map((m:{id:string;name:string;unit?:string|null;current_net_price?:number|null})=>({id:m.id,name:m.name,unit:m.unit||null,current_net_price:m.current_net_price===null?null:Number(m.current_net_price)}));
 const checked=calculateSimpleMatrix(materials,matrix.installations,matrix.quantitiesByMaterial,matrix.contract.net_budget===null?null:Number(matrix.contract.net_budget),1);
 if(checked.missingPrices.length)throw new Error("Faltan precios netos: regulariza el maestro antes de emitir");
 if(checked.balance!==null&&checked.balance<0)throw new Error("La configuración excede el presupuesto mensual. Falta autorización gerencial; no se emitió ninguna guía.");
 const lines=materials.map(m=>({material_id:m.id,quantity:Number(matrix.quantitiesByMaterial[m.id]?.[input.installationId]||0)})).filter(x=>x.quantity>0);
 if(!lines.length)throw new Error("Instalación sin cantidades configuradas");
 if(input.campaignId){
  const linked=await supabase.from("campaign_installations").select("campaign_id,installation_id,campaigns(status)").eq("campaign_id",input.campaignId).eq("installation_id",input.installationId).maybeSingle();
  if(linked.error||!linked.data)throw new Error("Esta instalación no pertenece a la campaña seleccionada");
  const related:any=linked.data.campaigns;const campaign:any=Array.isArray(related)?related[0]:related;
  if(campaign?.status!=="Abierta")throw new Error("La campaña no está abierta");
 }
 const marker=(input.campaignId?"CAMPAÑA:"+input.campaignId+" · ":"")+"MATRIZ:"+input.contractId+":PERIODO:"+input.period;
 const prev=await supabase.from("dispatches").select("id").eq("installation_id",input.installationId).neq("status","Anulado").ilike("observations","%"+marker+"%").limit(1);
 if(prev.error)throw new Error("No se pudo comprobar duplicidad de guías");
 if(prev.data?.length)throw new Error("Ya existe una guía de matriz para esta instalación y mes; revisa Entregas");
 const id=await createDispatchV1({installationId:input.installationId,observations:marker+" · Origen matriz simple; verificar preparación",lines});
 revalidatePath("/simple");
 return{id};
}

export async function prepareSimplePlanningGuide(input:{contractId:string;installationId:string;period:string;campaignId:string|null;withSurvey:boolean}){
 if(!writable())throw new Error("Solo se permiten guías en un proyecto Supabase aislado de pruebas.");
 const {supabase,role}=await permitted();
 if(!["Admin Total","Admin","Bodega"].includes(role))throw new Error("Perfil sin permiso para emitir guías");
 const matrix=await loadContractMaterialMatrix(input.contractId);
 if(!(matrix.installations||[]).some((i:{id:string})=>i.id===input.installationId))throw new Error("La instalación no corresponde al contrato");
 if(input.withSurvey&&!input.campaignId)throw new Error("Una guía con levantamiento requiere campaña");
 if(input.campaignId){
  const linked=await supabase.from("campaign_installations").select("campaign_id,installation_id,campaigns(status)").eq("campaign_id",input.campaignId).eq("installation_id",input.installationId).maybeSingle();
  if(linked.error||!linked.data)throw new Error("La campaña no incluye esta instalación");
  const rel:any=linked.data.campaigns,c:any=Array.isArray(rel)?rel[0]:rel;
  if(c?.status!=="Abierta")throw new Error("La campaña debe estar abierta");
 }
 if(input.withSurvey){
  const data=await supabase.from("surveys").select("id").eq("campaign_id",input.campaignId!).eq("installation_id",input.installationId).eq("status","Confirmada").order("confirmed_at",{ascending:false}).limit(1);
  if(data.error)throw new Error("No fue posible consultar levantamientos");
  const surveyId=data.data?.[0]?.id;
  if(!surveyId)throw new Error("Falta levantamiento confirmado para esta instalación");
  const materials=(matrix.catalogMaterials||[]).map((m:{id:string;name:string;unit?:string|null;current_net_price?:number|null})=>({id:m.id,name:m.name,unit:m.unit||null,current_net_price:m.current_net_price===null?null:Number(m.current_net_price)}));
  const checked=calculateSimpleMatrix(materials,matrix.installations,matrix.quantitiesByMaterial,matrix.contract.net_budget===null?null:Number(matrix.contract.net_budget),1);
  if(checked.missingPrices.length)throw new Error("Existen materiales sin valor neto. Regulariza antes de emitir.");
  if(checked.balance!==null&&checked.balance<0)throw new Error("La asignación mensual supera el presupuesto. Se necesita autorización gerencial.");
  const result=await createCampaignDispatch({surveyId:String(surveyId)});
  revalidatePath("/simple");return {id:result.id,partial:result.partial};
 }
 const result=await prepareSimpleGuide({contractId:input.contractId,installationId:input.installationId,period:input.period,campaignId:input.campaignId||undefined});
 return{id:result.id,partial:false};
}
