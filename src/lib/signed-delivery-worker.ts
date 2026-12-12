export type SignedPdf={filename:string;contentType:string;content:Buffer};
export type SignedOutcome={result:"sent"|"retry"|"blocked"|"unknown";reason?:string;filename?:string};
type SignedTransport={ok:true}|{ok:false;errorType:string};
type SignedDependencies={
 prepare:()=>Promise<SignedPdf>;
 archive:(pdf:SignedPdf)=>Promise<void>;
 markSending:()=>Promise<boolean>;
 send:(pdf:SignedPdf)=>Promise<SignedTransport>;
};

/** Production deployment connected to the production database (independent of the send switch). */
export function productionSignedDeliveryTarget(env:Record<string,string|undefined>=process.env):boolean{
 if(env.VERCEL_ENV!=="production")return false;
 const ref=env.ALEMSI_SIGNED_DELIVERY_PROD_SUPABASE_REF?.trim();
 if(!ref||!/^[a-z0-9]+$/.test(ref))return false;
 try{return new URL(env.NEXT_PUBLIC_SUPABASE_URL||"").hostname===ref+".supabase.co"}catch{return false}
}

/** Real sending also requires the explicit switch; jobs created while it is off wait for it. */
export function productionSignedDeliveryEnabled(env:Record<string,string|undefined>=process.env):boolean{
 return productionSignedDeliveryTarget(env)&&env.ALEMSI_SIGNED_DELIVERY_SEND==="1";
}

export function validSignedPdf(file:SignedPdf|null|undefined):file is SignedPdf{
 return !!file&&file.contentType==="application/pdf"&&/\.pdf$/i.test(file.filename)&&Buffer.isBuffer(file.content)&&
  file.content.subarray(0,5).toString()==="%PDF-"&&file.content.subarray(-128).toString().includes("%%EOF");
}

export async function attemptSignedDelivery(deps:SignedDependencies):Promise<SignedOutcome|null>{
 let pdf:SignedPdf;
 try{pdf=await deps.prepare()}catch{return{result:"retry",reason:"No se pudo generar el PDF firmado"}}
 if(!validSignedPdf(pdf))return{result:"retry",reason:"No se generó un PDF válido; no se envió correo"};
 try{await deps.archive(pdf)}catch{return{result:"retry",reason:"El archivo del PDF aún está pendiente; no se envió correo"}}
 if(!await deps.markSending())return null;
 try{
  const sent=await deps.send(pdf);
  if(sent.ok)return{result:"sent",filename:pdf.filename};
  if(sent.errorType==="recipient_policy")return{result:"blocked",reason:"Destinatario bloqueado por la política de correo"};
  if(sent.errorType==="delivery_unknown")return{result:"unknown",reason:"No se pudo verificar la aceptación SMTP. Revisión manual antes de reenviar."};
  return{result:"retry",reason:"SMTP "+sent.errorType};
 }catch{return{result:"unknown",reason:"Resultado de SMTP no verificable. Revisión manual antes de reenviar."}}
}
