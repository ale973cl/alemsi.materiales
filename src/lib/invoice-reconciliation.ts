export type InvoiceLineLike={
  description?:string|null;
  supplier_code?:string|null;
  quantity?:number|null;
  unit_net?:number|null;
  line_net?:number|null;
};

export const normalizeInvoiceText=(value:unknown)=>String(value??"")
  .trim()
  .toLocaleLowerCase("es-CL")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g,"")
  .replace(/[^a-z0-9]+/g," ")
  .replace(/\s+/g," ")
  .trim();

export function invoiceUnitNet(line:InvoiceLineLike){
  const quantity=Number(line.quantity||0);
  const lineNet=line.line_net==null?NaN:Number(line.line_net);
  const unitNet=line.unit_net==null?NaN:Number(line.unit_net);
  if(quantity>0&&Number.isFinite(lineNet)&&lineNet>=0)return Number((lineNet/quantity).toFixed(6));
  if(Number.isFinite(unitNet)&&unitNet>=0)return unitNet;
  return 0;
}

export function invoiceLineNet(line:InvoiceLineLike){
  const lineNet=line.line_net==null?NaN:Number(line.line_net);
  if(Number.isFinite(lineNet)&&lineNet>=0)return lineNet;
  const quantity=Number(line.quantity||0),unit=invoiceUnitNet(line);
  return Number((quantity*unit).toFixed(6));
}

// Ignore harmless ordering, spelling punctuation, and terminal billing units only.
// Measurements, colors, pack counts, numeric codes and all meaningful words stay exact.
export const canonicalInvoiceDescription=(value:unknown)=>{
  const dimensions=String(value??"").replace(/\s*\((?:un|und|uds|unidad|unidades|paquete|paquetes)\)\s*$/i,"").replace(/(\d+)\s*[x×]\s*(\d+)\s*(cm|mm|m)?\b/gi,(_m,a,b,u)=>a+"x"+b+(u||""));
  const tokens=normalizeInvoiceText(dimensions).split(" ").filter(Boolean);
  if(tokens.length>1&&/^(un|und|uds|unidad|unidades|paquete|paquetes)$/.test(tokens[tokens.length-1])&&!/^\d+$/.test(tokens[tokens.length-2]))tokens.pop();
  return tokens.filter(token=>token!=="de"&&token!=="del").sort().join(" ");
};
const colorTokens=new Set(["amarillo","amarilla","azul","rojo","roja","verde","blanco","blanca","negro","negra","gris","naranja","rosado","rosada","morado","morada","celeste","transparente"]);
const explicitVariants=(value:unknown)=>{
  const tokens=canonicalInvoiceDescription(value).split(" ");
  const normalized=normalizeInvoiceText(value);
  const packCounts=Array.from(normalized.matchAll(/\b(\d+)\s*(?:unidades|uds|unid|un)\b|\b(?:pack|paquete|caja)\s*(?:de\s*)?(\d+)\b/g),m=>m[1]||m[2]).sort();
  return {
    colors:tokens.filter(t=>colorTokens.has(t)).sort(),
    sizes:tokens.filter(t=>/^\d+x\d+(?:cm|mm|m)?$/.test(t)).sort(),packCounts
  };
};
const conflictingVariants=(a:unknown,b:unknown)=>{
  const x=explicitVariants(a),y=explicitVariants(b);
  return (x.colors.length>0&&y.colors.length>0&&x.colors.join("|")!==y.colors.join("|"))
      ||(x.sizes.length>0&&y.sizes.length>0&&x.sizes.join("|")!==y.sizes.join("|"))
      ||(x.packCounts.length>0&&y.packCounts.length>0&&x.packCounts.join("|")!==y.packCounts.join("|"));
};
export function matchInvoiceLine<T extends {supplier_code?:string|null;name?:string|null;description?:string|null}>(line:InvoiceLineLike,candidates:T[]){
  const name=(item:T)=>item.name||item.description||"";
  const code=normalizeInvoiceText(line.supplier_code);
  if(code){
    const byCode=candidates.filter(item=>normalizeInvoiceText(item.supplier_code)===code);
    if(byCode.length===1){
      if(conflictingVariants(line.description,name(byCode[0])))return{item:null,confidence:"none" as const};
      const canonical=canonicalInvoiceDescription(line.description);
      if(canonical&&candidates.some(other=>other!==byCode[0]&&canonicalInvoiceDescription(name(other))===canonical)&&canonicalInvoiceDescription(name(byCode[0]))!==canonical)
        return{item:null,confidence:"none" as const};
      return{item:byCode[0],confidence:"code" as const};
    }
    // If the catalog contains a different explicit code, do not silently match by name.
  }
  const description=normalizeInvoiceText(line.description);
  const canonical=canonicalInvoiceDescription(line.description);
  if(canonical){
    const same=candidates.filter(item=>canonicalInvoiceDescription(name(item))===canonical);
    // A duplicate product identity is ambiguous even if one literal word order matches.
    if(same.length===1&&(!code||!normalizeInvoiceText(same[0].supplier_code)||normalizeInvoiceText(same[0].supplier_code)===code))
      return{item:same[0],confidence:normalizeInvoiceText(name(same[0]))===description?"name" as const:"description" as const};
  }
  return{item:null,confidence:"none" as const};
}

