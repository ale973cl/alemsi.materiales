"use server";
import {campaignCoverage} from "@/lib/campaign-plan";

import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {after} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {resolvedCampaignQuantity,inventoryBalance,DIRECT_CAMPAIGN_GUIDES,DIRECT_GUIDE_MARKER,isDirectCampaignGuide,OPTIONAL_DELIVERY_SIGNATURE} from "@/lib/campaign-dispatch-balance";
import {enqueueModuleEmail} from "@/lib/email-queue";
import {formatInternalGuideNumber} from "@/lib/guide-number";
import {normalizeDeliveryCode} from "@/lib/delivery-people";
import {isFinalDeliveryStatus,deliveryAlreadyRegisteredMessage,deliveryNotInTransitMessage} from "@/lib/delivery-idempotency";
import {resolveEffectiveMaterials} from "@/lib/material-profile-effective";
import {classifySite,preparationViolation,deliveryViolation,completenessNote} from "@/lib/complete-delivery-rule";



async function ctx(roles:string[]){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)throw new Error("Sesión no válida");
  const {data:profile}=await supabase.from("user_profiles").select("role,active,full_name,email").eq("id",user.id).single();
  if(!profile?.active||!roles.includes(profile.role))throw new Error("No autorizado para esta operación");
  return{supabase,user,profile};
}

function campaignInfo(label:string){try{return JSON.parse(label||"{}")}catch{return{name:label||"Campaña"}}}
function fillTemplate(template:string,values:Record<string,string>){return Object.entries(values).reduce((text,[key,value])=>text.replaceAll(`{${key}}`,value||"—"),template)}
async function origin(){const h=await headers();const host=h.get("x-forwarded-host")||h.get("host");const protocol=h.get("x-forwarded-proto")||"https";return host?`${protocol}://${host}`:process.env.NEXT_PUBLIC_APP_URL||""}

