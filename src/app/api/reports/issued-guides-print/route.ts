import {createClient} from "@/lib/supabase/server";
import {generarGuiasPdf,type DispatchPdfInput} from "@/lib/dispatch-pdf";
import {formatInternalGuideNumber} from "@/lib/guide-number";
import {dispatchGuideQuantity} from "@/lib/dispatch-guide-quantity";
import {parsePrintGuideIds,canPrintIssuedGuide,MAX_PRINT_GUIDES} from "@/lib/issued-guide-print-policy";
export const runtime="nodejs";
const relation=(v:any)=>Array.isArray(v)?v[0]:v;

export async function POST(request:Request){
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return new Response("Sesión no válida",{status:401});
 const {data:profile}=await supabase.from("user_profiles").select("role,active").eq("id",user.id).single();
 if(!profile?.active||!["Admin Total","Gerencia","Admin","Bodega"].includes(profile.role))return new Response("No autorizado",{status:403});
 let body:any;
 try{body=await request.json()}catch{return new Response("Solicitud inválida",{status:400})}
 const ids=parsePrintGuideIds(body?.dispatch_ids);
 if(!ids)return new Response("Selecciona de 1 a "+MAX_PRINT_GUIDES+" guías directas.",{status:400});
 const rows=new Map<string,any>(),links=new Map<string,(string|null|undefined)[]>();
 for(let offset=0;offset<ids.length;offset+=50){
  const group=ids.slice(offset,offset+50);
  const [guides,routes]=await Promise.all([
   supabase.from("dispatches").select("id,status,observations,internal_number,guide_number,created_at,dispatched_at,delivered_at,installations(name,address,commune,city,region,contracts(name,code,clients(legal_name,rut))),dispatch_lines(id,required_qty,delivered_qty,materials(name,family,supplier_code,presentation,unit))").in("id",group),
   supabase.from("delivery_route_dispatches").select("dispatch_id,delivery_routes(status)").in("dispatch_id",group)
  ]);
  if(guides.error||routes.error)return new Response("No se pudo verificar la selección de guías. Intenta nuevamente.",{status:500});
  for(const d of guides.data||[])rows.set(d.id,d);
  for(const l of routes.data||[]){const values=links.get(l.dispatch_id)||[];values.push(relation(l.delivery_routes)?.status);links.set(l.dispatch_id,values);}
 }
 const ordered=ids.map(id=>rows.get(id));
 if(ordered.some(d=>!d||!canPrintIssuedGuide(d,links.get(d.id)||[])||!d.dispatch_lines?.length))
  return new Response("La selección contiene guías sin emitir, ya recibidas, asociadas a una ruta o fuera de tu alcance. Actualiza la lista; no se descargó ninguna.",{status:409});
 const documents:DispatchPdfInput[]=ordered.map(d=>{
  const i=relation(d.installations),c=relation(i?.contracts),cl=relation(c?.clients),number=formatInternalGuideNumber(d.internal_number||d.guide_number||d.id);
  return {guideNumber:number,internalNumber:number,client:cl?.legal_name||"—",clientRut:cl?.rut,contract:c?.name||"—",tenderCode:c?.code??null,installation:i?.name||"—",address:[i?.address,i?.commune,i?.city,i?.region].filter(Boolean).join(" · "),observations:d.observations,createdAt:d.created_at,deliveryStatus:d.status,lines:d.dispatch_lines.map((l:any)=>({code:l.materials?.supplier_code,product:l.materials?.name||"Material",family:l.materials?.family,presentation:l.materials?.presentation,unit:l.materials?.unit,quantity:dispatchGuideQuantity(l,false)}))};
 });
 try{
  const pdf=await generarGuiasPdf(documents);
  const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Santiago"}).format(new Date());
  return new Response(new Uint8Array(pdf),{headers:{"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="ALEMSI_Guias_Impresion_${day}_${ids.length}.pdf"`,"Cache-Control":"no-store"}});
 }catch{return new Response("No se pudo generar el PDF. Ninguna entrega fue modificada.",{status:500})}
}
