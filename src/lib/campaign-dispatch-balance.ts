/**
 * Cantidad cubierta del requerimiento de campaña.
 * Mientras la guía está en preparación/ruta, reserva lo asignado.
 * Una vez concluida una entrega, solo cubre lo recibido realmente.
 * La diferencia queda visible como necesidad que debe resolverse,
 * no como compra/guía automática.
 */
export const DELIVERY_FINAL = new Set(["Entregado conforme","Entrega con observaciones","Entrega parcial","Entrega parcial regularizada","Rechazado/No entregado"]);
export const preOutput=(status:string)=>["Borrador","Pendiente","En preparación","Preparado","Listo para despacho","Listo para ruta"].includes(status);
export function coveredCampaignQuantity(status:string,required:unknown,delivered:unknown):number{
  const reserved=Math.max(0,Number(required)||0);
  const actual=Math.max(0,Number(delivered)||0);
  return DELIVERY_FINAL.has(status)?Math.min(reserved,actual):preOutput(status)||status==="En tránsito"?reserved:0;
}

/** Cancelling replenishment resolves a requirement, never counts as received or consumed. */
export function resolvedCampaignQuantity(status:string,required:unknown,delivered:unknown,cancelled?:unknown):number{
 const covered=coveredCampaignQuantity(status,required,delivered);
 return DELIVERY_FINAL.has(status)?Math.min(Math.max(0,Number(required)||0),covered+Math.max(0,Number(cancelled)||0)):covered;
}

export function legacyUnverifiedCredits(movements:{dispatch_line_id?:string|null;material_id:string;movement_type?:string; signed_quantity:unknown}[],pendingLineIds:Set<string>){
 const byLine=new Map<string,{material:string;net:number}>();
 for(const m of movements){if(m.movement_type!=="adjustment"||!m.dispatch_line_id||!pendingLineIds.has(m.dispatch_line_id))continue;const r=byLine.get(m.dispatch_line_id)||{material:m.material_id,net:0};r.net+=Number(m.signed_quantity)||0;byLine.set(m.dispatch_line_id,r);}
 const result=new Map<string,number>();for(const r of byLine.values())result.set(r.material,(result.get(r.material)||0)+Math.max(r.net,0));return result;
}

/** The same Kardex and pre-output reservations feed stock, supply and dispatch. No second stock store. */
export function inventoryBalance(movements:{material_id:string;signed_quantity:unknown;movement_type?:string;dispatch_line_id?:string|null}[],dispatches:{status:string;dispatch_lines?:{id?:string;material_id:string;required_qty:unknown;pending_qty?:unknown}[]|null}[]){
 const ledger=new Map<string,number>(),reserved=new Map<string,number>();
 for(const m of movements){const q=Number(m.signed_quantity);if(m.signed_quantity==null||!Number.isFinite(q))throw Error("Movimiento de inventario inválido");ledger.set(m.material_id,(ledger.get(m.material_id)||0)+q);}
 const pending=new Set<string>();
 for(const d of dispatches)for(const l of d.dispatch_lines||[]){
  if(d.status==="Entrega parcial"&&Number(l.pending_qty)>0&&l.id)pending.add(l.id);
  if(preOutput(d.status)){const q=Number(l.required_qty);if(!Number.isFinite(q)||q<0)throw Error("Reserva inválida");reserved.set(l.material_id,(reserved.get(l.material_id)||0)+q);}
 }
 const unverified=legacyUnverifiedCredits(movements,pending),stock=new Map(ledger);
 for(const [id,q] of unverified)stock.set(id,(stock.get(id)||0)-q);
 return{ledger,stock,reserved,unverified};
}
// Temporal: NEXT_PUBLIC_ALEMSI_DIRECT_CAMPAIGN_GUIDES=0 restablece asignación para nuevas guías.
export const DIRECT_CAMPAIGN_GUIDES=process.env.NEXT_PUBLIC_ALEMSI_DIRECT_CAMPAIGN_GUIDES!=="0";
export const DIRECT_GUIDE_MARKER="GUÍA DIRECTA DE CAMPAÑA";
export const EXTRAORDINARY_DIRECT_GUIDE_MARKER="GUÍA DIRECTA EXTRAORDINARIA";
// Enabled for paper-signed guides; set 0 only to restore the prior digital-signature requirement for routes.
export const OPTIONAL_DELIVERY_SIGNATURE=process.env.NEXT_PUBLIC_ALEMSI_OPTIONAL_DELIVERY_SIGNATURE!=="0";
export const UNSIGNED_DELIVERY_MARKER="RECEPCION SIN FIRMA DIGITAL";
export function isUnsignedDelivery(d:{delivered_at?:string|null;observations?:string|null}){
 return Boolean(d.delivered_at&&String(d.observations||"").split(/\s*·\s*/).includes(UNSIGNED_DELIVERY_MARKER));
}
export function isDirectCampaignGuide(d:{status?:string|null;observations?:string|null}){
 const parts=String(d.observations||"").split(/\s*·\s*/);
 return parts.includes("PREPARACIÓN FÍSICA CONFIRMADA")&&((/^CAMPAÑA:[0-9a-f-]{36}$/i.test(parts[0]||"")&&parts.includes(DIRECT_GUIDE_MARKER))||(/^EXTRAORDINARIO:[0-9a-f-]{36}$/i.test(parts[0]||"")&&parts.includes(EXTRAORDINARY_DIRECT_GUIDE_MARKER)));
}
/** A direct guide has already consumed stock; only unassigned pre-output reservations belong to a route. */
export function canAssignReservedRoute(d:{status?:string|null;observations?:string|null},routes:{status?:string|null}[]){
 return ["En preparación","Listo para despacho"].includes(d.status||"")&&!isDirectCampaignGuide(d)&&!routes.some(r=>r.status!=="Anulada");
}
/** Guide for distribution is distinct from the internal picking document. */
export function deliveryGuideAvailable(d:{status?:string|null;delivered_at?:string|null;recipient_signature?:string|null;observations?:string|null},routes:{status?:string|null;prepared_at?:string|null;prepared_by?:string|null}[]){
 if(DELIVERY_FINAL.has(d.status||"")||d.status==="Entregado")return Boolean(d.delivered_at&&(d.recipient_signature||isUnsignedDelivery(d)));
 if(!["En preparación","Preparado","Listo para despacho","Listo para ruta","En tránsito"].includes(d.status||""))return false;
 if(isDirectCampaignGuide(d)&&!routes.some(r=>r.status!=="Anulada"))return true;
 return routes.some(r=>["Preparada","En tránsito","Parcialmente entregada","Completada"].includes(r.status||"")&&Boolean(r.prepared_at&&r.prepared_by));
}
