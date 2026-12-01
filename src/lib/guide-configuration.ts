export const GUIDE_OCR_ENABLED=false;
const months=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const fold=(v:unknown)=>String(v??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ");
import {toStockUnits,stockPrice,distributeWholeUnits,compareInstallationBudget,type PaperProfile,type DocumentUnit} from "./paper-unit-circuit.ts";
export type GuideLine={codigo?:string;producto?:string;presentacion?:string;cantidad:number;unidad?:DocumentUnit};
export type GuideFixture={folio:string;instalacion:string;observacion:string;lineas:GuideLine[]};
export type GuideMaterial={id:string;name:string;presentation?:string|null;unit?:string|null;supplier_code?:string|null;current_net_price?:number|null};
export function guidePeriod(comment:string):{months:number|null;label:string;error:string|null}{
 const s=fold(comment).replace(/\bsetiembre\b/g,"septiembre");
 const m=months.join("|");
 const re=new RegExp("\\b("+m+")(?:\\s+(?:de\\s+)?(20\\d{2}))?\\s*(?:[-–—/]|hasta|a|al)\\s*("+m+")(?:\\s+(?:de\\s+)?(20\\d{2}))?\\b","g");
 const ranges=[...s.matchAll(re)];
 const stated=[...s.matchAll(/\b(\d{1,2})\s+mes(?:es)?\b/g)].map(x=>Number(x[1]));
 const fail=(error:string)=>({months:null,label:"",error});
 if(ranges.length>1)return fail("Hay más de un período en la observación. Confirma uno.");
 if(!ranges.length)return fail("No se reconoció un rango de meses. Indica, por ejemplo, enero–abril.");
 const [,a,ay,b,by]=ranges[0];const start=months.indexOf(a),end=months.indexOf(b);
 if(Boolean(ay)!==Boolean(by)&&end<start)return fail("Indica ambos años para un período que cruza diciembre.");
 if(!ay&&!by&&end<start)return fail("El período cruza diciembre. Indica ambos años.");
 const n=(Number(by||ay||2000)-Number(ay||by||2000))*12+end-start+1;
 if(n<1||n>24||stated.some(x=>x!==n))return fail("El rango y la duración indicada no coinciden o están fuera de alcance.");
 return{months:n,label:a+(ay?" "+ay:"")+" – "+b+(by?" "+by:""),error:null};
}
export function parseGuideFixture(raw:unknown):GuideFixture{
 if(!raw||typeof raw!=="object")throw Error("Formato de simulación inválido.");
 const d=raw as GuideFixture;
 if(typeof d.folio!=="string"||!d.folio.trim()||typeof d.instalacion!=="string"||!d.instalacion.trim()||typeof d.observacion!=="string"||!Array.isArray(d.lineas)||!d.lineas.length||d.lineas.length>500)throw Error("Se requieren folio, instalación, observación y de 1 a 500 líneas.");
 for(const l of d.lineas){if(l?.unidad!==undefined&&!["pack","rollo","unidad"].includes(l.unidad))throw Error("Unidad de guía inválida.");if(!l||typeof l!=="object"||!(typeof l.codigo==="string"&&l.codigo.trim()||typeof l.producto==="string"&&l.producto.trim())||typeof l.cantidad!=="number"||!Number.isSafeInteger(l.cantidad)||l.cantidad<=0)throw Error("Cada línea requiere código o producto y una cantidad entera positiva de unidades comerciales.");if(l.presentacion!=null&&typeof l.presentacion!=="string"||l.codigo!=null&&typeof l.codigo!=="string"||l.producto!=null&&typeof l.producto!=="string")throw Error("Código, producto y presentación deben ser texto.");}
 return d;
}
export function reconcileGuide(d:GuideFixture,site:string,catalog:GuideMaterial[]){
 const period=guidePeriod(d.observacion);
 const errors:string[]=[];if(period.error)errors.push(period.error);
 if(fold(d.instalacion)!==fold(site))errors.push("La instalación de la guía no coincide con la seleccionada.");
 const grouped=new Map<string,{material:GuideMaterial;quantity:number}>();
 d.lineas.forEach((l,i)=>{
  const candidates=catalog.filter(m=>(!l.codigo||fold(m.supplier_code)===fold(l.codigo))&&(!l.producto||fold(m.name)===fold(l.producto))&&(!l.presentacion||fold(m.presentation)===fold(l.presentacion)));
  if(candidates.length!==1){errors.push("Línea "+(i+1)+": "+(l.producto||l.codigo)+" — "+(candidates.length?"coincidencia ambigua":"sin coincidencia exacta"));return;}
  const m=candidates[0],q=(grouped.get(m.id)?.quantity||0)+l.cantidad;if(!Number.isFinite(q)){errors.push("Cantidad acumulada inválida.");return;}grouped.set(m.id,{material:m,quantity:q});
 });
 const rows=[...grouped.values()].map(({material,quantity})=>{
  const price=material.current_net_price!=null&&Number.isFinite(Number(material.current_net_price))&&Number(material.current_net_price)>=0?Number(material.current_net_price):null;
  const monthly=period.months?quantity/period.months:null;
  return{material,quantity,monthly,price,periodNet:price===null?null:quantity*price,monthlyNet:price===null||monthly===null?null:monthly*price};
 });
 const missingPrices=rows.filter(r=>r.price===null).length;
 const complete=errors.length===0&&rows.length>0;
 const periodNet=complete&&!missingPrices?rows.reduce((s,r)=>s+(r.periodNet??0),0):null;
 return{period,rows,errors,missingPrices,complete,periodNet,monthlyNet:periodNet!==null&&period.months?periodNet/period.months:null};
}

export type GuideBatchSite={id:string;name:string};
export type SitePaperProfile=PaperProfile&{siteId:string};
export function reconcileGuideBatch(raw:unknown,sites:GuideBatchSite[],catalog:GuideMaterial[],profiles:SitePaperProfile[],budgets:Record<string,number|null>={}){
 if(!Array.isArray(raw)||!raw.length||raw.length>100)throw Error("Selecciona entre 1 y 100 guías");
 const factors=new Map<string,number>();for(const p of profiles){if(factors.has(p.materialId)&&factors.get(p.materialId)!==p.rollsPerPack)throw Error("Un material no puede tener diferentes cantidades de rollos por pack según instalación");factors.set(p.materialId,p.rollsPerPack);}
 const errors:string[]=[],seen=new Set<string>(),groups=new Map<string,{siteId:string;siteName:string;material:GuideMaterial;quantity:number;months:number;period:string;folios:string[];profile?:PaperProfile;price:number|null}>();
 for(const item of raw){
  const d=parseGuideFixture(item),siteMatches=sites.filter(s=>fold(s.name)===fold(d.instalacion));
  if(siteMatches.length!==1){errors.push(d.folio+": instalación desconocida o ambigua");continue;}
  const site=siteMatches[0],key=site.id+"|"+fold(d.folio);
  if(seen.has(key)){errors.push(d.folio+": folio duplicado para la instalación");continue;}seen.add(key);
  const period=guidePeriod(d.observacion);if(!period.months){errors.push(d.folio+": "+period.error);continue;}
  for(const l of d.lineas){
   const matches=catalog.filter(m=>(!l.codigo||fold(m.supplier_code)===fold(l.codigo))&&(!l.producto||fold(m.name)===fold(l.producto))&&(!l.presentacion||fold(m.presentation)===fold(l.presentacion)));
   if(matches.length!==1){errors.push(d.folio+": material no conciliado: "+(l.producto||l.codigo));continue;}
   const m=matches[0],ps=profiles.filter(p=>p.siteId===site.id&&p.materialId===m.id);
   if(ps.length>1){errors.push(d.folio+": configuración duplicada");continue;}
   const p=ps[0];
   try{
    if(p&&!/papel higienico|toalla(?:s)? (?:de )?papel|papel toalla/.test(fold(m.name)))throw Error("Separación exclusiva de papel higiénico o toalla de papel");
    const unit=l.unidad||(p?undefined:"unidad");if(!unit)throw Error("La guía debe indicar pack o rollo");
    const q=toStockUnits(l.cantidad,unit,p),id=site.id+"|"+m.id,prev=groups.get(id);
    if(prev&&prev.period!==period.label)throw Error("Períodos diferentes para el mismo material; selecciona un único período");
    const price=stockPrice(m.current_net_price==null?null:Number(m.current_net_price),p);
    const quantity=(prev?.quantity||0)+q;if(!Number.isSafeInteger(quantity))throw Error("Cantidad acumulada inválida");
    groups.set(id,{siteId:site.id,siteName:site.name,material:m,quantity,months:period.months,period:period.label,folios:[...new Set([...(prev?.folios||[]),d.folio])],profile:p,price});
   }catch(e){errors.push(d.folio+": "+m.name+" · "+(e instanceof Error?e.message:"Error"));}
  }
 }
 const rows=[...groups.values()].map(g=>{
  const step=g.profile?.deliveryUnit==="pack"?g.profile.rollsPerPack:1;
  let schedule:number[]|null=null;
  try{schedule=distributeWholeUnits(g.quantity,g.months,step);}catch(e){errors.push(g.siteName+": "+g.material.name+" · "+(e instanceof Error?e.message:"Distribución inválida"));}
  return{...g,schedule,deliveryUnit:g.profile?.deliveryUnit||"unidad",monthlyDelivery:g.quantity/g.months/step,periodNet:g.price===null?null:g.quantity*g.price,monthlyNet:g.price===null?null:g.quantity*g.price/g.months};
 });
 const reports=sites.filter(s=>rows.some(r=>r.siteId===s.id)).map(s=>{
  const r=rows.filter(x=>x.siteId===s.id),periods=new Set(r.map(x=>x.period));
  if(periods.size!==1)errors.push(s.name+": los materiales no tienen un período común; no se puede conciliar presupuesto");
  const net=periods.size!==1||r.some(x=>x.monthlyNet===null)?null:r.reduce((a,x)=>a+x.monthlyNet!,0);
  return{siteId:s.id,siteName:s.name,...compareInstallationBudget(budgets[s.id]??null,net,null)};
 });
 return{rows,reports,errors,complete:errors.length===0&&rows.length>0,documents:seen.size};
}
