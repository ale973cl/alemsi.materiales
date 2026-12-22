"use server";
import {createClient} from "@/lib/supabase/server";
import {revalidatePath} from "next/cache";
const operationRoles=["Admin Total","Gerencia","Admin","Bodega"];
async function context(roles:string[]=operationRoles){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)throw Error("Sesión no válida");
 const {data:p}=await db.from("user_profiles").select("role,active").eq("id",user.id).single();
 if(!p?.active||!roles.includes(p.role))throw Error("Sin permiso para esta operación");return db;
}
const unavailable=(e:any)=>e?.code==="PGRST202"?"La autorización extraordinaria aún no está habilitada en la base. No se generó una guía.":e?.message||"No se pudo completar la operación.";
export async function loadExtraordinaryMaster(){
 try{const db=await context();const r=await db.from("materials").select("id,family,name,presentation,unit,supplier_code,current_net_price").eq("active",true).order("name").limit(1001);if(r.error||r.data?.length===1001)throw Error("No se pudo consultar el maestro completo de materiales");return{ok:true as const,rows:r.data||[]};}catch(e:any){return{ok:false as const,message:e.message||"Maestro no disponible"};}
}
export async function requestExtraordinaryDispatch(input:{requestId:string;installationId:string;requestedFor:string;reason:string;comments:string;lines:{material_id:string;quantity:number}[]}){
 try{const db=await context();const {data,error}=await db.rpc("request_extraordinary_dispatch_v1",{p_request_id:input.requestId,p_installation:input.installationId,p_requested_for:input.requestedFor,p_reason:input.reason,p_comments:input.comments,p_lines:input.lines});if(error||!data)throw Error(unavailable(error));revalidatePath("/");return{ok:true as const,id:String(data)};}catch(e:any){return{ok:false as const,message:e.message||"No se pudo enviar la solicitud"};}
}
export async function listExtraordinaryDispatches(){
 try{const db=await context();const {data,error}=await db.rpc("list_extraordinary_dispatches_v1");if(error){if(error.code==="PGRST202")return{ok:true as const,enabled:false,rows:[]};throw Error(unavailable(error));}return{ok:true as const,enabled:true,rows:Array.isArray(data)?data:[]};}catch(e:any){return{ok:false as const,message:e.message||"No se pudieron consultar las solicitudes"};}
}
export async function decideExtraordinaryDispatch(input:{id:string;approve:boolean;reason:string}){
 try{const db=await context(["Admin Total","Gerencia"]);const {data,error}=await db.rpc("decide_extraordinary_dispatch_v1",{p_request:input.id,p_approve:input.approve,p_motive:input.reason});if(error||!data)throw Error(unavailable(error));revalidatePath("/");return{ok:true as const};}catch(e:any){return{ok:false as const,message:e.message||"No se pudo confirmar la decisión"};}
}
export async function issueExtraordinaryDispatch(input:{id:string;prepared:boolean}){
 try{const db=await context();const {data,error}=await db.rpc("issue_extraordinary_dispatch_v1",{p_request:input.id,p_prepared:input.prepared});if(error||!data)throw Error(unavailable(error));revalidatePath("/");return{ok:true as const,id:String(data)};}catch(e:any){return{ok:false as const,message:e.message||"No se pudo emitir la guía"};}
}
