"use client";
import {useEffect,useRef,useState} from "react";
import {invoiceUnitNet} from "@/lib/invoice-reconciliation";
import {inspectReceiptFile,prepareReceiptUpload,prepareReceiptPhotoPages,receiptPdfPageCount,readReceiptAnalysisResponse,type ReceiptMime} from "@/lib/receipt-file";

export type ExtractedInvoice={
 supplier_name?:string|null;supplier_rut?:string|null;recipient_rut?:string|null;document_type?:string|null;folio?:string|null;date?:string|null;
 net?:number|null;vat?:number|null;total?:number|null;payment_condition?:string|null;payment_days?:number|null;
 lines?:{description:string;supplier_code?:string|null;quantity?:number|null;unit?:string|null;unit_net?:number|null;line_net?:number|null}[];
 warnings?:string[];
};
export default function InvoiceReader({onExtract,onFile,compact=false}:{onExtract:(value:ExtractedInvoice)=>void;onFile:(file:File|null)=>void;compact?:boolean}){
 const [file,setFile]=useState<File|null>(null),[mime,setMime]=useState<ReceiptMime|null>(null),[url,setUrl]=useState("");
 const [analyzing,setAnalyzing]=useState(false),[error,setError]=useState(""),[extracted,setExtracted]=useState<ExtractedInvoice|null>(null);
 const [preparing,setPreparing]=useState(false),[optimized,setOptimized]=useState(false);
 const [photos,setPhotos]=useState<File[]>([]),[expectedPages,setExpectedPages]=useState(0),[pageCount,setPageCount]=useState(0);
 const selection=useRef(0);
 useEffect(()=>()=>{selection.current++},[]);
 useEffect(()=>{
  if(!file||!mime){setUrl("");return}
  // The File.type supplied by some browsers is empty/octet-stream for real PDFs.
  // A typed Blob fixes PDF preview without weakening server-side content validation.
  const objectUrl=URL.createObjectURL(new Blob([file],{type:mime}));
  setUrl(objectUrl);
  return()=>URL.revokeObjectURL(objectUrl);
 },[file,mime]);
 const analyze=async(target?:File|null,recognized?:ReceiptMime)=>{
  const current=target||file;if(!current)return;
  const request=++selection.current;
  onFile(current);
  setAnalyzing(true);setError("");
  try{
   const actualMime=recognized||await inspectReceiptFile(current);
   const form=new FormData();
   form.append("file",new File([current],current.name,{type:actualMime}));
   const response=await fetch("/api/receipts/analyze",{method:"POST",body:form});
   const body=await readReceiptAnalysisResponse<ExtractedInvoice>(response);
   if(request!==selection.current)return;
   setExtracted(body.extracted);
   onExtract(body.extracted);
  }catch(e:any){if(request===selection.current)setError(e?.message||"Error de lectura de la factura")}
  finally{if(request===selection.current)setAnalyzing(false)}
 };
 const chooseFile=async(next:File|null)=>{
  const currentSelection=++selection.current;
  setPhotos([]);setExpectedPages(0);setPageCount(0);setFile(null);setMime(null);setExtracted(null);setError("");setAnalyzing(false);setPreparing(Boolean(next));setOptimized(false);onFile(null);
  if(!next)return;
  try{
   const ready=await prepareReceiptUpload(next);
   if(currentSelection!==selection.current)return;
   const count=ready.mime==="application/pdf"?await receiptPdfPageCount(ready.file):1;
   if(currentSelection!==selection.current)return;
   setFile(ready.file);setMime(ready.mime);setPageCount(count);setOptimized(ready.optimized);setPreparing(false);
   await analyze(ready.file,ready.mime);
  }catch(e:any){
   if(currentSelection===selection.current){setPreparing(false);setError(e?.message||"No se pudo abrir la factura");}
  }
 };
 const resetReading=()=>{selection.current++;setFile(null);setMime(null);setExtracted(null);setPageCount(0);setError("");setAnalyzing(false);setPreparing(false);setOptimized(false);onFile(null)};
 const addPhotos=(newFiles:File[])=>{
  if(!newFiles.length)return;
  resetReading();setPhotos(old=>[...old,...newFiles]);
 };
 const chooseUploads=(files:File[])=>{
  if(!files.length)return;
  const pdfs=files.filter(f=>f.type==="application/pdf"||/\.pdf$/i.test(f.name));
  if(pdfs.length){if(files.length!==1){setError("Adjunta un solo PDF o agrega solo fotografías de la misma factura.");return}void chooseFile(pdfs[0]);return}
  addPhotos(files);
 };
 const readPhotos=async()=>{
  if(!photos.length)return;
  if(expectedPages>0&&photos.length!==expectedPages){setError("Faltan o sobran páginas según la cantidad indicada.");return}
  const currentSelection=++selection.current;setPreparing(true);setError("");setExtracted(null);onFile(null);
  try{const ready=await prepareReceiptPhotoPages(photos);
   if(currentSelection!==selection.current)return;
   setFile(ready.file);setMime(ready.mime);setPageCount(photos.length);setOptimized(ready.optimized);setPreparing(false);
   await analyze(ready.file,ready.mime);
  }catch(e:any){if(currentSelection===selection.current){setError(e?.message||"No se pudieron reunir las fotos");setPreparing(false)}}
 };
 return <section className="invoiceReader" style={{padding:16,border:"1px solid #c9dce4",borderRadius:12,margin:"12px 0",background:"#f8fbfc"}}>
  <h3 style={{margin:"0 0 8px"}}>Documento de factura y lectura asistida</h3>
  <p style={{fontSize:12,marginTop:0}}>Adjunta un PDF (hasta 4 MB) o reúne una fotografía por cada hoja del mismo folio. El lector propone los datos y permite comparar contra la OC; la confirmación de inventario es independiente de esta lectura.</p>
  <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
   <input type="file" multiple disabled={preparing||analyzing} accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={e=>{chooseUploads(Array.from(e.target.files||[]));e.target.value=""}} aria-label="Adjuntar PDF o fotografías de factura"/>
   <label style={{display:"inline-flex",alignItems:"center",gap:6,cursor:"pointer",padding:"8px 10px",border:"1px solid #c9dce4",borderRadius:8,fontSize:13,position:"relative",overflow:"hidden"}}>Agregar foto de otra hoja<input type="file" disabled={preparing||analyzing} accept="image/*" capture="environment" style={{position:"absolute",inset:0,opacity:0,width:"100%",height:"100%",cursor:"pointer"}} onChange={e=>{const f=e.target.files?.[0];if(f)addPhotos([f]);e.target.value=""}} aria-label="Fotografiar hoja de la factura con cámara"/></label>
   <button type="button" disabled={(!file&&!photos.length)||analyzing||preparing||Boolean(photos.length&&expectedPages>0&&photos.length!==expectedPages)} onClick={()=>void(photos.length?readPhotos():analyze())}>{preparing?"Preparando documento…":analyzing?"Analizando factura…":extracted?"Releer factura completa":"Leer factura completa"}</button>
   {file&&<span style={{fontSize:12}}>{file.name} · {pageCount} {pageCount===1?"página":"páginas"} · {Math.ceil(file.size/1024)} KB{optimized?" · Fotografía optimizada":""}</span>}
  </div>
  {photos.length>0&&<div style={{marginTop:10}}><label>Cantidad de hojas esperada (opcional)<input type="number" min="0" step="1" value={expectedPages||""} onChange={e=>{const next=Math.max(0,Math.floor(Number(e.target.value)||0));if(file&&next>0&&photos.length!==next)resetReading();setExpectedPages(next)}} disabled={preparing||analyzing}/></label><p>{photos.length} {photos.length===1?"hoja capturada":"hojas capturadas"}{expectedPages>0?" de "+expectedPages:""}. Agrégalas en orden; se guardarán como una sola factura.</p><ol>{photos.map((p,i)=><li key={i}>{p.name}<button type="button" disabled={preparing||analyzing} onClick={()=>{resetReading();setPhotos(old=>old.filter((_,index)=>index!==i))}}>Quitar hoja</button></li>)}</ol></div>}
  {url&&(mime==="application/pdf"?<div style={{marginTop:12}}><iframe src={url} title="Vista previa de la factura PDF" style={{width:"100%",height:340,border:"1px solid #d9e6ee",borderRadius:8}}/><a href={url} target="_blank" rel="noopener noreferrer">Abrir PDF original en otra pestaña</a></div>:<img src={url} alt="Vista previa de la fotografía de la factura" style={{maxWidth:"100%",maxHeight:340,objectFit:"contain",marginTop:12}}/>)}
  {error&&<p className="warning" role="alert">{error}</p>}
  {extracted&&<div style={{marginTop:12}}>
   <b>Lectura propuesta · Revisión humana obligatoria</b>
   <p style={{fontSize:12}}>Proveedor: {extracted.supplier_name||"Sin identificar"} · RUT: {extracted.supplier_rut||"Sin identificar"} · Folio: {extracted.folio||"—"}</p>
   {!compact&&<div style={{overflowX:"auto"}}><table style={{minWidth:580,width:"100%",fontSize:12}}><thead><tr><th>Producto leído en la factura</th><th>Cantidad</th><th>Neto línea</th><th>Neto unitario calculado</th></tr></thead><tbody>
    {(extracted.lines||[]).map((line,i)=><tr key={i}><td>{line.description}</td><td>{line.quantity??"—"}</td><td>{line.line_net??"—"}</td><td>{invoiceUnitNet(line)||"—"}</td></tr>)}
   </tbody></table></div>}
   {!!extracted.warnings?.length&&<p className="warning">{extracted.warnings.join(" · ")}</p>}
  </div>}
 </section>;
}
