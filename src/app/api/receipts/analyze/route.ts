import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {inspectReceiptFile,receiptPdfPageCount} from "@/lib/receipt-file";

export const runtime="nodejs";
export async function POST(request:NextRequest){
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.json({error:"No autorizado"},{status:401});
 const {data:profile}=await supabase.from("user_profiles").select("role,active").eq("id",user.id).single();
 if(!profile?.active||!["Admin Total","Gerencia","Admin","Bodega","Finanzas"].includes(profile.role))return NextResponse.json({error:"Sin autorización para analizar documentos"},{status:403});
 const key=process.env.GEMINI_API_KEY;
 if(!key)return NextResponse.json({error:"Gemini no configurado: falta GEMINI_API_KEY en el entorno Preview."},{status:503});
 const form=await request.formData();
 const file=form.get("file");
 if(!(file instanceof File))return NextResponse.json({error:"Adjunta la factura"},{status:400});
 let detectedMime:string;
 try{detectedMime=await inspectReceiptFile(file)}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Factura inválida"},{status:400})}
 let pageCount=1;
 try{if(detectedMime==="application/pdf")pageCount=await receiptPdfPageCount(file)}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"PDF inválido"},{status:400})}
 const base64=Buffer.from(await file.arrayBuffer()).toString("base64");
 const instruction=`Extrae los datos visibles de esta factura chilena. No estimes ni inventes. Devuelve SOLO JSON válido con:
 El archivo contiene ${pageCount} página(s) reales. Lee todas en orden, incluidas las fotos de continuación, y devuelve pages_read con la cantidad de páginas efectivamente examinadas y multiple_documents=true si hay facturas de distinto folio o emisor. Un mismo emisor y folio es una sola factura con varias hojas. Registra todas las líneas reales, sin repetir encabezados, subtotales acumulados, copias idénticas de la misma página ni totales repetidos; no fusiones líneas legítimas iguales. Una hoja de continuación puede no imprimir el folio. Si hay más de un documento, no combines sus montos ni sus líneas.\n Lee por separado el RUT del emisor (proveedor) y el RUT del receptor (comprador). Si no es legible, usa null; nunca sustituyas el RUT del comprador por el del emisor.
 { "supplier_name":string|null,"supplier_rut":string|null,"recipient_rut":string|null,"document_type":string|null,"folio":string|null,"date":string|null,"net":number|null,"vat":number|null,"total":number|null,"payment_condition":string|null,"payment_days":number|null,"lines":[{"description":string,"supplier_code":string|null,"quantity":number|null,"unit":string|null,"unit_net":number|null,"line_net":number|null}],"warnings":string[], "pages_read":number, "multiple_documents":boolean }
Transcribe cada fila sin agrupar, aun si comparte nombre, cantidad o precio. Conserva literalmente color, tamaño, gramaje, capacidad, marca, código, presentación y unidades por envase; no reemplaces variantes por categorías genéricas. Si una característica no se lee, no la deduzcas de otra fila: informa la duda en warnings. Devuelve precio cero solo si el cero es visible, no por ausencia. Formato de fecha YYYY-MM-DD si es legible; montos CLP sin separadores. line_net debe ser el NETO TOTAL de esa línea, sin IVA. unit_net solo si aparece explícito; si no aparece, déjalo null porque el sistema calculará line_net / quantity. En warnings explica textos o cifras ilegibles, datos ausentes y discrepancias de suma. Las líneas no son productos del maestro ALEMSI; NO hagas equivalencia automática.`;
 try{
  const catalog=await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",{headers:{"x-goog-api-key":key},cache:"no-store",signal:AbortSignal.timeout(12000)});
  if(!catalog.ok){console.error("receipt_gemini_catalog",{status:catalog.status});return NextResponse.json({error:"No se pudo consultar el catálogo de modelos de esta clave (HTTP "+catalog.status+")."},{status:502});}
  const listing=await catalog.json();
  const supported=(listing.models||[]).filter((m:{name?:string;supportedGenerationMethods?:string[]})=>m.supportedGenerationMethods?.includes("generateContent")&&m.name?.startsWith("models/gemini-")&&m.name.includes("flash")&&!m.name.includes("preview")&&!m.name.includes("experimental")&&!m.name.includes("image")&&!m.name.includes("audio")&&!m.name.includes("omni")).map((m:{name:string})=>m.name.replace("models/","")) as string[];
  const priority=(m:string)=>/flash-lite$/.test(m)?0:/flash$/.test(m)?1:2;
  supported.sort((a,b)=>priority(a)-priority(b)||b.localeCompare(a));
  if(!supported.length)return NextResponse.json({error:"La clave no ofrece modelos Gemini Flash compatibles con generateContent. Revisa el proyecto en Google AI Studio."},{status:502});
  let res:Response|null=null;
  let chosen="";
  let lastStatus=0;
  for(const model of supported.slice(0,6)){
   for(let attempt=0;attempt<2;attempt++){
    const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent",{
     method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":key},
     signal:AbortSignal.timeout(45000),
     body:JSON.stringify({contents:[{parts:[{text:instruction},{inline_data:{mime_type:detectedMime,data:base64}}]}],generationConfig:{temperature:0,responseMimeType:"application/json"}})
    });
    if(response.ok){res=response;chosen=model;break;}
    lastStatus=response.status;
    console.error("receipt_gemini_http",{status:response.status,model,attempt:attempt+1});
    if(response.status===429&&attempt===0){await new Promise(resolve=>setTimeout(resolve,20000));continue;}
    break;
   }
   if(res||lastStatus!==404)break;
  }
  if(!res)return NextResponse.json({error:lastStatus===429?"Gemini devolvió HTTP 429: límite de cuota del proyecto.":lastStatus===404?"Ninguno de los modelos Flash anunciados para esta clave aceptó la solicitud (404).":"Gemini rechazó la lectura (HTTP "+lastStatus+")."},{status:502});
  const data=await res.json();
  const raw=(data?.candidates?.[0]?.content?.parts||[]).map((p:{text?:string})=>p.text||"").join("");
  const parsed=JSON.parse(raw);
  if(!parsed||typeof parsed!=="object"||!Array.isArray(parsed.lines))throw new Error("Respuesta inválida");
  if(parsed.multiple_documents===true)return NextResponse.json({error:"Se detectaron facturas con distintos folios o emisores. Agrupa solo las hojas de una factura y vuelve a leer."},{status:422});
  if(pageCount>1&&(parsed.pages_read!==pageCount||parsed.multiple_documents!==false))return NextResponse.json({error:"No se pudo confirmar la lectura de todas las "+pageCount+" páginas del mismo folio. Revisa las fotos y vuelve a leer."},{status:422});
  return NextResponse.json({ok:true,extracted:parsed,model:chosen,pageCount,verified:false,inventory_updated:false},{headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error("receipt_gemini_exception",{message:error instanceof Error?error.message:"unknown"});return NextResponse.json({error:"No se pudo analizar la factura. Revisa el archivo o ingresa los datos manualmente."},{status:502});}
}
