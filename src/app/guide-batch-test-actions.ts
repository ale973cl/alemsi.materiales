"use server";
import {createClient} from "@/lib/supabase/server";
import {loadContractMaterialMatrix} from "@/app/material-profile-actions";
import {guideBatchTestStatus} from "@/lib/guide-batch-test-status";
import {reconcileGuideBatch,type SitePaperProfile} from "@/lib/guide-configuration";
export async function getGuideBatchSaveStatus(){return guideBatchTestStatus();}
export async function saveSimulatedGuideBatch(input:{contractId:string;batchId:string;guides:unknown;profiles:SitePaperProfile[]}){
 const readiness=guideBatchTestStatus();if(!readiness.enabled)return{ok:false as const,error:readiness.reason};
 try{
 const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)throw Error("Sesión no válida");
 const {data:profile}=await db.from("user_profiles").select("role,active").eq("id",user.id).single();
 if(!profile?.active||!["Admin Total","Gerencia"].includes(profile.role))throw Error("Solo Gerencia o Admin Total puede probar el guardado.");
 const matrix=await loadContractMaterialMatrix(input.contractId);
 if(!Array.isArray(input.profiles)||input.profiles.length>5000)throw Error("Configuraciones inválidas");
 const batch=reconcileGuideBatch(input.guides,matrix.installations,matrix.catalogMaterials,input.profiles);
 if(!batch.complete)throw Error("Tanda con conflictos: "+batch.errors.slice(0,5).join(" · "));
 if(batch.rows.length>5000)throw Error("Máximo 5.000 configuraciones por tanda");
 // The pilot preserves the legacy pack-based stock model. Roll configuration is explicitly QA metadata, not active delivery policy.
 const rows=batch.rows.map(r=>({siteId:r.siteId,materialId:r.material.id,monthlyCommercial:r.quantity/r.months/(r.profile?.rollsPerPack||1),sourceCommercial:r.quantity/(r.profile?.rollsPerPack||1),period:r.period,folios:r.folios,profile:r.profile?{kind:r.profile.kind,rollsPerPack:r.profile.rollsPerPack,deliveryUnit:r.profile.deliveryUnit}:null}));
 const {data,error}=await db.rpc("save_guide_batch_profile_pilot",{p_contract:input.contractId,p_batch:input.batchId,p_rows:rows});
 if(error||!data?.ok)throw Error(error?.message||"El guardado no se confirmó");
 return{ok:true as const,saved:Number(data.saved||0),preserved:Number(data.preserved||0),idempotent:Boolean(data.idempotent)};
 }catch(e){return{ok:false as const,error:e instanceof Error?e.message:"No se pudo guardar la tanda"};}
}
