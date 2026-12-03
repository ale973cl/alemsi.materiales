import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {checkPeriodDelivery,type DeliveryRequest,type PeriodBalance} from "@/lib/period-delivery-policy";

export const dynamic = "force-dynamic";
export const metadata = { title: "Control de entregas | ALEMSI" };
type Params = { vista?: string; q?: string; sede?: string; compra?: string; [key: string]: string | string[] | undefined };
const guides: [string,string][] = [["383","CAPITAN PASTENE"],["384","CARAHUE"],["385","CHERQUENCO"],["386","CHOLCHOL"],["387","CUNCO"],["388","CURACAUTIN"],["389","CURARREHUE"],["390","ERCILLA"],["391","FREIRE"],["392","GALVARINO"],["393","GORBEA"],["394","LAUTARO"],["395","LLAIMA"],["396","LONCOCHE"],["397","LONQUIMAY"],["398","LOS LAURELES"],["399","LOS SAUCES"],["400","IMPERIAL"],["401","PADRE LAS CASAS"],["402","PERQUENCO"],["403","PITRUFQUÉN"],["404","PUCÓN"],["405","PUERTO DOMINGUEZ"],["406","PUERTO SAAVEDRA"],["407","TEMUCO PISO 1"],["408","TEMUCO SO C.E.I."],["409","LABRANZA"],["410","PUEBLO NUEVO"],["411","TEODORO SCHMIDT"],["412","TOLTEN"],["413","TROVOLHUE"],["414","VICTORIA"],["415","VILCUN"],["416","VILLARRICA"],["417","DIRECCIÓN REGIONAL"],["418","TEMUCO SUBOFICINA HOSPITAL"]];
const monthlyNet = 278344;
const unitValue = 47210;
const sample = [
 ["Trapero microfibra rojo 50×70 cm","1 unidad"],["Trapero microfibra verde 50×70 cm","1 unidad"],
 ["Paño microfibra rojo 38×38 cm","1 unidad"],["Paño microfibra verde 38×38 cm","1 unidad"],
 ["Paño Spongi · pack de 3","2 packs"],["Lija de agua para WC","2 unidades"],
 ["Multiuso WK-550 · envase 1 L","1 envase"],["Mantenedor Viva LPU WK-635 · envase 1 L","4 envases"],
 ["Limpiador crema Citrus WK-540 · envase 1 L","1 envase"],["Cloro WK-CL3 · envase 5 L","1 LT en la guía · revisar unidad"],
 ["Lustramuebles WK-580 · envase 1 L","1 envase"],["Guante nitrilo talla M","2 pares"],
 ["Guante látex talla L","4 pares"],["Cera en sachet","4 G en la guía · revisar unidad"],
 ["Escobillón con mango","1 unidad"]
];
const clp=(n:number)=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(n);
const fold=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-CL");
type Line={id:string;name:string;unit:string;qty:number;price:number|null};
type Row={id:string;site:string;city:string;contract:string;cid:string;client:string;campaign:string;budget:number|null;lines:Line[]};
const single=(v:any)=>Array.isArray(v)?v[0]:v;
function plan(l:string){try{return JSON.parse(l)}catch{return {name:l}}}
function rowsFrom(data:any[]):Row[]{return data.flatMap((x:any)=>{
 const c=single(x.campaigns), i=single(x.installations), k=single(i?.contracts), cl=single(k?.clients);
 if(!i||!k||c?.status!=="Abierta")return [];
 const rows:Line[]=(x.survey_lines||[]).flatMap((l:any)=>{const m=single(l.materials),q=Number(l.shortage_qty),p=Number(l.unit_net_price);
 return m&&typeof l.id==="string"&&Number.isFinite(q)&&q>0?[{id:l.id,name:String(m.name),unit:String(m.presentation||m.unit||"Unidad"),qty:q,price:l.unit_net_price!=null&&Number.isFinite(p)&&p>=0?p:null}]:[];});
 return rows.length?[{id:String(x.id),site:String(i.name),city:String(i.city||i.commune||i.region||"Sin ciudad"),contract:String(k.name),cid:String(k.id),client:String(cl?.legal_name||"Cliente sin nombre"),campaign:String(plan(c.label)?.name||"Campaña abierta"),budget:k.net_budget==null?null:Number(k.net_budget),lines:rows}]:[];
}).sort((a,b)=>a.city.localeCompare(b.city,"es")||a.site.localeCompare(b.site,"es"))}

