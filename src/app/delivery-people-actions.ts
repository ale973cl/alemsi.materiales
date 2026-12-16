"use server";

import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {DELIVERY_PERSON_ROLES,isMissingDeliveryPeopleTable,normalizeDeliveryCode,type DeliveryPerson} from "@/lib/delivery-people";

const MANAGERS=["Admin Total","Gerencia","Admin"];
const READERS=["Admin Total","Gerencia","Admin","Bodega","Supervisora"];
type Fail={ok:false;message:string};

async function ctx(roles:string[]){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)return null;
  const {data:profile}=await supabase.from("user_profiles").select("role,active,full_name,email").eq("id",user.id).single();
  if(!profile?.active||!roles.includes(profile.role))return null;
  return{supabase,user,profile};
}

// Las acciones responden con resultados legibles: un error lanzado llega oculto en producción.
export async function listDeliveryPeople():Promise<{ok:true;available:boolean;people:DeliveryPerson[];canManage:boolean}|Fail>{
  const c=await ctx(READERS);
  if(!c)return{ok:false,message:"No autorizado para ver los códigos de entrega."};
  const {data,error}=await c.supabase.from("delivery_people").select("id,code,full_name,role,active").order("code");
  if(isMissingDeliveryPeopleTable(error))return{ok:true,available:false,people:[],canManage:MANAGERS.includes(c.profile.role)};
  if(error)return{ok:false,message:"No se pudieron leer los códigos de entrega."};
  return{ok:true,available:true,people:(data||[]) as DeliveryPerson[],canManage:MANAGERS.includes(c.profile.role)};
}

export async function saveDeliveryPerson(input:{id?:string;code:string;fullName:string;role:string}):Promise<{ok:true}|Fail>{
  const c=await ctx(MANAGERS);
  if(!c)return{ok:false,message:"Solo Administración puede crear o cambiar códigos."};
  const code=normalizeDeliveryCode(input.code);
  if(!code)return{ok:false,message:"El código debe tener 4 dígitos, por ejemplo 0506."};
  const fullName=String(input.fullName||"").trim().replace(/\s+/g," ");
  if(fullName.length<2||fullName.length>120)return{ok:false,message:"Ingresa el nombre de la persona."};
  const role=(DELIVERY_PERSON_ROLES as readonly string[]).includes(input.role)?input.role:"Conductor";
  const row={code,full_name:fullName,role,updated_at:new Date().toISOString()};
  const {error}=input.id
    ?await c.supabase.from("delivery_people").update(row).eq("id",input.id)
    :await c.supabase.from("delivery_people").insert({...row,created_by:c.user.id});
  if(error?.code==="23505")return{ok:false,message:`El código ${code} ya está asignado a otra persona.`};
  if(isMissingDeliveryPeopleTable(error))return{ok:false,message:"Los códigos de entrega aún no están habilitados en esta base."};
  if(error)return{ok:false,message:"No se pudo guardar el código."};
  await c.supabase.from("activity_log").insert({actor_id:c.user.id,actor_name:c.profile.full_name||c.profile.email,module:"Administración",action:input.id?"Actualizó código de entrega":"Creó código de entrega",entity_table:"delivery_people",new_data:{code,full_name:fullName,role}});
  revalidatePath("/");
  return{ok:true};
}

export async function setDeliveryPersonActive(input:{id:string;active:boolean}):Promise<{ok:true}|Fail>{
  const c=await ctx(MANAGERS);
  if(!c)return{ok:false,message:"Solo Administración puede activar o desactivar códigos."};
  const {error}=await c.supabase.from("delivery_people").update({active:!!input.active,updated_at:new Date().toISOString()}).eq("id",input.id);
  if(error)return{ok:false,message:"No se pudo cambiar el estado del código."};
  revalidatePath("/");
  return{ok:true};
}

// required=false cuando la tabla aún no existe o no hay códigos activos: la entrega sigue como antes.
export async function lookupDeliveryCode(raw:string):Promise<{required:boolean;name?:string;role?:string;message?:string}>{
  const c=await ctx(READERS);
  if(!c)return{required:false};
  const {count,error:countError}=await c.supabase.from("delivery_people").select("id",{count:"exact",head:true}).eq("active",true);
  if(countError||!count)return{required:false};
  const code=normalizeDeliveryCode(raw);
  if(!code)return{required:true};
  const {data}=await c.supabase.from("delivery_people").select("full_name,role").eq("code",code).eq("active",true).maybeSingle();
  if(!data)return{required:true,message:`El código ${code} no existe o está inactivo.`};
  return{required:true,name:String(data.full_name),role:String(data.role)};
}