export const knownInvoiceMoney=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value)&&value>=0;
export const invoiceReadUnitNet=(line:InvoiceLineLike):number=>{
  if((knownInvoiceMoney(line.quantity)&&line.quantity>0&&knownInvoiceMoney(line.line_net))||knownInvoiceMoney(line.unit_net))return invoiceUnitNet(line);
  return NaN;
};
export const invoiceMoneyInput=(value:number|undefined)=>typeof value==="number"&&Number.isFinite(value)?value:"";
export const parseInvoiceMoneyInput=(value:string)=>value.trim()===""?NaN:Number(value);
export function resolveInvoiceHeaderAmounts(header:{net?:number|null;vat?:number|null;total?:number|null;lines?:InvoiceLineLike[]|null}){
  const rawNet=knownInvoiceMoney(header.net)?header.net:NaN,rawVat=knownInvoiceMoney(header.vat)?header.vat:NaN,rawTotal=knownInvoiceMoney(header.total)?header.total:NaN;
  const lines=header.lines||[];
  const complete=lines.length>0&&lines.every(line=>knownInvoiceMoney(line.quantity)&&line.quantity>0&&Number.isFinite(invoiceReadUnitNet(line)));
  const sum=complete?Math.round(lines.reduce((n,line)=>n+Number(line.quantity)*invoiceReadUnitNet(line),0)):NaN;
  const falseZero=Number.isFinite(sum)&&sum>0&&rawNet===0;
  const net=(!Number.isFinite(rawNet)||falseZero)&&Number.isFinite(sum)?sum:rawNet;
  // A header full of zeros conflicts with positive lines; leave unknown IVA/total
  // editable rather than imposing a tax rate or silently accepting a zero receipt.
  const zeroHeader=Number.isFinite(sum)&&sum>0&&(falseZero||!Number.isFinite(rawNet))&&rawVat===0&&rawTotal===0;
  let vat=zeroHeader?NaN:rawVat;
  let total=zeroHeader?NaN:rawTotal;
  if(!Number.isFinite(vat)&&Number.isFinite(total)&&Number.isFinite(net)&&total>=net)vat=total-net;
  if((!Number.isFinite(total)||(total===0&&net>0))&&Number.isFinite(net)&&Number.isFinite(vat))total=net+vat;
  const needsReview=zeroHeader||falseZero||!Number.isFinite(rawNet)||!Number.isFinite(rawVat)||!Number.isFinite(rawTotal)||Math.abs(net+vat-total)>1||(complete&&Math.abs(net-sum)>1);
  return {net,vat,total,needsReview};
}
