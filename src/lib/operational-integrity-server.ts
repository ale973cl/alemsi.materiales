import {manualDispatchGuard,campaignCloseGuard,chileMonth} from "@/lib/operational-integrity";
const guideSelect="id,installation_id,campaign_id,observations,status,created_at,dispatch_lines(id,material_id,required_qty,delivered_qty,pending_qty)";
async function complete(q:any,label:string){const {data,error,count}=await q;if(error||!Array.isArray(data)||count!==data.length)throw Error("No se pudo verificar "+label+" (consulta incompleta).");return data;}
const msg=(e:unknown)=>e instanceof Error?e.message:"No se pudo verificar la operación.";
export async function validateManualDispatch(db:any,input:{installationId:string;lines:{material_id:string;quantity:number}[];observations?:string}){
 if(/CAMPAÑA\s*:/i.test(input.observations||""))throw Error("La vinculación de campaña debe realizarse desde su requerimiento, no en observaciones.");
 const {data:site,error}=await db.from("installations").select("id,name,contract_id,active").eq("id",input.installationId).single();if(error||!site?.active)throw Error("Instalación no activa o no disponible.");
 const {data:contract,error:ce}=await db.from("contracts").select("id,active,net_budget").eq("id",site.contract_id).single();if(ce||!contract?.active)throw Error("Contrato no activo o no disponible.");
 const [assignments,active,contractGuides,stockGuides,allocations]=await Promise.all([
 complete(db.from("contract_materials").select("material_id,installation_id,authorized,authorized_qty,coverage_status",{count:"exact"}).eq("contract_id",site.contract_id).eq("installation_id",site.id),"máximos por instalación"),
 complete(db.from("campaign_installations").select("campaign_id,campaigns!inner(id,label,status)",{count:"exact"}).eq("installation_id",site.id).eq("campaigns.status","Abierta"),"campañas abiertas"),
 complete(db.from("dispatches").select(guideSelect,{count:"exact"}).eq("contract_id",site.contract_id).neq("status","Anulado"),"consumo del contrato"),
 complete(db.from("dispatches").select(guideSelect,{count:"exact"}).neq("status","Anulado"),"reservas de inventario"),
 complete(db.from("contract_budget_allocations").select("allocated_net",{count:"exact"}).eq("contract_id",site.contract_id).eq("installation_id",site.id),"presupuesto por sede")
 ]);
 if(active.length){let label=active[0].campaigns?.label||"activa";try{label=JSON.parse(label).name||label}catch{}throw Error("La instalación tiene la campaña abierta "+label+". Genera la guía desde su necesidad confirmada; no se permite un despacho extraordinario paralelo.");}
 if(allocations.length>1)throw Error("Presupuesto por instalación ambiguo.");
 const ids=[...new Set([...input.lines.map(l=>l.material_id),...contractGuides.flatMap((d:any)=>(d.dispatch_lines||[]).map((l:any)=>l.material_id))])];
 const [materials,movements]=await Promise.all([
 complete(db.from("materials").select("id,name,active,current_net_price",{count:"exact"}).in("id",ids),"costos netos"),
 complete(db.from("inventory_movements").select("material_id,signed_quantity,movement_type,dispatch_line_id",{count:"exact"}).in("material_id",input.lines.map(l=>l.material_id)),"Kardex")
 ]);
 return manualDispatchGuard({siteId:site.id,siteName:site.name,lines:input.lines,assignments,materials,guides:contractGuides,stockGuides,movements,month:chileMonth(new Date()),budget:contract.net_budget,siteBudget:allocations[0]?.allocated_net});
}
export async function validateCampaignClose(db:any,id:string,force=false){
 const {data:c,error}=await db.from("campaigns").select("id,status").eq("id",id).single();if(error||c?.status!=="Abierta")throw Error("Campaña no encontrada o no abierta.");
 const [members,surveys,guides]=await Promise.all([
 complete(db.from("campaign_installations").select("installation_id,status,justification,installations(name)",{count:"exact"}).eq("campaign_id",id),"instalaciones de campaña"),
 complete(db.from("surveys").select("id,installation_id,status,survey_lines(id,material_id,shortage_qty,materials(name))",{count:"exact"}).eq("campaign_id",id),"necesidades de campaña"),
 complete(db.from("dispatches").select(guideSelect,{count:"exact"}).or("campaign_id.eq."+id+",and(campaign_id.is.null,observations.ilike.%CAMPAÑA:"+id+"%)"),"guías de campaña")
 ]);
 return campaignCloseGuard(id,members,surveys,guides,force);
}
export {msg as integrityMessage};
