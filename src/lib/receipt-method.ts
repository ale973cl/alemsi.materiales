export type ReceiptMethod=""|"manual"|"gemini";
const valid=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
export function paymentDueDate(date:string,condition:string,days:number){if(!valid(date)||!["Contado","Crédito"].includes(condition)||!Number.isInteger(days)||days<0||days>365)return null;const d=new Date(date+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+(condition==="Contado"?0:days));return d.toISOString().slice(0,10)}
export function validateReceiptPayment(date:string,condition:unknown,days:unknown,due:unknown){const p=String(condition||"Sin confirmar"),n=Number(days||0),d=String(due||"");if(!["Sin confirmar","Contado","Crédito"].includes(p)||!Number.isInteger(n)||n<0||n>365)throw Error("Condición o plazo de pago inválido");if(d&&(!valid(d)||d<date))throw Error("Fecha de vencimiento inválida");return {payment_condition:p,payment_days:p==="Crédito"?n:0,payment_due:p==="Sin confirmar"?null:d||paymentDueDate(date,p,n)}}

export type ReceiptAmountDraft={net:string;vat:string;total:string};
export const emptyReceiptAmountDraft:ReceiptAmountDraft={net:"",vat:"",total:""};
const validAmount=(s:string)=>Number.isFinite(Number(s))&&Number(s)>=0;

export function editReceiptNet(draft:ReceiptAmountDraft, raw:string, isInvoice:boolean):ReceiptAmountDraft{
 if(!validAmount(raw))return draft;
 if(raw==="")return emptyReceiptAmountDraft;
 if(!isInvoice)return {...draft,net:raw};
 const vat=Math.round(Number(raw)*.19);
 return {net:raw,vat:String(vat),total:String(Number(raw)+vat)};
}
export function editReceiptVat(draft:ReceiptAmountDraft, raw:string):ReceiptAmountDraft{
 if(!validAmount(raw))return draft;
 return {...draft,vat:raw,total:draft.net===""?"":String(Number(draft.net)+Number(raw))};
}
