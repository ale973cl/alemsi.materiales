// Estados en que la entrega ya quedó registrada: volver a confirmar no debe fallar con un error oculto.
const FINAL_DELIVERY_STATUSES=["Entregado conforme","Entrega con observaciones","Entrega parcial","Entrega parcial regularizada","Rechazado/No entregado","Entregado"];

export function isFinalDeliveryStatus(status:string|null|undefined){
  const s=String(status||"").trim();
  if(!s)return false;
  return FINAL_DELIVERY_STATUSES.includes(s);
}

export function deliveryAlreadyRegisteredMessage(guide:string|null|undefined,status:string){
  return `La guía ${guide||""} ya estaba registrada (${status}). No se volvió a descontar stock.`.replace(/\s+/g," ");
}

export function deliveryNotInTransitMessage(guide:string|null|undefined,status:string){
  return `La guía ${guide||""} no está en tránsito (estado: ${status}). Actualicé la lista; revisa la ruta.`.replace(/\s+/g," ");
}
