export type DeliveryLine = {site: string; material: string; units: number; unitNetCents: number};
export type PeriodBalance = {
 contract: string; period: string; startMonth: string; endMonth: string; coverageMonths: number;
 budgetNetCents: number; usedNetCents: number; catalogBySite: Record<string, readonly string[]>;
 maxByMaterial: Record<string, number>; usedByMaterial: Record<string, number>;
};
export type DeliveryRequest={contract:string; period:string; id:string; startMonth:string; endMonth:string; lines:readonly DeliveryLine[]};
export type ExceptionGrant={contract:string;period:string;requestId:string;requestFingerprint:string;maxExtraNetCents:number;extraByMaterial:Record<string,number>;allowDifferentCoverage:boolean};
export type Violation = "coverage"|"budget"|"material_limit";
export function fingerprintDeliveryRequest(d:DeliveryRequest){
 return JSON.stringify([d.startMonth,d.endMonth,[...d.lines].sort((a,b)=>a.site.localeCompare(b.site)||a.material.localeCompare(b.material)).map(l=>[l.site,l.material,l.units,l.unitNetCents])]);
}
function monthIndex(v:string):number {
 const m=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(v);
 if(!m)throw Error("Mes inválido");
 return Number(m[1])*12+Number(m[2])-1;
}
const count=(n:number)=>Number.isSafeInteger(n)&&n>=0;
export function checkPeriodDelivery(p:PeriodBalance,d:DeliveryRequest,a?:ExceptionGrant){
 if(d.contract!==p.contract||d.period!==p.period)throw Error("La entrega pertenece a otro contrato o período");
 if(!p.contract||!p.period||!d.id||!d.lines.length||!count(p.budgetNetCents)||!count(p.usedNetCents)||!Number.isInteger(p.coverageMonths)||p.coverageMonths<1||p.coverageMonths>4)throw Error("Configuración incompleta");
 const start=monthIndex(d.startMonth),end=monthIndex(d.endMonth);
 if(start<monthIndex(p.startMonth)||end>monthIndex(p.endMonth)||end<start||end-start>=4)throw Error("Entrega fuera del período autorizado");
 const sameGrant=a?.contract===p.contract&&a.period===p.period&&a.requestId===d.id&&a.requestFingerprint===fingerprintDeliveryRequest(d);
 const seen=new Set<string>();
 const quantities=new Map<string,number>();
 let net=0;
 for(const l of d.lines){
  const key=JSON.stringify([l.site,l.material]);
  if(seen.has(key)||!l.site||!l.material||!count(l.units)||l.units<1||!count(l.unitNetCents))throw Error("Usa cantidades comerciales enteras y sin repetir líneas");
  seen.add(key);
  if(!Object.hasOwn(p.catalogBySite,l.site)||!p.catalogBySite[l.site].includes(l.material))throw Error("Material no autorizado para la sede");
  const next=(quantities.get(l.material)??0)+l.units;
  if(!count(next))throw Error("Cantidad total inválida");
  quantities.set(l.material,next);
  net+=l.units*l.unitNetCents;
  if(!count(net))throw Error("Valor de entrega inválido");
 }
 const violations:Violation[]=[];
 if(end-start+1!==p.coverageMonths&&!(sameGrant&&a?.allowDifferentCoverage))violations.push("coverage");
 const exceeded:Record<string,number>=Object.create(null);
 for(const [m,n] of quantities){
  if(!Object.hasOwn(p.maxByMaterial,m)||!count(p.maxByMaterial[m]))throw Error("Material sin tope global configurado");
  const used=Object.hasOwn(p.usedByMaterial,m)?p.usedByMaterial[m]:0;
  if(!count(used)||!count(used+n))throw Error("Saldo de material inválido");
  const extra=Math.max(0,used+n-p.maxByMaterial[m]);
  if(extra>0){
   exceeded[m]=extra;
   const cap=sameGrant&&a&&Object.hasOwn(a.extraByMaterial,m)&&count(a.extraByMaterial[m])?a.extraByMaterial[m]:0;
   if(extra>cap&&!violations.includes("material_limit"))violations.push("material_limit");
  }
 }
 if(!count(p.usedNetCents+net))throw Error("Saldo económico inválido");
 const overNet=Math.max(0,p.usedNetCents+net-p.budgetNetCents);
 const approvedCap=sameGrant&&a&&count(a.maxExtraNetCents)?a.maxExtraNetCents:0;
 if(overNet>approvedCap)violations.push("budget");
 return {allowed:violations.length===0,violations,netCents:net,overNetCents:overNet,overUnits:exceeded};
}
