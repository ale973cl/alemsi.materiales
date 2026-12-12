import "server-only";
import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {renderEmail,type EmailModule} from "@/lib/email-engine";
import {enviarCorreoSmtp} from "@/lib/email-smtp";
import {dispatchEvidenceQuantity} from "@/lib/dispatch-evidence";
import {isQaReceiptMessage,isSmtpDeliveryEnabled} from "./email-recipient-policy";
import {generarGuiaPdf} from "@/lib/dispatch-pdf";
import {archiveGuidePdf} from "@/lib/google-drive";
import {attemptSignedDelivery,productionSignedDeliveryEnabled,type SignedPdf} from "./signed-delivery-worker";

type ProcessResult={id:string;processed:boolean;ok:boolean;status:string;errorType?:string|null;blockedRecipients?:string[]};
function serviceDb(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL?.trim(),key=process.env.SUPABASE_SECRET_KEY?.trim();
 if(!url||!key)return null;
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
function campaignFromObservations(value?:string|null){
 const obs=String(value||"");const marked=obs.match(/CAMPAÑA:([^\n\r|]+)/i)?.[1]?.trim();
 if(marked&&!/^[0-9a-f-]{36}$/i.test(marked))return marked;
 const readable=obs.match(/(?:Campaña|CAMPAÑA)\s*[:\-]\s*([^\n\r|]+)/i)?.[1]?.trim();
 return readable&&!/^[0-9a-f-]{36}$/i.test(readable)?readable:null;
}
const one=(x:any)=>Array.isArray(x)?x[0]:x;
function trustedActionUrl(payload:any){
 const path=String(payload.action_path||"");
 if(!/^\/despachos\/[0-9a-f-]{36}\/guia$/.test(path))return null;
 const host=process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
 const base=process.env.ALEMSI_PUBLIC_BASE_URL?.trim()||(host?`https://${host}`:null);
 if(!base)return null;
 try{const url=new URL(path,base);return url.protocol==="https:"?url.toString():null}catch{return null}
}

async function processSignedJob(db:any,item:any):Promise<ProcessResult>{
 const id=String(item.id),enabled=productionSignedDeliveryEnabled()&&item.delivery_environment==="production";
 if(!enabled)return {id,processed:false,ok:false,status:item.status,errorType:"environment_policy"};
 const token=randomUUID();
 const {data,error}=await db.rpc("claim_signed_delivery_email_v1",{p_id:id,p_token:token,p_environment:"production"});
 if(error)throw Error(error.message);
 const job=one(data);if(!job)return{id,processed:false,ok:item.status==="Enviado",status:item.status};
 let guide:any,installation:any,contract:any,client:any;
 const outcome=await attemptSignedDelivery({
  prepare:async()=>{
   const {data:d,error}=await db.from("dispatches").select("id,internal_number,guide_number,observations,recipient_name,recipient_email,recipient_rut,recipient_role,recipient_signature,created_at,delivered_at,delivered_by,document_id,document_url,storage_status,installations(name,address,commune,city,region,contracts(name,clients(legal_name,rut))),dispatch_lines(required_qty,delivered_qty,materials(name,family,supplier_code,presentation,unit))").eq("id",job.related_id).single();
   if(error||!d?.delivered_at||!d?.recipient_signature)throw Error("No hay entrega firmada");
   guide=d;installation=one(d.installations);contract=one(installation?.contracts);client=one(contract?.clients);
   let responsible="—";
   if(d.delivered_by){const {data:p}=await db.from("user_profiles").select("full_name,email").eq("id",d.delivered_by).maybeSingle();responsible=p?.full_name||p?.email||"—"}
   const number=String(d.internal_number||d.guide_number||d.id),filename=`guia-${number.replace(/[^a-zA-Z0-9._-]/g,"-")}.pdf`;
   const content=await generarGuiaPdf({guideNumber:number,internalNumber:number,client:client?.legal_name||"Sin cliente",clientRut:client?.rut||"—",contract:contract?.name||"Sin contrato",installation:installation?.name||"Sin instalación",address:[installation?.address,installation?.commune,installation?.city,installation?.region].filter(Boolean).join(" · "),observations:d.observations,responsible,recipientName:d.recipient_name,recipientRut:d.recipient_rut,recipientRole:d.recipient_role,recipientEmail:d.recipient_email,createdAt:d.created_at,deliveredAt:d.delivered_at,signature:d.recipient_signature,lines:(d.dispatch_lines||[]).map((l:any)=>{const m=one(l.materials);return{code:m?.supplier_code,product:m?.name||"Material",family:m?.family,presentation:m?.presentation,unit:m?.unit,quantity:dispatchEvidenceQuantity(d.delivered_at,l)}})});
   return {filename,contentType:"application/pdf",content};
  },
  archive:async(pdf:SignedPdf)=>{
   if(guide.storage_status==="Archivado"&&guide.document_id&&guide.document_url)return;
   const archived=await archiveGuidePdf({pdf:pdf.content,filename:pdf.filename,archiveKey:guide.id,client:client?.legal_name||"Sin cliente",contract:contract?.name||"Sin contrato",campaign:campaignFromObservations(guide.observations)||"Sin campaña",region:installation?.region||"Sin región",archiveDate:guide.delivered_at});
   const {error}=await db.from("dispatches").update({document_id:archived.id,document_url:archived.webViewLink,storage_status:"Archivado"}).eq("id",guide.id);
   if(error)throw Error(error.message);
  },
  markSending:async()=>{
   const {data,error}=await db.from("email_queue").update({processing_phase:"Enviando",processing_started_at:new Date().toISOString()})
    .eq("id",id).eq("processing_token",token).eq("status","Procesando").eq("processing_phase","Preparando").select("id").maybeSingle();
   if(error)throw Error(error.message);
   return Boolean(data);
  },
  send:async pdf=>{
   const payload=job.payload||{},summary=String(payload.summary||"Se registró la entrega de materiales.");
   const html=renderEmail({module:"dispatch",event:"signed_delivery_copy",title:job.subject,summary,facts:payload.facts||{},actionUrl:trustedActionUrl(payload)});
   return enviarCorreoSmtp({to:job.to_addresses,cc:job.cc_addresses||[],subject:job.subject,text:summary,html,attachments:[pdf],messageId:`signed-delivery-${id}@alemsi.cl`});
  },
 });
 if(!outcome)return{id,processed:false,ok:false,status:"Procesando"};
 const {data:saved,error:finishError}=await db.rpc("finish_signed_delivery_email_v1",{p_id:id,p_token:token,p_result:outcome.result,p_error:outcome.reason??null,p_filename:outcome.filename??null});
 if(finishError||!saved)throw Error(finishError?.message||"No se pudo registrar el resultado del envío");
 const status=outcome.result==="sent"?"Enviado":outcome.result==="retry"?(Number(job.attempts)>=5?"Fallido":"Pendiente"):"Bloqueado";
 return {id,processed:true,ok:outcome.result==="sent",status,errorType:outcome.reason};
}

export async function processQueuedEmailById(id:string):Promise<ProcessResult>{
 if(!isSmtpDeliveryEnabled())return{id,processed:false,ok:false,status:"Pendiente",errorType:"delivery_disabled"};
 const db=serviceDb();
 if(!db)return{id,processed:false,ok:false,status:"Pendiente",errorType:"configuration"};
 const {data:item,error:loadError}=await db.from("email_queue").select("*").eq("id",id).maybeSingle();
 if(loadError||!item)return{id,processed:false,ok:false,status:"No encontrado",errorType:loadError?.message||"not_found"};
 if(item.email_type==="signed_delivery_copy")return processSignedJob(db,item);
 if(item.status!=="Pendiente")return{id,processed:false,ok:item.status==="Enviado",status:item.status};
 if(isQaReceiptMessage(item.subject,JSON.stringify(item.payload||{})))return{id,processed:false,ok:false,status:"Pendiente",errorType:"delivery_disabled"};
 const {data:claimed,error:claimError}=await db.from("email_queue").update({status:"Procesando"}).eq("id",id).eq("status","Pendiente").select("id").maybeSingle();
 if(claimError||!claimed)return{id,processed:false,ok:false,status:"Pendiente",errorType:claimError?.message||"already_claimed"};
 const payload:any=item.payload||{},module=(item.module||payload.module||"alerts") as EmailModule,event=String(item.event_code||payload.event||item.email_type||"notification"),summary=String(payload.summary||"Existe una actualización en el proceso de materiales.");
 const html=renderEmail({module,event,title:item.subject,summary,facts:payload.facts||{},actionUrl:payload.action_url||null});
 const delivery=await enviarCorreoSmtp({to:item.to_addresses,cc:item.cc_addresses||[],subject:item.subject,text:summary,html});
 const attempts=Number(item.attempts||0)+1;
 if(delivery.ok){
  await db.from("email_queue").update({status:"Enviado",attempts,sent_at:new Date().toISOString(),last_error:null}).eq("id",id);
  await db.from("email_events").insert({email_queue_id:id,event_type:"sent",provider_message_id:null,detail:{module,event,provider:"smtp",status:delivery.status,attachments:[]}});
  return{id,processed:true,ok:true,status:"Enviado"};
 }
 const blocked=delivery.errorType==="recipient_policy"||delivery.errorType==="delivery_unknown";
 const status=blocked?"Bloqueado":attempts>=5?"Fallido":"Pendiente",lastError=delivery.errorType==="recipient_policy"?`Bloqueado por política de destinatarios del entorno: ${(delivery.blockedRecipients||[]).join(", ")}`:`SMTP ${delivery.errorType}`;
 await db.from("email_queue").update({status,attempts,last_error:lastError}).eq("id",id);
 await db.from("email_events").insert({email_queue_id:id,event_type:blocked?"blocked":"failed",provider_message_id:null,detail:{module,event,provider:"smtp",status:lastError}});
 return{id,processed:true,ok:false,status,errorType:delivery.errorType,blockedRecipients:delivery.blockedRecipients};
}

export async function processPendingEmailQueue(limit=20,signedOnly=false){
 if(!isSmtpDeliveryEnabled())return{processed:0,results:[] as ProcessResult[],configurationError:false};
 const db=serviceDb(),production=productionSignedDeliveryEnabled();
 if(!db)return{processed:0,results:[] as ProcessResult[],configurationError:true};
 if(signedOnly&&!production)return{processed:0,results:[] as ProcessResult[],configurationError:false};
 if(production){
  const {error}=await db.rpc("recover_signed_delivery_email_v1");
  if(error&&signedOnly)throw Error(error.message);
 }
 let due=db.from("email_queue").select("id").eq("status","Pendiente").lt("attempts",5);
 if(signedOnly)due=due.eq("email_type","signed_delivery_copy").eq("delivery_environment","production").lte("next_attempt_at",new Date().toISOString());
 else due=due.neq("email_type","signed_delivery_copy");
 const {data:queue,error}=await due.order("created_at").limit(Math.max(1,Math.min(limit,50)));
 if(error)throw error;
 const results:ProcessResult[]=[];
 for(const item of queue||[]){
  try{results.push(await processQueuedEmailById(String(item.id)))}
  catch(e){console.error("EMAIL_QUEUE_PROCESS_ERROR",{id:item.id,error:e instanceof Error?e.message:"Error desconocido"});results.push({id:String(item.id),processed:false,ok:false,status:"Error de procesamiento",errorType:"processing"})}
 }
 return{processed:results.filter(x=>x.processed).length,results,configurationError:false};
}
