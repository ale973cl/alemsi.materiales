"use server";
import {resolveEffectiveMaterials,validSurveyLines} from "@/lib/material-profile-effective";
import {isMonthlyPlan} from "@/lib/campaign-plan";
import {createPublicTokenAdminClient} from "@/lib/supabase/public-token-admin";

import {createHash} from "crypto";

function db(){return createPublicTokenAdminClient()}
function tokenHash(token:string){return createHash("sha256").update(token).digest("hex")}
type SubmittedLine={material_id:string;physical_remainder:number;condition?:"Bueno"|"Regular"|"Malo"|null;input_unit?:string|null;new_closed_qty?:number|null;used_qty?:number|null};

export async function submitSurveyToken(formData:FormData){
  const token=String(formData.get("token")||"");const informedBy=String(formData.get("informed_by")||"").trim();const submitted=JSON.parse(String(formData.get("lines")||"[]")) as SubmittedLine[];
  if(!token)throw new Error("Link inválido");if(informedBy.length<3)throw new Error("Indica el nombre de la persona que entrega la información");if(informedBy.length>120)throw new Error("El nombre informado es demasiado largo");const supabase=db();const hash=tokenHash(token);
  const {data:membership,error}=await supabase.from("campaign_installations").select("campaign_id,installation_id,status,survey_token_expires_at,survey_token_used_at,installations(contract_id,name)").eq("survey_token_hash",hash).maybeSingle();
  if(error||!membership)throw new Error("El link no es válido o fue reemplazado");
  if(membership.survey_token_used_at||membership.status==="Completada")throw new Error("Este link ya fue utilizado");
  if(!membership.survey_token_expires_at||new Date(membership.survey_token_expires_at).getTime()<Date.now())throw new Error("El link expiró. Solicita uno nuevo.");
  const {data:campaign}=await supabase.from("campaigns").select("status,label").eq("id",membership.campaign_id).single();if(!campaign||campaign.status!=="Abierta")throw new Error("La campaña ya no está abierta");
  const inst:any=Array.isArray((membership as any).installations)?(membership as any).installations[0]:(membership as any).installations;const contractId=inst?.contract_id;
  if(isMonthlyPlan(campaign.label)){
    const {error}=await supabase.rpc("confirm_monthly_requirement_v1",{p_campaign:membership.campaign_id,p_installation:membership.installation_id,p_lines:submitted,p_token_hash:hash,p_informed_by:informedBy});
    if(error)throw new Error(error.message);
    return{ok:true,installation:inst?.name||"Instalación"};
  }
  const {data:authorized,error:materialsError}=await supabase.from("contract_materials").select("material_id,installation_id,authorized,authorized_qty,coverage_status,materials(current_net_price)").eq("contract_id",contractId).or(`installation_id.is.null,installation_id.eq.${membership.installation_id}`);
  if(materialsError)throw materialsError;const byMaterial=new Map<string,any>(resolveEffectiveMaterials(authorized||[],membership.installation_id).map(item=>[item.material_id,item]));
  if(!byMaterial.size)throw new Error("La instalación no tiene materiales autorizados");if(!validSurveyLines(submitted,byMaterial))throw new Error("El conteo no coincide con los materiales autorizados");
  const lines=submitted.map(line=>{const source=byMaterial.get(line.material_id);const authorizedQty=Number(source.authorized_qty||0);const remainder=Number(line.physical_remainder||0);const shortage=Math.max(authorizedQty-remainder,0);const material:any=Array.isArray(source.materials)?source.materials[0]:source.materials;const price=Number(material?.current_net_price||0);return{material_id:line.material_id,authorized_qty:authorizedQty,physical_remainder:remainder,shortage_qty:shortage,unit_net_price:price,line_net:shortage*price}});const shortageNet=lines.reduce((s,l)=>s+l.line_net,0);
  const {data:survey,error:surveyError}=await supabase.from("surveys").upsert({campaign_id:membership.campaign_id,installation_id:membership.installation_id,supervisor_id:null,status:"Borrador",shortage_net:shortageNet,confirmed_at:null},{onConflict:"campaign_id,installation_id"}).select("id").single();if(surveyError||!survey)throw surveyError||new Error("No se pudo guardar el levantamiento");
  const {error:deleteError}=await supabase.from("survey_lines").delete().eq("survey_id",survey.id);if(deleteError)throw deleteError;const {error:insertError}=await supabase.from("survey_lines").insert(lines.map(line=>({...line,survey_id:survey.id})));if(insertError)throw insertError;
  const confirmedAt=new Date().toISOString();const {error:confirmError}=await supabase.from("surveys").update({status:"Confirmada",confirmed_at:confirmedAt,shortage_net:shortageNet}).eq("id",survey.id);if(confirmError)throw confirmError;
  const {error:completeError}=await supabase.from("campaign_installations").update({status:"Completada",completed_at:confirmedAt,survey_token_used_at:confirmedAt}).eq("campaign_id",membership.campaign_id).eq("installation_id",membership.installation_id).eq("survey_token_hash",hash).is("survey_token_used_at",null);if(completeError)throw completeError;
  const detail=submitted.map(line=>({material_id:line.material_id,physical_remainder:Number(line.physical_remainder||0),condition:line.condition||null,input_unit:line.input_unit||null,new_closed_qty:line.new_closed_qty==null?null:Number(line.new_closed_qty),used_qty:line.used_qty==null?null:Number(line.used_qty)}));
  await supabase.from("activity_log").insert({actor_name:informedBy,module:"Levantamientos",action:"Confirmar levantamiento por token",entity_table:"surveys",entity_id:survey.id,new_data:{campaign_id:membership.campaign_id,installation_id:membership.installation_id,informed_by:informedBy,confirmed_at:confirmedAt,shortage_net:shortageNet,lines,detail},observation:`Conteo informado por ${informedBy} mediante link temporal de acceso`});
  return{ok:true,installation:inst?.name||"Instalación"};
}
