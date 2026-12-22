"use server";

import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {
  buildUnifiedPlan,
  runUnifiedCommit,
  type ExistingClient,
  type ExistingImportData,
  type UnifiedCsvRow,
  type UnifiedImportExecutor,
  type UnifiedPlan,
} from "@/lib/client-unified-import";

import {canonicalRegion,chileRegions,validateLocation} from "@/lib/chile-regions";
import {contractFields,installationResponsibleFields} from "@/lib/client-contact-data";
import {evaluarCobertura, type MaterialRequerido} from "@/lib/material-coverage";

const MAX_ROWS=2000;

async function importContext(){
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)throw new Error("Sesión no válida");
 const {data:profile}=await supabase.from("user_profiles").select("role,active,full_name,email").eq("id",user.id).single();
 if(!profile?.active||!["Admin Total","Gerencia"].includes(profile.role))throw new Error("No autorizado para importar clientes y contratos");
 return{supabase,user,profile};
}

function validateRows(rows:UnifiedCsvRow[]){
 if(!Array.isArray(rows)||!rows.length)throw new Error("El CSV no contiene filas");
 if(rows.length>MAX_ROWS)throw new Error(`El CSV supera el máximo de ${MAX_ROWS} filas`);
 for(const [index,row] of rows.entries()){
  if(!row||typeof row!=="object")throw new Error(`Fila ${index+2}: formato inválido`);
  for(const value of Object.values(row))if(value!=null&&typeof value!=="string"&&typeof value!=="number")throw new Error(`Fila ${index+2}: contiene un valor inválido`);
 }
}

async function loadExisting(supabase:any):Promise<ExistingImportData>{
 const {data:clients,error}=await supabase.from("clients").select("id,legal_name,rut,central_email,central_phone,address,contracts(id,name,code,net_budget,installations(id,name,region,city,commune,address,delivery_contact_name,delivery_email))");
 if(error)throw new Error(`No se pudo leer la estructura existente: ${error.message}`);
 // La carga administrativa nunca consulta ni modifica materiales del contrato.
 return{clients:(clients||[]) as ExistingClient[],materials:[],assignments:[]};
}

// Compatibilidad con CSV históricos de 21 columnas: se ignoran materiales y cantidades.
function administrativeOnly(rows:UnifiedCsvRow[]):UnifiedCsvRow[]{
 return rows.map(({material_code,material_name,material_presentation,quantity,unit,quantity_scope,...administrative})=>administrative);
}