export async function createCampaignDispatch(input:{surveyId:string;preparedLines?:{material_id:string;quantity:number}[];requestId?:string;receiptMode?:"manual"|"digital";shortfallReason?:string;batch?:{id:string;createdAt:string;client:string;campaign:string;installations:string[];differenceNote?:string}}){
  const {supabase}=await ctx(["Admin Total","Gerencia","Admin","Bodega"]);
  const {data:survey,error}=await supabase.from("surveys").select("id,campaign_id,installation_id,status,campaigns(id,label,status),installations(id,name,address,commune,city,region,contracts(id,name,clients(id,legal_name))),survey_lines(material_id,shortage_qty)").eq("id",input.surveyId).single();
  if(error||!survey)throw new Error("Levantamiento no encontrado");
  if(survey.status!=="Confirmada")throw new Error("El levantamiento aún no está confirmado");
  const campaign:any=Array.isArray((survey as any).campaigns)?(survey as any).campaigns[0]:(survey as any).campaigns;
  if(campaign?.status!=="Abierta")throw new Error("La campaña no está abierta");
  const installation:any=Array.isArray((survey as any).installations)?(survey as any).installations[0]:(survey as any).installations;
  const contract:any=Array.isArray(installation?.contracts)?installation.contracts[0]:installation?.contracts;
  const client:any=Array.isArray(contract?.clients)?contract.clients[0]:contract?.clients;
  if(!contract?.id)throw new Error("La instalación no tiene un contrato válido");
  const {data:assignments,error:assignmentError}=await supabase.from("contract_materials")
    .select("material_id,installation_id,authorized,authorized_qty,coverage_status")
    .eq("contract_id",contract.id)
    .or(`installation_id.is.null,installation_id.eq.${survey.installation_id}`);
  if(assignmentError)throw new Error("No se pudo verificar la autorización actual de los materiales");
  const eligible=new Set(resolveEffectiveMaterials(assignments||[],String(survey.installation_id)).map(row=>row.material_id));
  const stale=(input.preparedLines||[]).find(line=>Number(line.quantity)>0&&!eligible.has(line.material_id));
  if(stale)throw new Error("Un material de la tanda ya no tiene autorización o máximo para esta instalación. Revisa su matriz antes de generar la guía.");
  if(DIRECT_CAMPAIGN_GUIDES&&Array.isArray(input.preparedLines)){
    const prepared=input.preparedLines;
    if(!input.requestId||!/^[0-9a-f-]{36}$/i.test(input.requestId)||!prepared.length||
      prepared.some(l=>!eligible.has(l.material_id)||!Number.isSafeInteger(l.quantity)||l.quantity<=0))
      throw new Error("Confirma una preparación con materiales autorizados y cantidades enteras positivas.");
    const info=campaignInfo(campaign.label||"");
    const coverage=campaignCoverage(info.coverageStartMonth,info.months);
    const title=fillTemplate(String(info.deliveryTemplate||`${info.name||"Entrega"} · {INSTALACION}`),{INSTALACION:installation?.name||"Instalación",PERIODO:coverage?.label||info.deliveryPeriod||info.name||"",CLIENTE:client?.legal_name||"",CONTRATO:contract.name||""});
 const batch=input.batch?` · TANDA:${String(input.batch.id).slice(0,80)} · FECHA TANDA:${String(input.batch.createdAt).slice(0,32)} · CLIENTE TANDA:${String(input.batch.client).slice(0,160)} · CAMPAÑA TANDA:${String(input.batch.campaign).slice(0,160)} · INSTALACIONES TANDA:${input.batch.installations.map(x=>String(x).slice(0,80)).join(" | ").slice(0,700)}`:"";
 const differences=input.batch?.differenceNote?` · DIFERENCIA PREPARACIÓN:${String(input.batch.differenceNote).slice(0,500)}`:"";
    const {data,error}=await supabase.rpc("issue_direct_campaign_dispatch_v1",{
      p_request_id:input.requestId,p_survey_id:survey.id,p_lines:prepared,
      p_observations:`CAMPAÑA:${survey.campaign_id} · ${title} · PREPARACIÓN FÍSICA CONFIRMADA · ${DIRECT_GUIDE_MARKER} · ${input.receiptMode==="digital"?"MODO RECEPCIÓN DIGITAL":"MODO RECEPCIÓN MANUAL"}${batch}${differences}`,
    });
    if(error||!data)throw Error(error?.code==="PGRST202"?"Falta habilitar la emisión directa en la base compartida. No se ha creado la guía ni descontado stock.":error?.message||"No se pudo confirmar la salida de bodega");
    revalidatePath("/");
    return{ok:true,id:String(data),allocated:prepared.length,partial:false,pendingUnits:0,dispatched:true};
  }
  const lines=((survey as any).survey_lines||[]).filter((line:any)=>eligible.has(line.material_id));
  const materialIds=[...new Set(lines.filter((l:any)=>Number(l.shortage_qty)>0).map((l:any)=>String(l.material_id)))];
  if(!materialIds.length)throw new Error("Esta instalación no tiene materiales pendientes de entrega");

  const [{data:movements,error:movementError,count:movementCount},{data:dispatches,error:dispatchReadError,count:dispatchCount}]=await Promise.all([
    supabase.from("inventory_movements").select("material_id,signed_quantity,movement_type,dispatch_line_id",{count:"exact"}).in("material_id",materialIds),
    supabase.from("dispatches").select("id,campaign_id,installation_id,status,observations,dispatch_lines(*)",{count:"exact"}).neq("status","Anulado"),
  ]);
  if(movementError||dispatchReadError||movementCount!==movements?.length||dispatchCount!==dispatches?.length)throw Error("Consulta de inventario incompleta");
  const {stock,reserved:committed}=inventoryBalance(movements||[],dispatches||[]);
  const already=new Map<string,number>();const marker=`CAMPAÑA:${survey.campaign_id}`;
  for(const d of dispatches||[]){if(String((d as any).installation_id)!==String(survey.installation_id)||((d as any).campaign_id?String((d as any).campaign_id)!==String(survey.campaign_id):!String((d as any).observations||"").includes(marker)))continue;for(const l of (d as any).dispatch_lines||[]){const id=String(l.material_id);already.set(id,(already.get(id)||0)+resolvedCampaignQuantity(String((d as any).status),l.required_qty,l.delivered_qty,l.replacement_cancelled_qty));}}

  const manual=Array.isArray(input.preparedLines);
  const chosen=new Map<string,number>();
  if(manual){
    for(const line of input.preparedLines||[]){
      const id=String(line.material_id||"");
      const qty=Number(line.quantity);
      if(!id||chosen.has(id)||!Number.isSafeInteger(qty)||qty<0)throw new Error("Prepara unidades comerciales completas, sin decimales ni productos repetidos");
      chosen.set(id,qty);
    }
    if([...chosen.keys()].some(id=>!materialIds.includes(id)))throw new Error("La preparación contiene un producto no autorizado por el levantamiento");
  }
  const alloc:{material_id:string;quantity:number}[]=[];let stillPending=0;const needs:{material_id:string;pending:number}[]=[];
  for(const l of lines){const id=String((l as any).material_id);const required=Math.floor(Math.max(Number((l as any).shortage_qty||0)-(already.get(id)||0),0));if(required<=0)continue;needs.push({material_id:id,pending:required});const available=Math.max((stock.get(id)||0)-(committed.get(id)||0),0);const capacity=Math.floor(Math.min(required,available));const quantity=manual?Number(chosen.get(id)||0):capacity;if(quantity>capacity)throw new Error("La cantidad preparada excede la necesidad o el stock disponible");if(quantity>0){alloc.push({material_id:id,quantity});committed.set(id,(committed.get(id)||0)+quantity);}stillPending+=Math.max(required-quantity,0);}
  if(!alloc.length)throw new Error("No hay unidades comerciales completas disponibles para generar esta guía. La instalación queda pendiente de revisión o abastecimiento.");
  // Regla de cliente: lo preferido es salir completa; un parcial vale solo con motivo y deja saldo pendiente.
  const siteName=String(installation?.name||"Esta instalación");
  const shortfallReason=String(input.shortfallReason||"").trim().slice(0,300);
  const siteCheck=classifySite(needs,alloc);
  if(!manual&&siteCheck.kind!=="complete"&&!shortfallReason)throw new Error(`${siteName} no tiene stock para salir completa. Déjala pendiente entera o registra el motivo para enviar lo disponible.`);
  const violation=preparationViolation(siteCheck,shortfallReason,siteName);
  if(violation)throw new Error(violation);

  const info=campaignInfo(campaign?.label||"");
  const coverage=campaignCoverage(info.coverageStartMonth,info.months);
  const template=String(info.deliveryTemplate||`${info.name||"Entrega"} · {INSTALACION}`);
  const text=fillTemplate(template,{INSTALACION:installation?.name||"Instalación",PERIODO:coverage?.label||info.deliveryPeriod||info.name||"",CLIENTE:client?.legal_name||"",CONTRATO:contract?.name||""});
   const batch=input.batch?` · TANDA:${String(input.batch.id).slice(0,80)} · FECHA TANDA:${String(input.batch.createdAt).slice(0,32)} · CLIENTE TANDA:${String(input.batch.client).slice(0,160)} · CAMPAÑA TANDA:${String(input.batch.campaign).slice(0,160)} · INSTALACIONES TANDA:${input.batch.installations.map(x=>String(x).slice(0,80)).join(" | ").slice(0,700)}`:"";
   const differences=input.batch?.differenceNote?` · DIFERENCIA PREPARACIÓN:${String(input.batch.differenceNote).slice(0,500)}`:"";
   const completeness=` · ${completenessNote(siteCheck,shortfallReason)}`;
   const observations=`CAMPAÑA:${survey.campaign_id} · ${text}${manual?" · PREPARACIÓN FÍSICA CONFIRMADA":""}${completeness}${batch}${differences}`;
  const {data:dispatchId,error:dispatchError}=await supabase.rpc("create_dispatch_reserved_v1",{p_installation_id:survey.installation_id,p_lines:alloc,p_observations:observations});
  if(dispatchError)throw new Error(dispatchError.message);
  revalidatePath("/");
  return{ok:true,id:String(dispatchId),allocated:alloc.length,partial:stillPending>0,pendingUnits:stillPending,dispatched:false};
}

