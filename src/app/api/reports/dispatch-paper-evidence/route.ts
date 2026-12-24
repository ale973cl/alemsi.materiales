import {createClient} from "@/lib/supabase/server";
import {validatePaperPdf} from "@/lib/dispatch-paper-pdf";
import {canManagePaperEvidence,eligiblePaperEvidence,paperEvidencePath,PAPER_EVIDENCE_BUCKET,PAPER_EVIDENCE_MAX_BYTES} from "@/lib/dispatch-paper-evidence";
export const runtime="nodejs";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const unavailable=()=>json({error:"La carga de respaldos escaneados aún requiere habilitación. No se modificó la entrega."},503);
async function context(id:string){
 const path=paperEvidencePath(id);if(!path)return{response:json({error:"Folio inválido"},400)};
 const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();
 if(!user)return{response:json({error:"Sesión requerida"},401)};
 const {data:profile}=await supabase.from("user_profiles").select("role,active").eq("id",user.id).single();
 if(!profile?.active||!canManagePaperEvidence(profile.role))return{response:json({error:"No autorizado para respaldos en papel"},403)};
 const {data:guide,error:guideError}=await supabase.from("dispatches").select("id,campaign_id,status,delivered_at,recipient_signature,observations").eq("id",id).single();
 if(guideError||!guide)return{response:json({error:"Guía fuera de tu alcance."},404)};
 let operationallyClosed=false;if(guide.campaign_id&&guide.status==="En tránsito"){const {data:campaign}=await supabase.from("campaigns").select("status,operational_closed_at").eq("id",guide.campaign_id).maybeSingle();operationallyClosed=campaign?.status==="Cerrada"&&Boolean(campaign?.operational_closed_at)}
 if(!eligiblePaperEvidence(guide,operationallyClosed))return{response:json({error:"El respaldo corresponde a una entrega sin firma digital o una guía directa de campaña cerrada operativamente."},404)};
 const {data:evidence,error}=await supabase.from("dispatch_paper_evidence").select("dispatch_id,uploaded_at,registered_at,byte_size").eq("dispatch_id",id).maybeSingle();
 if(error)return{response:unavailable()};
 return{supabase,path,evidence};
}
export async function GET(request:Request){
 const url=new URL(request.url),id=url.searchParams.get("dispatch_id")||"",ctx=await context(id);
 if(ctx.response)return ctx.response;
 if(url.searchParams.get("download")!=="1")return json({attached:Boolean(ctx.evidence),uploaded_at:ctx.evidence?.uploaded_at||null,registered_at:ctx.evidence?.registered_at||null});
 if(!ctx.evidence)return json({error:"No existe un respaldo escaneado registrado"},404);
 const {data,error}=await ctx.supabase!.storage.from(PAPER_EVIDENCE_BUCKET).createSignedUrl(ctx.path!,60,{download:"Guia_firmada_"+id+".pdf"});
 if(error||!data?.signedUrl)return json({error:"No se pudo obtener el respaldo. Reintenta."},503);
 return new Response(null,{status:302,headers:{Location:data.signedUrl,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
}
export async function POST(request:Request){
 let form:FormData;
 try{form=await request.formData()}catch{return json({error:"No se pudo leer el PDF. Máximo 4 MB."},400)}
 const id=String(form.get("dispatch_id")||""),ctx=await context(id);
 if(ctx.response)return ctx.response;
 if(ctx.evidence)return json({error:"Ya existe un respaldo para este folio; el original se mantiene."},409);
 const file=form.get("file");
 if(!(file instanceof File)||!file.size||file.size>PAPER_EVIDENCE_MAX_BYTES)return json({error:"Adjunta un PDF de hasta 4 MB."},400);
 const bytes=new Uint8Array(await file.arrayBuffer());
 try{await validatePaperPdf(bytes)}catch(error){return json({error:error instanceof Error?error.message:"PDF inválido."},400)}
 const {error:uploadError}=await ctx.supabase!.storage.from(PAPER_EVIDENCE_BUCKET).upload(ctx.path!,Buffer.from(bytes),{contentType:"application/pdf",upsert:false,cacheControl:"0"});
 // Register from the immutable storage object; a retry can recover a previously uploaded file.
 const {data:registered,error:registrationError}=await ctx.supabase!.rpc("register_dispatch_paper_evidence_v1",{p_dispatch_id:id});
 if(registrationError)return json({error:uploadError?"No se pudo guardar el respaldo. Reintenta sin registrar nuevamente la entrega.":"El archivo se conservó; reintenta para cerrar el registro del respaldo."},503);
 return json({ok:true,attached:true,recovered:Boolean(uploadError)||registered===false});
}
