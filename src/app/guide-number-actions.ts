"use server";
import {createClient} from "@/lib/supabase/server";
import {revalidatePath} from "next/cache";
type Failure={ok:false;message:string};
async function authorized(adminOnly:boolean){
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return null;
 const {data:profile}=await supabase.from("user_profiles").select("role,active").eq("id",user.id).single();
 if(!profile?.active||!["Admin Total","Gerencia","Admin"].includes(profile.role)||adminOnly&&profile.role!=="Admin Total")return null;
 return {supabase,canConfigure:profile.role==="Admin Total"};
}
function sequenceError(error:{code?:string;message?:string}|null|undefined){
 if(error?.code==="PGRST202"||error?.code==="42883")return "El correlativo no está habilitado en esta base. No se ha cambiado la numeración.";
 return "No se pudo consultar o configurar el correlativo. La numeración no se modificó.";
}
export async function getGuideSequenceStatus():Promise<{ok:true;next:number;highest:number;canConfigure:boolean}|Failure>{
 try{
  const c=await authorized(false);
  if(!c)return {ok:false,message:"No tienes acceso a la configuración del correlativo."};
  const {data,error}=await c.supabase.rpc("dispatch_guide_sequence_status");
  if(error)return {ok:false,message:sequenceError(error)};
  const row=Array.isArray(data)?data[0]:data,next=Number(row?.next_number),highest=Number(row?.highest_issued);
  if(!Number.isSafeInteger(next)||next<1||!Number.isSafeInteger(highest)||highest<0||next<=highest)return {ok:false,message:"No se pudo verificar el próximo folio. No se modificó la numeración."};
  return {ok:true,next,highest,canConfigure:c.canConfigure};
 }catch{return {ok:false,message:"No se pudo consultar el correlativo. Intenta nuevamente."};}
}
export async function configureGuideSequence(next:number):Promise<{ok:true;next:number}|Failure>{
 if(!Number.isSafeInteger(next)||next<1||next>999999)return {ok:false,message:"Correlativo inválido."};
 try{
  const c=await authorized(true);
  if(!c)return {ok:false,message:"Solo Admin Total puede cambiar el correlativo."};
  const {data:status,error:statusError}=await c.supabase.rpc("dispatch_guide_sequence_status");
  const current=Array.isArray(status)?status[0]:status;
  const currentNext=Number(current?.next_number);
  if(statusError||!Number.isSafeInteger(currentNext)||currentNext<1)return {ok:false,message:"No se pudo comprobar el folio actual. No se guardó el cambio."};
  if(next<currentNext)return {ok:false,message:"El nuevo correlativo no puede ser menor al próximo folio disponible. Actualiza la consulta."};
  const {data,error}=await c.supabase.rpc("configure_dispatch_guide_next_number",{p_next:next});
  if(error)return {ok:false,message:sequenceError(error)};
  const saved=Number(data);
  if(!Number.isSafeInteger(saved)||saved<next)return {ok:false,message:"No se pudo confirmar el número guardado. Consulta el correlativo antes de reintentar."};
  revalidatePath("/");
  return {ok:true,next:saved};
 }catch{return {ok:false,message:"No se pudo confirmar el cambio. Consulta el correlativo antes de reintentar."};}
}