// La antigua reasignación no acredita custodia y no se habilita.
export async function listDeliveryCarryover(_dispatchId:string):Promise<Record<string,number>>{
 return {};
}

type DeliveryInput={dispatchId:string;recipientName:string;recipientRut:string;recipientRole?:string;recipientEmail:string;observations?:string;signature?:string;withoutSignature?:boolean;carryoverReason?:string;delivererCode?:string;lines:{line_id:string;delivered_qty:number}[]};
export type DeliveryResult={ok:true;alreadyRegistered:boolean;status:string;emailStatus?:string;emailPending?:boolean;deliveredByName?:string|null;message?:string}|{ok:false;message:string};

// Un error lanzado en una acción de servidor llega oculto ("Server Components render").
// Esta acción responde siempre con un resultado legible y es idempotente: si la guía ya quedó
// entregada (doble clic, otra pestaña, lista desactualizada), lo informa en vez de fallar.
export async function registerDeliveryWithEmail(input:DeliveryInput):Promise<DeliveryResult>{
  const readState=async()=>{try{const {supabase}=await ctx(["Admin Total","Admin","Bodega","Supervisora","Gerencia"]);const {data}=await supabase.from("dispatches").select("status,internal_number").eq("id",input.dispatchId).maybeSingle();return data as {status?:string|null;internal_number?:number|null}|null}catch{return null}};
  const settled=(d:{status?:string|null;internal_number?:number|null}|null):DeliveryResult|null=>{
    const st=String(d?.status||"");
    if(isFinalDeliveryStatus(st))return{ok:true,alreadyRegistered:true,status:st,message:deliveryAlreadyRegisteredMessage(formatInternalGuideNumber(d?.internal_number),st)};
    return null;
  };
  const before=await readState();
  const done=settled(before);
  if(done)return done;
  if(before&&before.status&&before.status!=="En tránsito")return{ok:false,message:deliveryNotInTransitMessage(formatInternalGuideNumber(before.internal_number),String(before.status))};
  try{
    const r=await registerDeliveryCore(input);
    return{ok:true,alreadyRegistered:false,...r};
  }catch(e){
    const message=e instanceof Error?e.message:String(e);
    if(/en tr[aá]nsito|confirmarse dos veces/i.test(message)){
      const later=await readState();
      const raced=settled(later);
      if(raced)return raced;
      if(later?.status)return{ok:false,message:deliveryNotInTransitMessage(formatInternalGuideNumber(later.internal_number),String(later.status))};
    }
    console.error("DISPATCH_DELIVERY_REGISTER_ERROR",{dispatchId:input.dispatchId,error:message});
    return{ok:false,message};
  }
}

