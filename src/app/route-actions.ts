"use server";
import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {coveredCampaignQuantity,canAssignReservedRoute} from "@/lib/campaign-dispatch-balance";
import {resolveEffectiveMaterials} from "@/lib/material-profile-effective";
import {hasPartialReason,routeIncompleteStops,routeViolationMessage} from "@/lib/complete-delivery-rule";
const ROUTE_ROLES=["Admin Total","Gerencia","Admin","Bodega","Supervisora"];
const ROUTE_MANAGERS=["Admin Total","Gerencia","Admin","Bodega"];
async function routeCtx(){const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();if(!user)throw new Error("Sesión no válida");const {data:profile}=await supabase.from("user_profiles").select("id,full_name,email,role,active").eq("id",user.id).single();if(!profile?.active||!ROUTE_ROLES.includes(profile.role))throw new Error("No autorizado para gestionar rutas");return{supabase,user,profile};}

const campaignOf=(d:any)=>d?.campaign_id?String(d.campaign_id):(String(d?.observations||"").match(/CAMPAÑA:([0-9a-f-]{36})/i)?.[1]||"");
/** Regla 3 de cliente completo: ninguna ruta se carga con un cliente a medias (salvo un faltante puntual registrado). */
async function assertRouteClientsComplete(supabase:any,dispatchIds:string[]){
 if(!dispatchIds.length)return;
 const {data:stops,error}=await supabase.from("dispatches").select("id,campaign_id,installation_id,observations,installations(id,name,contract_id)").in("id",dispatchIds);
 if(error||(stops||[]).length!==new Set(dispatchIds).size)throw new Error("No se pudieron verificar las guías de la ruta");
 const campaignStops=(stops||[]).filter((d:any)=>campaignOf(d));
 if(!campaignStops.length)return;
 const installationIds=[...new Set(campaignStops.map((d:any)=>String(d.installation_id)))];
 const campaignIds=[...new Set(campaignStops.map(campaignOf))];
 const contractIds=[...new Set(campaignStops.map((d:any)=>{const i=Array.isArray(d.installations)?d.installations[0]:d.installations;return String(i?.contract_id||"")}).filter(Boolean))];
 const [{data:surveys,error:surveyError},{data:related,error:relatedError},{data:assignments,error:assignmentError}]=await Promise.all([
  supabase.from("surveys").select("campaign_id,installation_id,survey_lines(material_id,shortage_qty)").eq("status","Confirmada").in("installation_id",installationIds).in("campaign_id",campaignIds),
  supabase.from("dispatches").select("id,campaign_id,installation_id,status,observations,dispatch_lines(material_id,required_qty,delivered_qty)").neq("status","Anulado").in("installation_id",installationIds),
  contractIds.length?supabase.from("contract_materials").select("contract_id,material_id,installation_id,authorized,authorized_qty,coverage_status").in("contract_id",contractIds):Promise.resolve({data:[],error:null}),
 ]);
 if(surveyError||relatedError||assignmentError)throw new Error("No se pudo verificar si los clientes de la ruta están completos");
 const checked=new Set<string>();const rows:any[]=[];
 for(const d of campaignStops){
  const campaignId=campaignOf(d),installationId=String(d.installation_id),key=campaignId+":"+installationId;if(checked.has(key))continue;checked.add(key);
  const installation=Array.isArray(d.installations)?d.installations[0]:d.installations;
  const eligible=new Set(resolveEffectiveMaterials((assignments||[]).filter((a:any)=>String(a.contract_id)===String(installation?.contract_id)),installationId).map((r:any)=>String(r.material_id)));
  const needs=new Map<string,number>();
  for(const s of surveys||[]){if(String(s.campaign_id)!==campaignId||String(s.installation_id)!==installationId)continue;for(const l of s.survey_lines||[]){const id=String(l.material_id);if(!eligible.has(id))continue;const q=Math.floor(Number(l.shortage_qty)||0);if(q>0)needs.set(id,(needs.get(id)||0)+q);}}
  const covered=new Map<string,number>();let partialAuthorized=false;
  for(const r of related||[]){if(String(r.installation_id)!==installationId||campaignOf(r)!==campaignId)continue;if(hasPartialReason(r.observations))partialAuthorized=true;for(const l of r.dispatch_lines||[]){const id=String(l.material_id);covered.set(id,(covered.get(id)||0)+coveredCampaignQuantity(String(r.status),l.required_qty,l.delivered_qty));}}
  rows.push({name:String(installation?.name||"Instalación"),needs,covered,partialAuthorized});
 }
 const message=routeViolationMessage(routeIncompleteStops(rows));
 if(message)throw new Error(message);
}
export async function getRouteContext(){const {supabase,user,profile}=await routeCtx();const [{data:users},{data:routes}]=await Promise.all([supabase.from("user_profiles").select("id,full_name,email,role,active").eq("active",true).order("full_name"),supabase.from("delivery_routes").select("id,route_name,planned_date,status,preparation_assignee_id,delivery_assignee_id,created_by,prepared_by,started_by,prepared_at,started_at,created_at,delivery_route_dispatches(dispatch_id,delivery_order,load_order)").neq("status","Anulada").order("created_at",{ascending:false})]);return{currentUser:{id:user.id,role:profile.role,name:profile.full_name||profile.email},users:users||[],routes:routes||[]};}
export async function createDeliveryRoute(input:{routeName?:string;plannedDate:string;preparationAssigneeId:string;deliveryAssigneeId:string;dispatchIds:string[]}){
 const {supabase,profile}=await routeCtx();if(!ROUTE_MANAGERS.includes(profile.role))throw new Error("No autorizado para asignar rutas");const name=String(input.routeName||"").trim()||"Ruta · "+input.plannedDate;
 const ids=(input.dispatchIds||[]).map(String);
 if(!ids.length||ids.length!==new Set(ids).size)throw new Error("Selección de guías inválida");
 const {data:reserved,error:readError}=await supabase.from("dispatches").select("id,status,observations,delivery_route_dispatches(delivery_routes(status))").in("id",ids);
 if(readError||reserved?.length!==ids.length||reserved.some((d:any)=>!canAssignReservedRoute(d,(d.delivery_route_dispatches||[]).map((x:any)=>x.delivery_routes||{}))))throw new Error("Selecciona únicamente guías reservadas y sin ruta; las guías directas ya emitidas no se reasignan");
 await assertRouteClientsComplete(supabase,(input.dispatchIds||[]).map(String));
 const {data,error}=await supabase.rpc("assign_delivery_route_v2",{p_name:name,p_date:input.plannedDate,p_preparer:input.preparationAssigneeId,p_deliverer:input.deliveryAssigneeId,p_dispatches:input.dispatchIds});
 if(error)throw new Error(error.message);revalidatePath("/");revalidatePath("/terreno");return{ok:true,id:String(data),name};
}
export async function updateDeliveryRouteOrder(routeId:string,dispatchIds:string[],reason:string){const {supabase,user,profile}=await routeCtx();if(!routeId||dispatchIds.length<1)throw new Error("Ruta u orden no válido");if(!String(reason||"").trim())throw new Error("La adaptación de ruta requiere una justificación");const {data:route,error:routeError}=await supabase.from("delivery_routes").select("id,status,preparation_assignee_id,delivery_route_dispatches(id,dispatch_id,delivery_order,load_order)").eq("id",routeId).single();if(routeError||!route)throw new Error("Ruta no encontrada");if(!["Asignada","Preparada"].includes(route.status))throw new Error("La ruta ya salió y no puede reordenarse");const allowed=ROUTE_MANAGERS.includes(profile.role)||route.preparation_assignee_id===user.id;if(!allowed)throw new Error("Solo quien prepara la ruta o un perfil superior puede adaptar el orden");const links=((route as any).delivery_route_dispatches||[]) as any[];const existing=new Set(links.map(x=>String(x.dispatch_id)));if(dispatchIds.length!==existing.size||dispatchIds.some(id=>!existing.has(String(id))))throw new Error("El nuevo orden debe contener exactamente las mismas instalaciones");for(const link of links){const {error}=await supabase.from("delivery_route_dispatches").update({delivery_order:Number(link.delivery_order)+1000,load_order:Number(link.load_order)+1000}).eq("id",link.id);if(error)throw new Error(error.message)}for(let index=0;index<dispatchIds.length;index++){const link=links.find(x=>String(x.dispatch_id)===String(dispatchIds[index]));const {error}=await supabase.from("delivery_route_dispatches").update({delivery_order:index+1,load_order:dispatchIds.length-index}).eq("id",link.id);if(error)throw new Error(error.message)}await supabase.from("activity_log").insert({actor_id:user.id,actor_name:profile.full_name||profile.email,module:"Despachos",action:"Adaptó orden de ruta",entity_table:"delivery_routes",entity_id:routeId,new_data:{dispatch_order:dispatchIds,reason:String(reason).trim()}});revalidatePath("/");return{ok:true};}
export async function confirmRoutePrepared(routeId:string){const {supabase}=await routeCtx();const {data:links,error:linkError}=await supabase.from("delivery_route_dispatches").select("dispatch_id").eq("route_id",routeId);if(linkError)throw new Error("No se pudieron leer las paradas de la ruta");await assertRouteClientsComplete(supabase,(links||[]).map((l:any)=>String(l.dispatch_id)));const {error}=await supabase.rpc("prepare_delivery_route_v2",{p_route_id:routeId});if(error)throw new Error(error.message);revalidatePath("/");revalidatePath("/terreno");return{ok:true};}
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
