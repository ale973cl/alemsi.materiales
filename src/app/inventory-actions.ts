"use server";
import {createClient} from "@/lib/supabase/server";
import {revalidatePath} from "next/cache";
export async function registerInventoryCount(_formData:FormData){return {ok:false as const,error:"El ajuste directo está deshabilitado. Usa una toma asignada por Gerencia."};}
export async function inventoryCountTask(action:string,payload:Record<string,unknown>={}){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)return {ok:false,error:"Sesión no válida"};
 const v2=process.env.ALEMSI_INVENTORY_COUNT_V2==="1";
 if(!["list","create","draft","submit","issue","approve","reject",...(v2?["start"]:[])].includes(action))return {ok:false,error:"Acción inválida"};
 const {data,error}=await db.rpc(v2?"inventory_count_task_v2":"inventory_count_task_v1",{p_action:action,p_payload:payload});
 if(error)return {ok:false,error:["PGRST202","42883"].includes(error.code)?"Toma física aún no habilitada.":error.message};
 if(!data?.ok)return {ok:false,error:data?.error||"No se confirmó la operación",conflicts:data?.conflicts};
 if(action==="approve")revalidatePath("/");
 return action==="list"?{...data,countFlowV2:v2}:data;
}