const norm=(v:unknown)=>String(v??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-CL").replace(/\s+/g," ");
const rutKey=(v:unknown)=>String(v??"").replace(/[^0-9kK]/g,"").toUpperCase();
const form=(values:Record<string,unknown>)=>{const fd=new FormData();for(const [k,v] of Object.entries(values))fd.set(k,String(v??""));return fd;};
const canonicalLocation=(region:unknown,commune:unknown)=>{
 const r=canonicalRegion(region),c=String(commune??"").trim();
 const selected=(chileRegions[r]||[]).find(x=>norm(x)===norm(c))||c;
 return validateLocation(r,selected);
};
type Center={id:string;name:string;rut:string};
async function administrativePayloads(supabase:any,plan:UnifiedPlan){
 const {data,error}=await supabase.from("business_centers").select("id,name,rut").order("name");
 if(error)throw Error("No se pudo consultar Empresas adjudicadas: "+error.message);
 const centers=(data||[]) as Center[];
 const clients=new Map<string,Record<string,unknown>>(),contracts=new Map<string,Record<string,unknown>>(),installations=new Map<string,Record<string,unknown>>();
 const adminIssues:Array<{level:"Cliente"|"Contrato"|"Instalación";item:string;reason:string;row:number}>=[];
 const issue=(level:"Cliente"|"Contrato"|"Instalación",item:string,reason:string)=>adminIssues.push({level,item,reason,row:plan.details.find(d=>d.level===level&&d.item===item)?.row||2});
 for(const op of plan.clients.filter(x=>x.isNew)){
  try{
   const m=op.metadata||{};
   const {region,commune}=canonicalLocation(m.hq_region,m.hq_commune);
   if(op.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(op.email))throw Error("Correo central inválido.");
   const name=norm(m.awarded_company),rut=rutKey(m.awarded_company_rut);
   if(!name&&!rut)throw Error("Selecciona la empresa adjudicada del maestro antes de confirmar.");
   const found=centers.filter(c=>(!name||norm(c.name)===name)&&(!rut||rutKey(c.rut)===rut));
   if(found.length!==1)throw Error("Empresa adjudicada sin coincidencia exacta. Selecciona una del maestro; no se creará automáticamente.");
   clients.set(op.key,{address:op.address,central_phone:op.phone,central_email:op.email,business_center_id:found[0].id,business_center:found[0].name,tender_data:{headquarters:{region,commune}}});
  }catch(e:any){issue("Cliente",op.name,e.message||"Datos de cliente inválidos.");}
 }
 for(const op of plan.contracts.filter(x=>x.isNew)){
  try{
   const m=op.metadata||{},fd=form({region:m.contract_region,start_date:m.contract_start,end_date:m.contract_end});
   for(const p of ["hito_1","hito_2"] as const)for(const k of ["name","rut","phone","email"] as const)fd.set(p+"_"+k,String(m[(p+"_"+k) as keyof UnifiedCsvRow]??""));
   const details=contractFields(fd);
   for(const v of [details.start_date,details.end_date])if(v&&(!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v))||new Date(v+"T00:00:00Z").toISOString().slice(0,10)!==v))throw Error("Fecha de contrato inválida.");
   contracts.set(op.key,{...details,rules:{...details.rules,...(op.periodicity?{periodicity:op.periodicity}:{})}});
  }catch(e:any){issue("Contrato",op.name,e.message||"Datos de contrato inválidos.");}
 }
 for(const op of plan.installations.filter(x=>x.isNew)){
  try{
   const m=op.metadata||{},location=canonicalLocation(op.region,op.commune);
   const responsible=installationResponsibleFields(form({responsible_name:m.responsible_name,responsible_rut:m.responsible_rut,responsible_phone:m.responsible_phone,responsible_email:m.responsible_email}));
   installations.set(op.key,{...location,...responsible});
  }catch(e:any){issue("Instalación",op.name,e.message||"Datos de instalación inválidos.");}
 }
 return {centers,clients,contracts,installations,adminIssues};
}

/** Consulta de solo lectura: nunca crea materiales ni asignaciones. */
export async function previewMaterialCoverage(requested:MaterialRequerido[]){
 const {supabase}=await importContext();
 if(!Array.isArray(requested)||requested.length>500)throw new Error("Máximo 500 materiales solicitados");
 for(const item of requested){
  if(!item||typeof item.requested!=="string"||item.requested.length>250)throw new Error("Material solicitado inválido");
  for(const value of [item.function,item.surface,item.source])if(value!=null&&(typeof value!=="string"||value.length>500))throw new Error("Detalle de material inválido");
 }
 if(!requested.length)return{coverage:[],catalogCount:0};
 const {data,error}=await supabase.from("materials").select("id,name,supplier_code,presentation").eq("active",true).order("name").limit(5000);
 if(error)throw new Error("No se pudo consultar el Maestro ALEMSI: "+error.message);
 const catalog=(data||[]).map(m=>({id:m.id,name:m.name,supplier_code:m.supplier_code,presentation:m.presentation}));
 return{coverage:evaluarCobertura(requested,catalog),catalogCount:catalog.length};
}

export async function previewUnifiedClientCsv(rows:UnifiedCsvRow[]){
 const {supabase}=await importContext();
 validateRows(rows);
 const existing=await loadExisting(supabase);
 const plan=buildUnifiedPlan(administrativeOnly(rows),existing);
 const admin=await administrativePayloads(supabase,plan);
 return{ok:true,summary:plan.summary,details:plan.details,adminIssues:admin.adminIssues,centers:admin.centers};
}