export default async function Page({searchParams}:{searchParams:Promise<Params>}){
 const db=await createClient();
 const {data:{user}}=await db.auth.getUser();
 if(!user)redirect("/login");
 const {data:profile}=await db.from("user_profiles").select("role,active").eq("id",user.id).single();
 if(!profile?.active||!["Admin Total","Admin","Gerencia","Operaciones","Bodega"].includes(profile.role))redirect("/");
 const params=await searchParams;
 // La evidencia histórica y el presupuesto interno se limitan a roles de gestión.
 const maySeeFinance=["Admin Total","Admin","Gerencia"].includes(profile.role);
 const mode=params.vista==="preparacion"||!maySeeFinance?"preparacion":"historico";
 const q=typeof params.q==="string"?params.q.trim().slice(0,80):"";
 const selected=typeof params.sede==="string"?params.sede:"";
 const filtered=guides.filter(([folio,site])=>fold(folio+" "+site).includes(fold(q)));
 const selectedDoc=filtered.find(([folio])=>folio===(selected||"392"))??filtered[0];
 const budget=monthlyNet*4;const documented=guides.length*unitValue;
 let rows:Row[]=[];let warning="";let truncated=false;
 if(mode==="preparacion"){
  const {data,error,count}=await db.from("surveys")
    .select("id,campaigns!inner(label,status),installations!inner(name,city,commune,region,contracts!inner(id,name,net_budget,clients(legal_name))),survey_lines(id,shortage_qty,unit_net_price,materials(name,presentation,unit))",{count:"exact"})
    .eq("status","Confirmada").eq("campaigns.status","Abierta").order("confirmed_at",{ascending:false}).limit(150);
  if(error)warning="No se pudo leer el consolidado actual.";
  else{rows=rowsFrom(data??[]);truncated=(count??0)>150;}
 }
 const shown=rows.filter(x=>fold(x.site+" "+x.city+" "+x.client+" "+x.contract+" "+x.campaign).includes(fold(q)));
 const active=shown.find(x=>x.id===selected);
 const drafts=active?.lines.map(l=>{const raw=params["l_"+l.id];const n=typeof raw==="string"&&/^\d{1,7}$/.test(raw)?Number(raw):null;return {...l,draft:n??l.qty,entered:raw!==undefined,valid:raw===undefined||n!==null};})??[];
 const adjusted=drafts.some(l=>l.entered),invalid=drafts.some(l=>!l.valid);
 const anyPrice=drafts.some(l=>l.price===null),net=drafts.reduce((total,l)=>total+l.draft*(l.price??0),0);
 return <main className="deliveryPilot">
  <style>{css}</style>
  <header className="top"><Link href="/">← ALEMSI / Materiales</Link><span>Preview de validación</span></header>
  <div className="wrap">
   <p className="eyebrow">DESPACHO Y CONTROL</p><h1>Control de entregas</h1>
   <nav aria-label="Vista"><Link aria-current={mode==="preparacion"?"page":undefined} href="?vista=preparacion">Consolidado de preparación</Link>
   {maySeeFinance&&<Link aria-current={mode==="historico"?"page":undefined} href="?vista=historico">Resumen de Gerencia</Link>}</nav>
   {mode==="historico"?<>
    <p className="subtitle">Registro Civil Araucanía · 1906-1-LP26 · Abril a julio de 2026</p>
    <div className="cards"><Card label="Presupuesto neto" value={clp(budget)} note="Flujo archivado · 4 meses"/>
     <Card label="Entregado según guías" value={clp(documented)} note="36 folios únicos · respaldo histórico"/>
     <Card label="Sobre el flujo" value={clp(documented-budget)} note="Valorización de las guías" warning/>
     <Card label="Costo real de compra" value="Sin conciliar" note="No se deduce de las guías"/></div>
    <div className="grid"><section className="surface"><h2>Guías del período</h2>
     <form className="search" method="get"><input type="hidden" name="vista" value="historico"/><label>Buscar sede o folio<input type="search" name="q" defaultValue={q}/></label><button>Buscar</button></form>
     {!filtered.length?<p>No se encontraron guías.</p>:<div className="list" aria-label="Guías por sede">{filtered.map(([f,site])=><Link className={"row"+(selectedDoc?.[0]===f?" selected":"")} key={f} href={"?"+new URLSearchParams({vista:"historico",q,sede:f}).toString()}><b>{f}</b><span>{site}</span><strong>{clp(unitValue)}</strong></Link>)}</div>}
    </section><section className="surface">
      {selectedDoc?<><span className="tag">Entregado · respaldo histórico</span><h2>Folio {selectedDoc[0]} · {selectedDoc[1]}</h2>
      <p className="subtitle">15 líneas · {clp(unitValue)} netos · período de 4 meses</p>
      <p>La guía archivada cuenta como entrega histórica. No se inventan firma ni fecha de recepción.</p>
      {selectedDoc[0]==="392"?<ul className="details">{sample.map(([n,v])=><li key={n}><span>{n}</span><b>{v}</b></li>)}</ul>:<p>El detalle por material de este folio no está incorporado en el piloto. Selecciona Galvarino para ver el ejemplo completo.</p>}</>:<p>Selecciona un folio para revisar el detalle.</p>}
    </section></div>
   </>:<>
    <p className="subtitle">Requerimientos confirmados de campañas abiertas · agrupados por ciudad</p>
    <p className="notice">Modo de prueba: muestra cantidades de la versión actual. Los ajustes son una simulación y no reservan stock ni emiten guías.</p>
    <PeriodPolicyPanel params={params}/>
    <form className="search" method="get"><input type="hidden" name="vista" value="preparacion"/><label>Buscar ciudad, cliente o sede<input type="search" name="q" defaultValue={q}/></label><button>Buscar</button></form>
    {warning?<p role="alert">{warning}</p>:truncated?<p role="status">Se muestran hasta 150 requerimientos. Esta vista no sirve para cerrar una carga.</p>:null}
    {!shown.length&&!warning?<p>No hay requerimientos confirmados que coincidan.</p>:null}
    <div className="grid"><section className="surface"><h2>Instalaciones</h2>
     {shown.map((x,i)=><div key={x.id}>{i===0||shown[i-1].city!==x.city?<h3 className="city">{x.city}</h3>:null}
      <Link className={"row place"+(selected===x.id?" selected":"")} href={"?"+new URLSearchParams({vista:"preparacion",q,sede:x.id}).toString()}><span><b>{x.site}</b><small>{x.client} · {x.contract}</small><small>{x.campaign}</small></span><strong>{x.lines.length} línea(s) →</strong></Link>
     </div>)}
    </section><section className="surface"><h2>{active?.site||"Ajustar una instalación"}</h2>
     {active?<><p className="subtitle">{active.client} · {active.contract}</p>
     {maySeeFinance&&active.budget!==null?<p>Presupuesto mensual configurado de este contrato: <b>{clp(active.budget)}</b>. No se comparte con otros contratos.</p>:null}
     <form method="get"><input type="hidden" name="vista" value="preparacion"/><input type="hidden" name="sede" value={active.id}/><input type="hidden" name="q" value={q}/>
     <div className="details">{drafts.map(l=><label className="edit" key={l.id}><span><b>{l.name}</b><small>{l.unit} · propuesta: {l.qty}{l.price===null?" · sin precio":""}</small></span>
       <input aria-label={"Cantidad de "+l.name} name={"l_"+l.id} type="number" min="0" max="9999999" step="1" defaultValue={l.draft} required/>
     </label>)}</div>
     <button>Recalcular prueba</button>
     {invalid?<p role="alert">Usa cantidades enteras válidas.</p>:adjusted?<p className="notice" role="status">{anyPrice?"Subtotal sin líneas que no tienen precio":"Valor neto de la sede en esta prueba"}: <b>{clp(net)}</b>. No se guardó ningún cambio.</p>:null}
     </form></>:<p>Selecciona una sede en la lista para probar un ajuste sin cambiar su matriz.</p>}
    </section></div>
   </>}
  </div>
 </main>;
}
function PeriodPolicyPanel({params}:{params:Params}){
 const scenario=typeof params.caso==="string"?params.caso:"";
 const input=params.cantidad;
 const amount=typeof input==="string"&&/^\d{1,4}$/.test(input)?Number(input):1;
 const chosenMonths=(params.meses==="2"?2:4);
 const selectedSite=params.destino==="sin-autorizacion"?"No autorizada":"Vilcún";
 const base:PeriodBalance={contract:"Registro Civil · ensayo",period:"2026-04/2026-07",startMonth:"2026-04",endMonth:"2026-07",coverageMonths:4,budgetNetCents:(scenario==="presupuesto"?6500:10000)*100,usedNetCents:5400*100,catalogBySite:{"Galvarino":["viva"],"Vilcún":["viva"],"No autorizada":[]},maxByMaterial:{viva:4},usedByMaterial:{viva:3}};
 const draft:DeliveryRequest={id:"ensayo-2",contract:base.contract,period:base.period,startMonth:"2026-04",endMonth:chosenMonths===2?"2026-05":"2026-07",lines:[{site:selectedSite,material:"viva",units:amount,unitNetCents:1800*100}]};
 let result:ReturnType<typeof checkPeriodDelivery>|null=null,error="";
 if(scenario==="normal"||scenario==="presupuesto"){
  try{if(typeof input!=="string"||!/^\d{1,4}$/.test(input))throw Error("Ingresa una cantidad entera válida.");result=checkPeriodDelivery(base,draft)}catch(e){error=e instanceof Error?e.message:"No se pudo validar";}
 }
 const explanations:Record<string,string>={coverage:"Una cobertura excepcional de dos meses requiere aprobación de Gerencia.",budget:"El valor supera el saldo del presupuesto de este contrato.",material_limit:"La cantidad supera el saldo autorizado en el período."};
 return <details className="surface" open={Boolean(scenario)}><summary>Probar tope por período</summary>
  <p><strong>Ejemplo aislado, no modifica ALEMSI.</strong> Máximo: 4 envases para abril–julio. Ya se entregaron 3 en otra campaña; queda 1 para una sede autorizada.</p>
  <form className="search" method="get"><input type="hidden" name="vista" value="preparacion"/>
   <label>Sede<select name="destino" defaultValue={params.destino==="sin-autorizacion"?"sin-autorizacion":"autorizada"}><option value="autorizada">Vilcún</option><option value="sin-autorizacion">Sede sin autorización</option></select></label>
   <label>Envases<input name="cantidad" type="number" min="1" max="9999" step="1" required defaultValue={amount}/></label>
   <label>Cobertura<select name="meses" defaultValue={String(chosenMonths)}><option value="4">4 meses</option><option value="2">2 meses</option></select></label>
   <button name="caso" value="normal">Validar cantidad</button><button name="caso" value="presupuesto">Probar con saldo insuficiente</button>
  </form>
  {result?<p role="status" className={result.allowed?"notice approved":"notice"}><strong>{result.allowed?"Permitido en la prueba":"Bloqueado en la prueba"}</strong>{result.allowed?": cumple los topes de cantidad y presupuesto.":" · "+result.violations.map(v=>explanations[v]).join(" ")} Valor neto: {clp(result.netCents/100)}.{result.overNetCents>0?" Exceso: "+clp(result.overNetCents/100)+".":""}</p>:null}
  {error?<p role="alert" className="notice"><strong>Bloqueado en la prueba.</strong> {error}</p>:null}
 </details>;
}
function Card({label,value,note,warning=false}:{label:string;value:string;note:string;warning?:boolean}){return <section className={"metric"+(warning?" amber":"")}><span>{label}</span><strong>{value}</strong><small>{note}</small></section>}
const css=`
.deliveryPilot{min-height:100vh;background:#f3f6f7;color:#102b37;font:16px system-ui,sans-serif}
.deliveryPilot *{box-sizing:border-box}.deliveryPilot .top{padding:16px clamp(16px,4vw,48px);background:#102b37;color:#fff;display:flex;justify-content:space-between;gap:8px;align-items:center}.deliveryPilot .top a{color:white;font-weight:700}.deliveryPilot .top span{font-size:13px}.deliveryPilot .approved{background:#e4f4f0;color:#00594f}.deliveryPilot details>summary{cursor:pointer;font-weight:700}.deliveryPilot select{padding:7px;border:1px solid #becfd2;border-radius:7px}.deliveryPilot a{text-decoration:none;color:inherit}
.deliveryPilot .wrap{max-width:1410px;margin:auto;padding:24px clamp(14px,3vw,40px) 50px}.deliveryPilot .eyebrow{letter-spacing:.08em;font-weight:750;color:#006b61;font-size:12px;margin:0 0 5px}.deliveryPilot h1{font-size:clamp(27px,4vw,44px);margin:0 0 13px}.deliveryPilot h2{font-size:23px;margin:5px 0 10px}.deliveryPilot .subtitle{color:#48616d}.deliveryPilot nav{display:flex;gap:7px;flex-wrap:wrap}.deliveryPilot nav a,.deliveryPilot button{padding:8px 11px;border-radius:8px;background:white;border:1px solid #c9d7da;font-weight:650}.deliveryPilot nav a[aria-current],.deliveryPilot button{background:#006b61;color:#fff;border-color:#006b61;cursor:pointer}
.deliveryPilot .cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:14px 0}.deliveryPilot .metric,.deliveryPilot .surface{min-width:0;background:white;border:1px solid #d9e4e6;border-radius:12px;padding:16px}.deliveryPilot .metric span,.deliveryPilot .metric small{color:#48616d;display:block}.deliveryPilot .metric strong{display:block;font-size:clamp(21px,2.2vw,30px);margin:5px 0}.deliveryPilot .metric.amber,.deliveryPilot .notice{background:#fff5e2;color:#774712}.deliveryPilot .notice{padding:9px 12px;border-radius:8px}.deliveryPilot .grid{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:14px;margin-top:14px;align-items:start}
.deliveryPilot .search{display:flex;align-items:end;gap:8px;flex-wrap:wrap;margin:10px 0}.deliveryPilot .search label{min-width:0;flex:1;max-width:430px;display:grid;gap:5px;font-weight:650}.deliveryPilot input{border:1px solid #becfd2;border-radius:7px;background:white;color:#102b37;padding:7px;font:inherit;max-width:100%}.deliveryPilot .row{display:grid;grid-template-columns:max-content minmax(0,1fr) max-content;gap:12px;align-items:center;padding:9px 7px;border-bottom:1px solid #dde6e8;font-size:14px}.deliveryPilot .row.selected{background:#e4f4f0;box-shadow:inset 3px 0 #006b61}.deliveryPilot .row.place{grid-template-columns:minmax(0,1fr) max-content}.deliveryPilot small{display:block;color:#48616d}.deliveryPilot .city{margin:12px 0 4px;font-size:15px;color:#006b61}.deliveryPilot .tag{display:inline-block;padding:4px 7px;border-radius:5px;background:#e4f4f0;color:#00594f;font-size:12px;font-weight:700}.deliveryPilot .details{list-style:none;padding:0;margin:8px 0 13px}.deliveryPilot .details li,.deliveryPilot .edit{display:grid;grid-template-columns:minmax(0,1fr) max-content;gap:12px;padding:7px 0;border-top:1px solid #dde6e8;align-items:center;font-size:14px}.deliveryPilot .edit input{width:74px}.deliveryPilot .details li b{font-size:12px;max-width:135px;text-align:right}.deliveryPilot a:focus-visible,.deliveryPilot button:focus-visible,.deliveryPilot input:focus-visible{outline:3px solid #df9b3e;outline-offset:2px}
@media(max-width:760px){.deliveryPilot .cards{grid-template-columns:repeat(2,minmax(0,1fr))}.deliveryPilot .grid{grid-template-columns:1fr}.deliveryPilot .top span{max-width:44%;text-align:right}.deliveryPilot .metric,.deliveryPilot .surface{padding:12px}}
`;
