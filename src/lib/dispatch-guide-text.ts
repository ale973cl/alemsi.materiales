/** Visible title of the guide. Operational tags remain on the stored dispatch. */
const operationalTag=/^(?:PREPARACI[ÓO]N F[ÍI]SICA CONFIRMADA|PREPARACI[ÓO]N:|GU[ÍI]A DIRECTA DE CAMPA[ÑN]A|TANDA:|FECHA TANDA:|CLIENTE TANDA:|CAMPA[ÑN]A TANDA:|INSTALACIONES TANDA:|DIFERENCIA PREPARACI[ÓO]N:|RECEPCI[ÓO]N SIN FIRMA DIGITAL)/i;
export function guideCampaignTitle(observations?:string|null):string{
 const parts=String(observations||"").split(/\s*·\s*/).map(t=>t.trim()).filter(Boolean);
 if(parts[0]&&/^CAMPA[ÑN]A:/i.test(parts[0]))parts.shift();
 const visible:string[]=[];
 for(const part of parts){if(operationalTag.test(part))break;visible.push(part);}
 return visible.join(" · ").trim()||"Sin observaciones";
}

/** Do not imply receipt or conformity on an issued, unfinished or irregular delivery. */
export function guideReceiptHeading(status?:string|null,deliveredAt?:string|null):string{
 if(!deliveredAt)return status==="En tránsito"?"GUÍA EMITIDA · RECEPCIÓN PENDIENTE":"RECEPCIÓN PENDIENTE";
 switch(status){
  case "Entregado conforme":return "RECIBÍ CONFORME";
  case "Entrega con observaciones":return "ENTREGA CON OBSERVACIONES";
  case "Entrega parcial":return "ENTREGA PARCIAL";
  case "Entrega parcial regularizada":return "ENTREGA PARCIAL REGULARIZADA";
  case "Rechazado/No entregado":return "ENTREGA RECHAZADA / NO ENTREGADA";
  default:return "RECEPCIÓN REGISTRADA · ESTADO POR VERIFICAR";
 }
}
/** Count material lines, not the sum of unlike commercial units. */
export function pendingGuideLines(lines:{pending_qty?:unknown}[]):number{
 return lines.filter(l=>Number(l.pending_qty)>0).length;
}