export async function confirmUnifiedClientCsv(rows:UnifiedCsvRow[],fileName?:string){
 const {supabase,user,profile}=await importContext();
 validateRows(rows);
 const existing=await loadExisting(supabase);
 const plan=buildUnifiedPlan(administrativeOnly(rows),existing);
 const admin=await administrativePayloads(supabase,plan);
 if(admin.adminIssues.length)throw Error("Corrige los datos administrativos antes de confirmar: "+admin.adminIssues.map(x=>x.item+": "+x.reason).join(" · "));
 if(!plan.summary.newTotal){
  return{ok:true,message:"No hay registros nuevos: todo lo válido ya existe y se conservó sin cambios.",summary:plan.summary,result:{clients:0,contracts:0,installations:0,assignments:0}};
 }

 const executor:UnifiedImportExecutor={
  createClient:async(op)=>{
   const payload:any={legal_name:op.name,rut:op.rut,active:true,updated_at:new Date().toISOString(),...admin.clients.get(op.key)};
   const {data,error}=await supabase.from("clients").insert(payload).select("id").single();
   if(error)throw new Error(`Cliente ${op.name}: ${error.message}`);
   return data.id;
  },
  createContract:async(op,clientId)=>{
   const payload:any={client_id:clientId,name:op.name,code:op.code,net_budget:op.budget??0,...admin.contracts.get(op.key),active:true};
   const {data,error}=await supabase.from("contracts").insert(payload).select("id").single();
   if(error)throw new Error(`Contrato ${op.name}: ${error.message}`);
   return data.id;
  },
  createInstallation:async(op,contractId)=>{
   const payload:any={contract_id:contractId,name:op.name,active:true};
   if(op.region)payload.region=op.region;
   if(op.city)payload.city=op.city;
   if(op.commune)payload.commune=op.commune;
   if(op.address)payload.address=op.address;
   if(op.delivery_contact)payload.delivery_contact_name=op.delivery_contact;
   if(op.delivery_email)payload.delivery_email=op.delivery_email;
   Object.assign(payload,admin.installations.get(op.key));
   const {data,error}=await supabase.from("installations").insert(payload).select("id").single();
   if(error)throw new Error(`Instalación ${op.name}: ${error.message}`);
   return data.id;
  },
  createAssignment:async(op,contractId,installationId)=>{
   const {error}=await supabase.rpc("save_client_profile_material_config",{
    p_contract_id:contractId,
    p_installation_id:installationId,
    p_material_id:op.materialId,
    p_assigned:true,
    p_authorized_qty:op.scope==="contrato"?0:Number(op.quantity||0),
    p_period_type:null,
    p_period_value:null,
    p_quantity_limit:null,
    p_net_amount_limit:null,
    p_coverage_status:"included",
    p_notes:op.notes,
   });
   if(error)throw new Error(`Material ${op.materialName}: ${error.message}`);
   let query=supabase.from("contract_materials").select("id").eq("contract_id",contractId).eq("material_id",op.materialId);
   query=installationId?query.eq("installation_id",installationId):query.is("installation_id",null);
   const {data,error:readError}=await query.maybeSingle();
   if(readError||!data)throw new Error(`Material ${op.materialName}: no se pudo verificar el registro creado`);
   return data.id;
  },
  remove:async(table,id)=>{
   const {error}=await supabase.from(table).delete().eq("id",id);
   if(error)throw new Error(error.message);
  },
 };

 const result=await runUnifiedCommit(plan,executor);
 revalidatePath("/");
 await supabase.from("activity_log").insert({
  actor_id:user.id,
  actor_name:profile.full_name||profile.email,
  module:"Clientes e instalaciones",
  action:"Importación única CSV",
  entity_table:"clients",
  new_data:{file:String(fileName||"").slice(0,200),summary:plan.summary,result},
  observation:"Importación exclusivamente administrativa. Se ignoran materiales y cantidades del CSV histórico; nunca se asignan materiales durante esta carga.",
 });
 const omitted=plan.summary.conflicts+plan.summary.duplicates;
 return{
  ok:true,
  message:`Importación completada: ${result.clients} clientes, ${result.contracts} contratos, ${result.installations} instalaciones.${omitted?` Se omitieron ${plan.summary.conflicts} conflictos y ${plan.summary.duplicates} filas duplicadas.`:""}`,
  summary:plan.summary,
  result,
 };
}
