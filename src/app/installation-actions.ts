"use server";
import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {validateLocation} from "@/lib/chile-regions";
import {installationResponsibleFields,contactData} from "@/lib/client-contact-data";
async function ctx(){const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();if(!user)throw new Error("Sesión no válida");const {data:profile}=await supabase.from("user_profiles").select("role,active,full_name,email").eq("id",user.id).single();if(!profile?.active||!["Admin Total","Gerencia","Admin"].includes(profile.role))throw new Error("No autorizado");return{supabase,user,profile}}
export async function saveInstallationDetails(formData:FormData){const {supabase,user,profile}=await ctx();const id=String(formData.get("installation_id")||"");const name=String(formData.get("name")||"").trim();const address=String(formData.get("address")||"").trim()||null;const region=String(formData.get("region")||"").trim()||null;const city=String(formData.get("city")||"").trim()||null;const commune=String(formData.get("commune")||"").trim()||null;const collaboratorRaw=String(formData.get("collaborator_count")||"").trim();const collaborator_count=collaboratorRaw===""?null:Number(collaboratorRaw);const surfaceRaw=String(formData.get("surface_m2")||"").trim().replace(",",".");const surface_m2=surfaceRaw===""?null:Number(surfaceRaw);if(!id||!name)throw new Error("Instalación y nombre son obligatorios");if(collaborator_count!==null&&(!Number.isInteger(collaborator_count)||collaborator_count<0))throw new Error("La cantidad de colaboradoras debe ser un entero igual o mayor a 0");if(surface_m2!==null&&(!Number.isFinite(surface_m2)||surface_m2<0))throw new Error("La superficie debe ser un número igual o mayor a 0");const fields="id,name,address,region,city,commune,collaborator_count,surface_m2,base_data";const {data:old,error:oldError}=await supabase.from("installations").select(fields).eq("id",id).single();if(oldError||!old)throw Error("Instalación no encontrada");const location=validateLocation(region,commune,{oldRegion:old.region,oldCommune:old.commune});const {data,error}=await supabase.from("installations").update({name,address,...location,city,collaborator_count,surface_m2,...installationResponsibleFields(formData,old.base_data),updated_at:new Date().toISOString()}).eq("id",id).select(fields).single();if(error)throw error;await supabase.from("activity_log").insert({actor_id:user.id,actor_name:profile.full_name||profile.email,module:"Clientes e instalaciones",action:"Editar datos de instalación",entity_table:"installations",entity_id:id,old_data:old,new_data:data});revalidatePath("/");}

export async function saveInstallationResponsibleContact(formData:FormData){
 const s=await createClient(),{data:{user}}=await s.auth.getUser();if(!user)throw Error("Sesión no válida");
 const {data:profile}=await s.from("user_profiles").select("role,active").eq("id",user.id).single();
 if(!profile?.active)throw Error("No autorizado");
 const id=String(formData.get("installation_id")||"").trim(),contact=contactData(formData,"responsible");
 if(!id)throw Error("Instalación no válida");
 const {error}=await s.rpc("update_installation_responsible_contact",{p_installation_id:id,p_contact:contact});if(error)throw Error(error.message);
 revalidatePath("/contactos-instalaciones");revalidatePath("/");
}