async function registerDeliveryCore(input:DeliveryInput){
  // The delivery RPC checks route assignment; Gerencia has no cross-route exception.
  const {supabase,user,profile}=await ctx(["Admin Total","Admin","Bodega","Supervisora","Gerencia"]);
  const email=String(input.recipientEmail||"").trim().toLowerCase();
  if(!email||!email.includes("@"))throw new Error("Ingresa el correo de la persona que recibe");

  if(!Array.isArray(input.lines)||!input.lines.length||input.lines.some(l=>!Number.isSafeInteger(l.delivered_qty)||l.delivered_qty<0))throw new Error("Entrega únicamente unidades comerciales completas, sin decimales.");
  // Regla de cliente completo: parcial solo por un elemento puntual, con motivo registrado.
  const {data:guideLines,error:guideLinesError}=await supabase.from("dispatch_lines").select("id,required_qty").eq("dispatch_id",input.dispatchId);
  if(guideLinesError||!guideLines?.length)throw new Error("No se pudieron leer los materiales de la guía");
  const deliveredById=new Map(input.lines.map(l=>[String(l.line_id),Number(l.delivered_qty)]));
  const deliveryRule=deliveryViolation(guideLines.map((l:any)=>({pending:Number(l.required_qty||0),delivered:Math.min(Number(deliveredById.get(String(l.id))||0),Number(l.required_qty||0))})),[input.observations,input.carryoverReason].filter(Boolean).join(" "));
  if(deliveryRule)throw new Error(deliveryRule);
  // Entregado por: con códigos activos en Administración, el código de 4 dígitos es obligatorio y se valida antes de registrar.
  const delivererCode=normalizeDeliveryCode(input.delivererCode);
  const {count:activeCodes,error:codesError}=await supabase.from("delivery_people").select("id",{count:"exact",head:true}).eq("active",true);
  if(!codesError&&activeCodes){
    if(!delivererCode)throw new Error("Ingresa el código de 4 dígitos de quien entrega.");
    const {data:person}=await supabase.from("delivery_people").select("id").eq("code",delivererCode).eq("active",true).maybeSingle();
    if(!person)throw new Error(`El código ${delivererCode} no existe o está inactivo.`);
  }
  // El cierre físico es la operación principal. Si esto falla, no se continúa.
  const args={p_dispatch_id:input.dispatchId,p_lines:input.lines,p_recipient_name:input.recipientName,p_recipient_rut:input.recipientRut,p_recipient_role:input.recipientRole||null,p_observations:input.observations||null,p_signature:input.signature||null};
  const reason=input.carryoverReason?.trim();
  if(reason)throw new Error("La reasignación en ruta requiere validar físicamente el material en la camioneta y no está habilitada.");
  const {data:dispatchMeta,error:metaError}=await supabase.from("dispatches").select("status,observations,delivery_route_dispatches(delivery_routes(status))").eq("id",input.dispatchId).single();
  if(metaError||!dispatchMeta)throw new Error("No se pudo verificar la guía ni su asignación a ruta.");
  const activeRoute=((dispatchMeta as any).delivery_route_dispatches||[]).some((x:any)=>{const route=Array.isArray(x.delivery_routes)?x.delivery_routes[0]:x.delivery_routes;return route&&route.status!=="Anulada"});
  const direct=isDirectCampaignGuide(dispatchMeta as any)&&!activeRoute;
  if(direct&&!["Admin Total","Gerencia","Admin","Bodega"].includes(profile.role))throw new Error("No tienes autorización para confirmar esta guía directa.");
  if(input.withoutSignature&&!direct&&!OPTIONAL_DELIVERY_SIGNATURE)throw new Error("La recepción sin firma en rutas aún no está habilitada.");
  const {data:status,error}=direct
    ?await supabase.rpc("register_direct_campaign_delivery_v1",{...args,p_without_signature:!!input.withoutSignature})
    :input.withoutSignature?await supabase.rpc("register_dispatch_delivery_unsigned_v1",{...args,p_signature:null}):await supabase.rpc("register_dispatch_delivery_v2",args);
  if(error)throw new Error(direct&&error.code==="PGRST202"?"Falta habilitar la recepción de guías directas. No se ha registrado la entrega.":error.message);
  let deliveredByName:string|null=null;
  if(delivererCode&&!codesError&&activeCodes){
    const {data:name,error:delivererError}=await supabase.rpc("set_dispatch_deliverer_v1",{p_dispatch_id:input.dispatchId,p_code:delivererCode});
    if(delivererError)console.error("DISPATCH_DELIVERER_CODE_ERROR",{dispatchId:input.dispatchId,error:delivererError.message});
    else deliveredByName=String(name||"")||null;
  }

  // El saldo físico queda fuera de stock hasta la regularización transaccional.

  // Desde aquí, PDF/correo son respaldo secundario: nunca deben derribar una entrega ya registrada.
  // Corren después de responder (after): PDF, archivo en Drive y SMTP tardaban ~10 s y bloqueaban la pantalla.
  const {error:emailMarkError}=await supabase.from("dispatches").update({recipient_email:email,email_status:"Pendiente"}).eq("id",input.dispatchId);
  if(emailMarkError)console.error("DISPATCH_DELIVERY_EMAIL_MARK_ERROR",{dispatchId:input.dispatchId,error:emailMarkError.message});
  const base=await origin();
  after(async()=>{
  let emailStatus="Pendiente";
  let emailError:string|null=null;
  try{
    const {data:d,error:dispatchLoadError}=await supabase.from("dispatches").select("id,internal_number,installations(name,contracts(name,clients(legal_name)))").eq("id",input.dispatchId).single();
    if(dispatchLoadError)throw dispatchLoadError;
    const installation:any=Array.isArray((d as any)?.installations)?(d as any).installations[0]:(d as any)?.installations;
    const contract:any=Array.isArray(installation?.contracts)?installation.contracts[0]:installation?.contracts;
    const client:any=Array.isArray(contract?.clients)?contract.clients[0]:contract?.clients;
    const queued=await enqueueModuleEmail(supabase,{module:"dispatch",event:"signed_delivery_copy",emailType:"signed_delivery_copy",relatedTable:"dispatches",relatedId:input.dispatchId,subject:`Comprobante de entrega ${formatInternalGuideNumber(d?.internal_number)} · ALEMSI`,summary:"Se registró la entrega de materiales. Este correo corresponde al respaldo informado por la persona que recibió.",to:[email],facts:{Cliente:client?.legal_name||"—",Contrato:contract?.name||"—",Instalación:installation?.name||"—",Receptor:input.recipientName,...(deliveredByName?{"Entregado por":deliveredByName}:{}),Estado:String(status||"Entregado")},actionUrl:base?`${base}/despachos/${input.dispatchId}/guia`:null,idempotencyKey:`signed-delivery:${input.dispatchId}:${String(status)}`});
    emailStatus=String((queued as any)?.status||(queued as any)?.delivery?.status||"Pendiente");
  }catch(mailError){
    emailError=mailError instanceof Error?mailError.message:String(mailError);
    console.error("DISPATCH_DELIVERY_EMAIL_ERROR",{dispatchId:input.dispatchId,error:emailError});
    await supabase.from("dispatches").update({recipient_email:email,email_status:"Pendiente"}).eq("id",input.dispatchId);
  }

  await supabase.from("activity_log").insert({actor_id:user.id,actor_name:profile.full_name||profile.email,module:"Despachos",action:"Registró entrega y correo de receptor",entity_table:"dispatches",entity_id:input.dispatchId,new_data:{recipient_email:email,email_status:emailStatus,email_error:emailError,delivered_by_code:deliveredByName?delivererCode:null,delivered_by_name:deliveredByName}});
  });
  revalidatePath("/");
  return{status:String(status),emailStatus:"Pendiente",emailPending:true,deliveredByName};
}

