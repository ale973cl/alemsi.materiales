"use server";
import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";

const failure=(error:string)=>({ok:false as const,error});

export async function registerInventoryCount(formData:FormData){
 const supabase=await createClient();const {data:{user},error:authError}=await supabase.auth.getUser();if(authError||!user)return failure("Sesión no válida. Vuelve a iniciar sesión.");
 const {data:profile,error:profileError}=await supabase.from("user_profiles").select("role,active,full_name,email").eq("id",user.id).single();
 if(profileError||!profile?.active||!["Admin Total","Gerencia","Admin","Operaciones","Bodega"].includes(profile.role))return failure("No autorizado para ajustar inventario.");
 const materialId=String(formData.get("material_id")||"");const physicalRaw=formData.get("physical_qty");const physical=Number(physicalRaw);const reason=String(formData.get("reason")||"").trim();
 if(!materialId||typeof physicalRaw!=="string"||!physicalRaw.trim()||!Number.isSafeInteger(physical)||physical<0)return failure("Ingresa un conteo de unidades comerciales completas (sin decimales).");
 if(reason.length<5)return failure("El motivo del ajuste debe tener al menos 5 caracteres.");
 const {data:rows,error}=await supabase.from("inventory_movements").select("signed_quantity").eq("material_id",materialId);
 if(error){console.error("inventory count read failed",error.code);return failure("No se pudo consultar el stock. Intenta nuevamente.");}
 const system=(rows||[]).reduce((a,r)=>a+Number(r.signed_quantity||0),0);if(!Number.isSafeInteger(system))return failure("El Kardex contiene un saldo fraccionario anterior. Requiere conciliación de unidades por administración.");const difference=physical-system;if(Math.abs(difference)<0.000001)return{ok:true as const,system,physical,difference:0};
 const {data:movement,error:insertError}=await supabase.from("inventory_movements").insert({material_id:materialId,movement_type:"adjustment",quantity:Math.abs(difference),signed_quantity:difference,created_by:user.id,observation:`Conteo físico. ${reason}. Stock sistema: ${system}; conteo: ${physical}`}).select("id").single();
 if(insertError){console.error("inventory count insert failed",insertError.code);return failure("No se pudo confirmar el ajuste. Revisa el Kardex antes de reintentar.");}
 await supabase.from("activity_log").insert({actor_id:user.id,actor_name:profile.full_name||profile.email,module:"Inventario",action:"Ajuste por conteo físico",entity_table:"inventory_movements",entity_id:movement?.id,new_data:{material_id:materialId,stock_sistema:system,conteo_fisico:physical,diferencia:difference},observation:reason});
 revalidatePath("/");return{ok:true as const,system,physical,difference};
}
