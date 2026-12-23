import {normalizeBusinessCenterRut} from "./business-centers.ts";
export type ReceiptOrderBuyerContext=
 {status:"expected";expected_rut:string;center_name:string}|
 {status:"free"}|{status:"missing"|"ambiguous";message:string};
export function checkReceiptOrderBuyer(ctx:ReceiptOrderBuyerContext|null,raw:unknown):string|null{
 if(!ctx)return "No se pudo verificar la empresa receptora de esta OC. No se ingresó stock.";
 if(ctx.status==="missing"||ctx.status==="ambiguous")return ctx.message;
 if(ctx.status==="expected"&&normalizeBusinessCenterRut(raw)!==ctx.expected_rut)
  return "El RUT receptor de la factura no corresponde a la empresa adjudicada de esta OC ("+ctx.expected_rut+").";
 return null;
}
