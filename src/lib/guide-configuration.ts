export const GUIDE_OCR_ENABLED=false;
const months=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const fold=(v:unknown)=>String(v??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ");
export type GuideLine={codigo?:string;producto?:string;presentacion?:string;cantidad:number};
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
 for(const l of d.lineas){if(!l||typeof l!=="object"||!(typeof l.codigo==="string"&&l.codigo.trim()||typeof l.producto==="string"&&l.producto.trim())||typeof l.cantidad!=="number"||!Number.isSafeInteger(l.cantidad)||l.cantidad<=0)throw Error("Cada línea requiere código o producto y una cantidad entera positiva de unidades comerciales.");if(l.presentacion!=null&&typeof l.presentacion!=="string"||l.codigo!=null&&typeof l.codigo!=="string"||l.producto!=null&&typeof l.producto!=="string")throw Error("Código, producto y presentación deben ser texto.");}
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
