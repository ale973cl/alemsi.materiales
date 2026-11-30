"use server";
import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
const ROUTE_ROLES=["Admin Total","Gerencia","Admin","Bodega","Supervisora"];
const ROUTE_MANAGERS=["Admin Total","Gerencia","Admin","Bodega"];
async function routeCtx(){const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();if(!user)throw new Error("Sesión no válida");const {data:profile}=await supabase.from("user_profiles").select("id,full_name,email,role,active").eq("id",user.id).single();if(!profile?.active||!ROUTE_ROLES.includes(profile.role))throw new Error("No autorizado para gestionar rutas");return{supabase,user,profile};}
export async function getRouteContext(){const {supabase,user,profile}=await routeCtx();const [{data:users},{data:routes}]=await Promise.all([supabase.from("user_profiles").select("id,full_name,email,role,active").eq("active",true).order("full_name"),supabase.from("delivery_routes").select("id,route_name,planned_date,status,preparation_assignee_id,delivery_assignee_id,created_by,prepared_by,started_by,prepared_at,started_at,created_at,delivery_route_dispatches(dispatch_id,delivery_order,load_order)").neq("status","Anulada").order("created_at",{ascending:false})]);return{currentUser:{id:user.id,role:profile.role,name:profile.full_name||profile.email},users:users||[],routes:routes||[]};}
export async function createDeliveryRoute(input:{routeName?:string;plannedDate:string;preparationAssigneeId:string;deliveryAssigneeId:string;dispatchIds:string[]}){
 const {supabase}=await routeCtx();const name=String(input.routeName||"").trim()||"Ruta · "+input.plannedDate;
 const {data,error}=await supabase.rpc("assign_delivery_route_v2",{p_name:name,p_date:input.plannedDate,p_preparer:input.preparationAssigneeId,p_deliverer:input.deliveryAssigneeId,p_dispatches:input.dispatchIds});
 if(error)throw new Error(error.message);revalidatePath("/");revalidatePath("/terreno");return{ok:true,id:String(data),name};
}
export async function updateDeliveryRouteOrder(routeId:string,dispatchIds:string[],reason:string){const {supabase,user,profile}=await routeCtx();if(!routeId||dispatchIds.length<1)throw new Error("Ruta u orden no válido");if(!String(reason||"").trim())throw new Error("La adaptación de ruta requiere una justificación");const {data:route,error:routeError}=await supabase.from("delivery_routes").select("id,status,preparation_assignee_id,delivery_route_dispatches(id,dispatch_id,delivery_order,load_order)").eq("id",routeId).single();if(routeError||!route)throw new Error("Ruta no encontrada");if(!["Asignada","Preparada"].includes(route.status))throw new Error("La ruta ya salió y no puede reordenarse");const allowed=ROUTE_MANAGERS.includes(profile.role)||route.preparation_assignee_id===user.id;if(!allowed)throw new Error("Solo quien prepara la ruta o un perfil superior puede adaptar el orden");const links=((route as any).delivery_route_dispatches||[]) as any[];const existing=new Set(links.map(x=>String(x.dispatch_id)));if(dispatchIds.length!==existing.size||dispatchIds.some(id=>!existing.has(String(id))))throw new Error("El nuevo orden debe contener exactamente las mismas instalaciones");for(const link of links){const {error}=await supabase.from("delivery_route_dispatches").update({delivery_order:Number(link.delivery_order)+1000,load_order:Number(link.load_order)+1000}).eq("id",link.id);if(error)throw new Error(error.message)}for(let index=0;index<dispatchIds.length;index++){const link=links.find(x=>String(x.dispatch_id)===String(dispatchIds[index]));const {error}=await supabase.from("delivery_route_dispatches").update({delivery_order:index+1,load_order:dispatchIds.length-index}).eq("id",link.id);if(error)throw new Error(error.message)}await supabase.from("activity_log").insert({actor_id:user.id,actor_name:profile.full_name||profile.email,module:"Despachos",action:"Adaptó orden de ruta",entity_table:"delivery_routes",entity_id:routeId,new_data:{dispatch_order:dispatchIds,reason:String(reason).trim()}});revalidatePath("/");return{ok:true};}
export async function confirmRoutePrepared(routeId:string){const {supabase}=await routeCtx();const {error}=await supabase.rpc("prepare_delivery_route_v2",{p_route_id:routeId});if(error)throw new Error(error.message);revalidatePath("/");revalidatePath("/terreno");return{ok:true};}
export async function startDeliveryRoute(routeId:string){const {supabase}=await routeCtx();const {error}=await supabase.rpc("start_delivery_route_v2",{p_route_id:routeId});if(error)throw new Error(error.message);revalidatePath("/");revalidatePath("/terreno");return{ok:true};}
/** Toma una ruta sin responsable. La condición evita que dos repartidores la adjudiquen a la vez. */
export async function claimAvailableDeliveryRoute(routeId:string){
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)throw new Error("Inicia sesión para tomar una ruta");
 const {data:profile}=await supabase.from("user_profiles").select("id,full_name,email,role,active").eq("id",user.id).single();
 if(!profile?.active)throw new Error("Operador no habilitado");
 if(!routeId)throw new Error("Ruta inválida");
 const {data:route,error:readError}=await supabase.from("delivery_routes").select("id,route_name,status,delivery_assignee_id").eq("id",routeId).single();
 if(readError||!route)throw new Error("Ruta no encontrada");
 if(route.delivery_assignee_id)throw new Error("Esta ruta ya tiene un responsable. Solicita reasignación en Operaciones.");
 if(["Anulada","Completada","Finalizada"].includes(route.status))throw new Error("La ruta ya no está disponible");
 const {data:updated,error}=await supabase.from("delivery_routes").update({delivery_assignee_id:user.id,updated_at:new Date().toISOString()}).eq("id",routeId).is("delivery_assignee_id",null).select("id").maybeSingle();
 if(error)throw new Error(error.message);
 if(!updated)throw new Error("Otro operador tomó la ruta antes. Actualiza la pantalla.");
 const {error:auditError}=await supabase.from("activity_log").insert({actor_id:user.id,actor_name:profile.full_name||profile.email||"Operador",module:"Despachos",action:"Tomó ruta disponible",entity_table:"delivery_routes",entity_id:routeId,new_data:{route_name:route.route_name,delivery_assignee_id:user.id,previous_assignee_id:null}});
 if(auditError)throw new Error("Ruta asignada, pero falló el registro de auditoría. Informa a Administración: "+auditError.message);
 revalidatePath("/terreno");revalidatePath("/");
 return {ok:true,id:routeId};
}
