import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "jsr:@supabase/supabase-js@2";

const roles=["Admin Total","Gerencia","Admin","Supervisora","Finanzas","Bodega"];
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});

Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return json({error:"Método no permitido"},405);
 const authorization=req.headers.get("authorization");if(!authorization)return json({error:"Sesión no válida"},401);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const caller=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
 const {data:{user:actor},error:userError}=await caller.auth.getUser();if(userError||!actor)return json({error:"Sesión no válida"},401);
 const {data:actorProfile}=await caller.from("user_profiles").select("role,active,full_name,email").eq("id",actor.id).single();
 if(!actorProfile?.active||!["Admin Total","Gerencia"].includes(actorProfile.role))return json({error:"No autorizado para administrar usuarios"},403);
 const manager=actorProfile.role==="Gerencia";
 const body=await req.json();const action=String(body.action||"");
 const fullName=String(body.full_name||"").trim(),email=String(body.email||"").trim().toLowerCase(),role=String(body.role||""),active=body.active!==false;
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});

 if(action==="create"){
  if(manager&&role==="Admin Total")return json({error:"Gerencia no puede crear Admin Total"},403);
  const initialPassword=String(body.initial_password||"");
  if(!fullName||!/^\S+@\S+\.\S+$/.test(email)||!roles.includes(role))return json({error:"Nombre, correo y perfil válido son obligatorios"},400);
  if(initialPassword.length<8)return json({error:"La clave temporal debe tener al menos 8 caracteres"},400);
  const {data:created,error:createError}=await admin.auth.admin.createUser({email,password:initialPassword,email_confirm:true,user_metadata:{full_name:fullName}});
  if(createError)return json({error:createError.message},400);
  const createdUser=created.user;if(!createdUser)return json({error:"Supabase no devolvió el usuario creado"},500);
  const {error:profileError}=await admin.from("user_profiles").upsert({id:createdUser.id,full_name:fullName,email,role,active,updated_at:new Date().toISOString()},{onConflict:"id"});
  if(profileError){await admin.auth.admin.deleteUser(createdUser.id);return json({error:profileError.message},500)}
  await admin.from("activity_log").insert({actor_id:actor.id,actor_name:actorProfile.full_name||actorProfile.email,module:"Usuarios",action:"Creó usuario",entity_table:"user_profiles",entity_id:createdUser.id,new_data:{full_name:fullName,email,role,active},observation:`Usuario Auth creado con clave temporal. Perfil asignado: ${role==="Admin"?"Operaciones":role}`});
  return json({ok:true,id:createdUser.id,email,role,active});
 }

 if(action==="set_temp_password"){
  if(manager)return json({error:"Restablecimiento reservado a soporte técnico"},403);
  const userId=String(body.user_id||"");
  const temporaryPassword=String(body.temporary_password||"");
  if(!userId)return json({error:"Usuario obligatorio"},400);
  if(temporaryPassword.length<8)return json({error:"La clave temporal debe tener al menos 8 caracteres"},400);
  const {data:profile,error:profileError}=await admin.from("user_profiles").select("id,full_name,email,role,active").eq("id",userId).single();
  if(profileError||!profile)return json({error:"Usuario no encontrado"},404);
  const {error:authError}=await admin.auth.admin.updateUserById(userId,{password:temporaryPassword,email_confirm:true});
  if(authError)return json({error:authError.message},400);
  await admin.from("activity_log").insert({actor_id:actor.id,actor_name:actorProfile.full_name||actorProfile.email,module:"Usuarios",action:"Asignó clave temporal",entity_table:"user_profiles",entity_id:userId,new_data:{email:profile.email,role:profile.role},observation:"Clave temporal configurada por Admin Total."});
  return json({ok:true,user_id:userId,email:profile.email});
 }

 if(action==="bulk_set_temp_password"){
  if(manager)return json({error:"Operación masiva reservada a soporte técnico"},403);
  const temporaryPassword=String(body.temporary_password||"");
  if(temporaryPassword.length<8)return json({error:"La clave temporal debe tener al menos 8 caracteres"},400);
  const {data:profiles,error:profilesError}=await admin.from("user_profiles").select("id,full_name,email,role,active").eq("active",true);
  if(profilesError)return json({error:profilesError.message},500);
  const results:any[]=[];
  for(const profile of profiles||[]){
   const {error:authError}=await admin.auth.admin.updateUserById(profile.id,{password:temporaryPassword,email_confirm:true});
   results.push({id:profile.id,email:profile.email,role:profile.role,ok:!authError,error:authError?.message||null});
  }
  const failed=results.filter(item=>!item.ok);
  await admin.from("activity_log").insert({actor_id:actor.id,actor_name:actorProfile.full_name||actorProfile.email,module:"Usuarios",action:"Activó credenciales temporales",entity_table:"user_profiles",entity_id:actor.id,new_data:{total:results.length,correctos:results.length-failed.length,fallidos:failed.length},observation:"Se asignó la clave temporal común a todos los perfiles activos con cuenta Auth."});
  if(failed.length)return json({error:`No se pudieron actualizar ${failed.length} usuarios`,results},500);
  return json({ok:true,count:results.length,results});
 }

 if(action==="update"){
  if(!fullName||!/^\S+@\S+\.\S+$/.test(email)||!roles.includes(role))return json({error:"Nombre, correo y perfil válido son obligatorios"},400);
  const userId=String(body.user_id||"");if(!userId)return json({error:"Usuario obligatorio"},400);
  const {data:oldProfile,error:oldError}=await admin.from("user_profiles").select("id,full_name,email,role,active").eq("id",userId).single();
  if(oldError||!oldProfile)return json({error:"Usuario no encontrado"},404);
  if(manager&&(oldProfile.role==="Admin Total"||role==="Admin Total"))return json({error:"Gerencia no puede modificar ni asignar el perfil Admin Total"},403);
  if(userId===actor.id&&(email!==String(oldProfile.email||"").toLowerCase()||role!==actorProfile.role||!active))return json({error:"No puedes cambiar tu propio correo, perfil o estado desde esta ficha"},400);
  const authUpdate:any={email,user_metadata:{full_name:fullName},email_confirm:true};
  const {data:authUser,error:authError}=await admin.auth.admin.updateUserById(userId,authUpdate);if(authError)return json({error:authError.message},400);
  const {data:updated,error:profileError}=await admin.from("user_profiles").update({full_name:fullName,email,role,active,updated_at:new Date().toISOString()}).eq("id",userId).select("id,full_name,email,role,active").single();
  if(profileError)return json({error:profileError.message},500);
  await admin.from("activity_log").insert({actor_id:actor.id,actor_name:actorProfile.full_name||actorProfile.email,module:"Usuarios",action:"Actualizar usuario",entity_table:"user_profiles",entity_id:userId,old_data:oldProfile,new_data:updated,observation:email!==oldProfile.email?"Se actualizó también el correo de acceso en Supabase Auth.":null});
  return json({ok:true,user:updated,auth_email:authUser.user?.email||email});
 }
 return json({error:"Acción no válida"},400);
});
