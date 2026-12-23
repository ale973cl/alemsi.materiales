"use client";
import {useEffect,useState} from "react";
export default function DispatchPaperEvidencePanel({dispatchId,guideNumber,onClose}:{dispatchId:string;guideNumber:string;onClose:()=>void}){
 const endpoint="/api/reports/dispatch-paper-evidence?dispatch_id="+encodeURIComponent(dispatchId);
 const [attached,setAttached]=useState<boolean|null>(null),[file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[uploadedAt,setUploadedAt]=useState("");
 useEffect(()=>{const controller=new AbortController();fetch(endpoint,{cache:"no-store",signal:controller.signal}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error||"No se pudo consultar el respaldo.");setAttached(Boolean(result.attached));setUploadedAt(result.uploaded_at||"")}).catch(e=>{if(e.name!=="AbortError")setMessage(e.message)});return()=>controller.abort();},[endpoint]);
 async function upload(){if(!file||busy||attached!==false)return;if(file.size>4*1024*1024){setMessage("El PDF supera 4 MB.");return}setBusy(true);setMessage("");try{
 const fd=new FormData();fd.append("dispatch_id",dispatchId);fd.append("file",file);const r=await fetch("/api/reports/dispatch-paper-evidence",{method:"POST",body:fd});const j=await r.json().catch(()=>({error:"No se pudo cargar el PDF. Verifica el límite de 4 MB."}));
 if(!r.ok){if(r.status===409)setAttached(true);throw Error(j.error||"Error guardando el respaldo.")}setAttached(true);setFile(null);setMessage(j.recovered?"Respaldo original ya conservado; quedó registrado. No se reemplazó.":"Respaldo escaneado registrado correctamente.");
 }catch(e:any){setMessage(e.message)}finally{setBusy(false)}}
 return <section className="notice" aria-label={"Respaldo firmado de "+guideNumber}><div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",justifyContent:"space-between"}}><b>Respaldo escaneado · {guideNumber}</b><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cerrar</button></div>
 <p>Adjunta el documento firmado en papel correspondiente a este folio. No cambia la recepción, el inventario ni la firma digital.</p>
 {attached===null&&!message&&<p role="status">Consultando disponibilidad…</p>}
 {attached===true&&<p>Respaldo registrado{uploadedAt?" el "+new Date(uploadedAt).toLocaleDateString("es-CL"):""}. <a href={endpoint+"&download=1"}>Descargar PDF escaneado</a></p>}
 {attached===false&&<><label>PDF firmado (máximo 4 MB)<input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);setMessage("")}}/></label><button type="button" disabled={!file||busy} onClick={()=>void upload()}>{busy?"Guardando…":"Adjuntar PDF al folio"}</button></>}
 {message&&<p role="status">{message}</p>}</section>
}
