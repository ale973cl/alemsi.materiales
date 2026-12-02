type Relation<T>=T|T[]|null|undefined;
const one=<T,>(value:Relation<T>):T|undefined=>Array.isArray(value)?value[0]:value??undefined;
type Receipt={document_type?:string;document_folio?:string;invoice_number?:string;document_date?:string;invoice_date?:string};
type Dispatch={guide_number?:string;internal_number?:string;installations?:Relation<{name?:string;contracts?:Relation<{clients?:Relation<{legal_name?:string}>}>}>};
type Movement={movement_type:string;signed_quantity:unknown;observation?:string;receipt_lines?:Relation<{receipts?:Relation<Receipt>}>;dispatch_lines?:Relation<{dispatches?:Relation<Dispatch>}>};
export function movementDescription(m:Movement){
 const r=one(one(m.receipt_lines)?.receipts),d=one(one(m.dispatch_lines)?.dispatches),site=one(d?.installations),client=one(one(site?.contracts)?.clients)?.legal_name;
 const q=Number(m.signed_quantity),folio=r?.document_folio||r?.invoice_number,guide=d?.guide_number||d?.internal_number;
 if(m.movement_type==="receipt")return {title:folio?"Entrada por "+(r?.document_type||"factura").toLocaleLowerCase("es-CL")+" N.º "+folio:"Entrada · documento no vinculado",detail:m.observation||"",documentDate:r?.document_date||r?.invoice_date};
 if(m.movement_type==="dispatch")return {title:guide?"Salida con guía "+guide:"Salida · guía no vinculada",detail:[client&&"Cliente: "+client,site?.name&&"Instalación: "+site.name,m.observation].filter(Boolean).join(" · ")||"Cliente no vinculado"};
 if(m.movement_type==="adjustment"&&/^(Merma por vencimiento|Merma por daño|Otra merma|Faltante no encontrado|Sobrante encontrado) · Toma física aprobada/.test(m.observation||""))return {title:(m.observation||"").split(" · ")[0],detail:m.observation||""};
 if(m.movement_type==="adjustment")return {title:q>=0?(guide?"Regularización de entrada · guía "+guide:"Ajuste de entrada"):(guide?"Regularización de salida · guía "+guide:"Ajuste de salida"),detail:[client,site?.name,m.observation].filter(Boolean).join(" · ")};
 return {title:q>=0?"Entrada de inventario":"Salida de inventario",detail:m.observation||"Origen no identificado"};
}