// Un error lanzado en una acción de servidor llega oculto en producción ("Server Components render").
// Por eso esta acción responde siempre con un resultado legible y es idempotente.
export async function createComplementaryDispatch(input:{parentDispatchId:string}):Promise<{ok:true;id:string;existing:boolean;label:string}|{ok:false;message:string}>{
  try{
    const {supabase}=await ctx(["Admin Total","Admin","Bodega"]);
    const findChild=async()=>{const {data}=await supabase.from("dispatches").select("id,internal_number,guide_number,status").eq("parent_dispatch_id",input.parentDispatchId).neq("status","Anulado").order("created_at",{ascending:false}).limit(1);return (data||[])[0] as any};
    const existing=await findChild();
    if(existing)return{ok:true,id:String(existing.id),existing:true,label:formatInternalGuideNumber(existing.internal_number)||existing.guide_number||"guía complementaria"};
    const {data,error}=await supabase.rpc("create_complementary_dispatch_v2",{p_parent_dispatch_id:input.parentDispatchId});
    if(error){
      const raced=/Ya existe gu[ií]a complementaria/i.test(error.message)?await findChild():null;
      if(raced)return{ok:true,id:String(raced.id),existing:true,label:formatInternalGuideNumber(raced.internal_number)||raced.guide_number||"guía complementaria"};
      return{ok:false,message:error.message};
    }
    const created=await findChild();
    revalidatePath("/");
    return{ok:true,id:String(data),existing:false,label:formatInternalGuideNumber(created?.internal_number)||created?.guide_number||"guía complementaria"};
  }catch(e){return{ok:false,message:e instanceof Error?e.message:String(e)}}
}


export async function regularizeDispatchLine(input:{requestId:string;dispatchId:string;lineId:string;kind:"warehouse_return"|"damage"|"unlocated"|"site_excess";quantity:number;reason:string}){
 try{
  const {supabase}=await ctx(["Admin Total","Admin","Bodega"]);
  if(!Number.isSafeInteger(input.quantity)||input.quantity<1)throw Error("Indica unidades enteras mayores que cero.");
  const {data,error}=await supabase.rpc("regularize_dispatch_line_v1",{p_request_id:input.requestId,p_dispatch_id:input.dispatchId,p_line_id:input.lineId,p_kind:input.kind,p_quantity:input.quantity,p_reason:input.reason.trim()});
  if(error)throw Error(error.code==="PGRST202"?"Esta versión necesita habilitar la migración de regularización por línea; no se cambió la guía.":error.message);
  revalidatePath("/");revalidatePath("/terreno");
  return {ok:true as const,closed:Boolean(data?.closed)};
 }catch(e){return {ok:false as const,message:e instanceof Error?e.message:String(e)};}
}
