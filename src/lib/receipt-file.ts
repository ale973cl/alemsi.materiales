/** Validates receipt file bytes rather than trusting the browser-provided MIME or extension. */
export const MAX_RECEIPT_FILE_BYTES=4*1024*1024;
export type ReceiptMime="application/pdf"|"image/jpeg"|"image/png"|"image/webp";
export function detectReceiptMime(bytes:Uint8Array):ReceiptMime|null {
 const match=(offset:number,signature:number[])=>signature.every((v,i)=>bytes[offset+i]===v);
 // PDFs may contain an optional UTF-8 BOM, but a renamed HTML document is not accepted.
 if(match(0,[37,80,68,70,45])||match(3,[37,80,68,70,45])&&match(0,[239,187,191]))return "application/pdf";
 if(match(0,[255,216,255]))return "image/jpeg";
 if(match(0,[137,80,78,71,13,10,26,10]))return "image/png";
 if(match(0,[82,73,70,70])&&match(8,[87,69,66,80]))return "image/webp";
 return null;
}
export async function inspectReceiptFile(file:Blob):Promise<ReceiptMime> {
 if(!file.size)throw new Error("El archivo está vacío.");
 if(file.size>MAX_RECEIPT_FILE_BYTES)throw new Error("La factura supera el máximo de 4 MB.");
 const signature=new Uint8Array(await file.slice(0,16).arrayBuffer());
 const mime=detectReceiptMime(signature);
 if(!mime)throw new Error("El contenido no corresponde a un PDF, JPG, PNG o WebP válido. Descarga el PDF original y vuelve a seleccionarlo.");
 return mime;
}

const MAX_SOURCE_IMAGE_BYTES=24*1024*1024;
const sourceError="No se pudo abrir esta foto. Si es HEIC, expórtala como JPG o adjunta el PDF. También puedes ingresar la factura manualmente.";
type PhotoEncoder=(file:File)=>Promise<Blob>;
function isHeif(source:File, bytes:Uint8Array) {
 const ftyp=String.fromCharCode(...bytes.slice(4,8))==="ftyp";
 const brand=String.fromCharCode(...bytes.slice(8,32));
 return ftyp&&(/heic|heix|hevc|hevx|mif1|msf1/.test(brand)||/\.(heic|heif)$/i.test(source.name)||/^image\/hei[cf]$/i.test(source.type));
}

async function encodeReceiptPhoto(source:File):Promise<Blob>{
 const url=URL.createObjectURL(source);
 try {
  const img=new Image();
  await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(new Error(sourceError));img.src=url;});
  if(!img.naturalWidth||!img.naturalHeight)throw new Error(sourceError);
  const canvas=document.createElement("canvas");
  try {
   for(const [edge,quality] of [[3000,.86],[2600,.80],[2200,.76]]){
    const scale=Math.min(1,edge/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext("2d");
    if(!ctx)throw new Error(sourceError);
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const result=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",quality));
    if(result&&result.size&&result.size<=MAX_RECEIPT_FILE_BYTES)return result;
   }
   throw new Error("La foto sigue superando 4 MB. Toma otra foto, adjunta un PDF más liviano o usa el ingreso manual.");
  } finally{canvas.width=0;canvas.height=0}
 } finally{URL.revokeObjectURL(url)}
}

export async function prepareReceiptUpload(source:File,encode:PhotoEncoder=encodeReceiptPhoto):Promise<{file:File;mime:ReceiptMime;optimized:boolean}> {
 if(!source.size)throw new Error("El archivo está vacío.");
 const bytes=new Uint8Array(await source.slice(0,32).arrayBuffer());
 const originalMime=detectReceiptMime(bytes);
 if(originalMime&&source.size<=MAX_RECEIPT_FILE_BYTES)
  return{file:new File([source],source.name,{type:originalMime,lastModified:source.lastModified}),mime:originalMime,optimized:false};
 if(originalMime==="application/pdf")throw new Error("El PDF supera 4 MB. Adjunta una versión más liviana o usa el ingreso manual.");
 if(!originalMime&&!isHeif(source,bytes))throw new Error(sourceError);
 if(source.size>MAX_SOURCE_IMAGE_BYTES)throw new Error("La foto es demasiado grande. Toma otra foto o adjunta un PDF de hasta 4 MB.");
 const converted=await encode(source);
 const mime=await inspectReceiptFile(converted);
 if(mime!=="image/jpeg")throw new Error(sourceError);
 return{file:new File([converted],(source.name.replace(/\.[^.]+$/,"")||"factura")+"-optimizada.jpg",{type:mime,lastModified:source.lastModified}),mime,optimized:true};
}

export async function readReceiptAnalysisResponse<T>(response:Response):Promise<{extracted:T}>{
 if(response.status===413)throw new Error("El archivo supera el límite de carga. Adjunta una factura de hasta 4 MB o usa el ingreso manual.");
 const payload=await response.json().catch(()=>null);
 if(!response.ok)throw new Error(typeof payload?.error==="string"?payload.error:"No se pudo analizar la factura. Reintenta o usa el ingreso manual.");
 if(!payload?.extracted||!Array.isArray(payload.extracted.lines))throw new Error("La lectura no devolvió datos válidos. Reintenta o usa el ingreso manual.");
 return payload;
}
