function selectedProject(env:Record<string,string|undefined>):boolean {
 const ref=String(env.ALEMSI_RECEIPT_TEST_SUPABASE_REF||"").trim();
 if(!/^[a-z0-9]{20}$/.test(ref))return false;
 try{
  const url=new URL(env.NEXT_PUBLIC_SUPABASE_URL||"");
  return url.protocol==="https:" && !url.username && !url.password && !url.port && url.hostname===ref+".supabase.co";
 }catch{return false}
}
export function receiptTransactionsEnabled(env:Record<string,string|undefined>=process.env):boolean {
 return env.ALEMSI_RECEIPT_V2==="1" && selectedProject(env);
}
export type ReceiptConfirmationStatus={enabled:boolean;reason:string; mode?:"confirm"|"partial_draft"};
export function receiptConfirmationStatus(env:Record<string,string|undefined>=process.env):ReceiptConfirmationStatus {
 if(env.ALEMSI_RECEIPT_V2!=="1"||env.ALEMSI_RECEIPT_V3!=="1")
  return {enabled:false,reason:"La confirmación única de recepciones no está habilitada en este ambiente. No se registró inventario."};
 if(!selectedProject(env))
  return {enabled:false,reason:"La conexión no coincide con la base autorizada para Recepción. Se bloqueó el guardado."};
 return {enabled:true,reason:"La factura y su ingreso a inventario se registran en una transacción.",mode:"confirm"};
}
export const canRegisterReceiptWithOrder=(role:string)=>["Admin Total","Admin","Bodega"].includes(role);
export function receiptConfirmationForRole(role:string,env:Record<string,string|undefined>=process.env):ReceiptConfirmationStatus {
 const status=receiptConfirmationStatus(env);
 if(!status.enabled||role==="Admin Total")return status;
 if(role==="Bodega")
  return {enabled:true,mode:"partial_draft",reason:"La factura se registra pendiente de cotejo. Bodega no ingresa stock de una recepción con OC."};
 if(role==="Admin")
  return {enabled:true,mode:"partial_draft",reason:"Al confirmar, la factura se registra y el stock entra de inmediato a tu nombre. Gerencia queda informada; no necesita aprobar."};
 return {enabled:false,reason:"Tu perfil no registra recepciones. Gerencia y Finanzas pueden confirmar el cotejo de documentos pendientes."};
}
// DECISIONES 2026-12-16: todos los perfiles reciben sin OC; el sistema asigna el código de movimiento.
export const RECEIPT_WITHOUT_ORDER_ROLES=["Admin Total","Admin","Gerencia","Finanzas","Bodega"];
export function receiptWithoutOrderForRole(role:string,env:Record<string,string|undefined>=process.env):ReceiptConfirmationStatus {
 const status=receiptConfirmationStatus(env);
 if(!status.enabled)return status;
 if(RECEIPT_WITHOUT_ORDER_ROLES.includes(role))
  return {enabled:true,mode:"confirm",reason:"Sin OC, el sistema asigna un código de movimiento y el stock entra de inmediato a tu nombre, con el motivo que indiques."};
 return {enabled:false,reason:"Tu perfil no registra recepciones sin OC."};
}
export function receiptSingleStepEnabled(env:Record<string,string|undefined>=process.env):boolean {
 return receiptConfirmationStatus(env).enabled;
}
