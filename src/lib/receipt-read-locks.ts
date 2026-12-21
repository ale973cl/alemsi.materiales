// These locks describe the initial read; editing a discrepancy never unlocks a reconciled field.
type ReadNumber=number|null|undefined;
type Header={
 supplier_rut?:string|null;recipient_rut?:string|null;document_type?:string|null;
 folio?:string|null;date?:string|null;net?:ReadNumber;vat?:ReadNumber;total?:ReadNumber;
};
const amount=(n:ReadNumber):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0;
const validDate=(s:string)=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+"T00:00:00Z");
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;
};
const validRut=(s:string|null|undefined)=>{
 const raw=(s||"").toUpperCase().replace(/[.\s-]/g,"");
 if(!/^\d{7,8}[0-9K]$/.test(raw))return false;
 const sum=raw.slice(0,-1).split("").reverse().reduce((n,x,i)=>n+Number(x)*(2+i%6),0);
 const digit=11-sum%11;
 return raw.at(-1)===(digit===11?"0":digit===10?"K":String(digit));
};
export function receiptReadLocks(h:Header){
 return {
  issuer:validRut(h.supplier_rut),recipient:validRut(h.recipient_rut),
  type:["Factura","Boleta","Guía de despacho","Otro"].includes(h.document_type||""),
  folio:Boolean(h.folio?.trim()&&h.folio.trim().length<=100),date:validDate(h.date||""),
  totals:amount(h.net)&&amount(h.vat)&&amount(h.total)&&Math.abs(h.net+h.vat-h.total)<=1,
 };
}

export function receiptLineLocks(line:{quantity?:ReadNumber;unit_net?:ReadNumber;line_net?:ReadNumber},expectedQuantity?:number,expectedPrice?:number){
 const qty=line.quantity;
 const quantity=amount(qty)&&Number.isSafeInteger(qty)&&qty>0;
 const net=quantity&&amount(line.line_net)?line.line_net/qty:line.unit_net;
 const price=amount(net)&&(!quantity||!amount(line.line_net)||!amount(line.unit_net)||Math.abs(line.line_net-(qty*line.unit_net))<=1);
 return {
  quantity:quantity&&(expectedQuantity===undefined||qty===expectedQuantity),
  price:price&&(expectedPrice===undefined||Math.abs(net-expectedPrice)<0.005),
 };
}
