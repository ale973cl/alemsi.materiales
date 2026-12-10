"use client";
import {useState} from "react";
import {prepareReceiptUpload} from "@/lib/receipt-file";
export default function ReceiptOriginalUpload({receiptId,enabled,onSaved}:{receiptId:string;enabled:boolean;onSaved:()=>Promise<void>}){
 const [file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const upload=async()=>{if(!file||busy||!enabled)return;setBusy(true);setError("");try{
  const ready=await prepareReceiptUpload(file);const form=new FormData();form.set("receipt_id",receiptId);form.set("file",ready.file);
  const response=await fetch("/api/receipts/document",{method:"POST",body:form});const payload=await response.json().catch(()=>null);
  if(response.status===413)throw new Error("El archivo supera el límite de carga de 4 MB.");
  if(!response.ok||payload?.stored!==true)throw new Error(payload?.error||"No se pudo adjuntar. Reintenta sin registrar otra recepción.");
  await onSaved();
 }catch(e){setError(e instanceof Error?e.message:"Falló el adjunto. Reintenta sin registrar otra recepción.");}finally{setBusy(false);}};
 return <div><p className="warning">Adjunto pendiente. No vuelvas a registrar la recepción para cargar el respaldo.</p>{enabled?<><label>Seleccionar factura original<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);setError("");}}/></label><button type="button" disabled={!file||busy} onClick={()=>void upload()}>{busy?"Adjuntando…":"Adjuntar / reintentar"}</button></>:<p>Solo quien registró la recepción puede adjuntarla dentro de la ventana autorizada.</p>}{error&&<p role="alert">{error}</p>}</div>;
}
