/**
 * Cantidad cubierta del requerimiento de campaña.
 * Mientras la guía está en preparación/ruta, reserva lo asignado.
 * Una vez concluida una entrega, solo cubre lo recibido realmente.
 * La diferencia queda visible como necesidad que debe resolverse,
 * no como compra/guía automática.
 */
const DELIVERY_FINAL = new Set(["Entregado conforme","Entrega con observaciones","Entrega parcial","Entrega parcial regularizada","Rechazado/No entregado"]);
export function coveredCampaignQuantity(status:string,required:unknown,delivered:unknown):number{
  const reserved=Math.max(0,Number(required)||0);
  const actual=Math.max(0,Number(delivered)||0);
  return status==="Anulado"?0:DELIVERY_FINAL.has(status)?Math.min(reserved,actual):reserved;
}

export function legacyUnverifiedCredits(movements:{dispatch_line_id?:string|null;material_id:string;movement_type?:string; signed_quantity:unknown}[],pendingLineIds:Set<string>){
 const byLine=new Map<string,{material:string;net:number}>();
 for(const m of movements){if(m.movement_type!=="adjustment"||!m.dispatch_line_id||!pendingLineIds.has(m.dispatch_line_id))continue;const r=byLine.get(m.dispatch_line_id)||{material:m.material_id,net:0};r.net+=Number(m.signed_quantity)||0;byLine.set(m.dispatch_line_id,r);}
 const result=new Map<string,number>();for(const r of byLine.values())result.set(r.material,(result.get(r.material)||0)+Math.max(r.net,0));return result;
}
