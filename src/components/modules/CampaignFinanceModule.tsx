"use client";
import {OperationalBack} from "@/components/OperationalBack";
import DispatchContextSearch from "./DispatchContextSearch";
import {contextTag,matchesDispatchContext,type DispatchTag,type DispatchContextRecord} from "@/lib/dispatch-search";
import {useEffect,useId,useState} from "react";
import Link from "next/link";
import {normalizedSearch,campaignPlan,campaignCoverage} from "@/lib/campaign-plan";
import {configuredMonthlyBudget} from "@/lib/client-budget-record";
import {groupMonthlyFinanceRows,monthlyFinanceRange,campaignFinanceMonths,campaignFinanceMonthLabel,type MonthlyCreditRow} from "@/lib/finance-monthly-display";
type Client={id:string;legal_name:string;rut?:string|null;contracts?:{id:string;name:string;net_budget?:number|null;active?:boolean;rules?:unknown}[]};
type Campaign={id:string;label:string;status:string;campaign_installations?:{installation_id:string;installations?:{contracts?:{client_id:string}}}[]};
type Line={id:string;name:string;unit?:string;maximum?:number|null;remainder?:number|null;required:number|null;price:number|null;delivered?:number|null};
type Guide={id:string;number:string;status:string;date:string|null;final:boolean;net:number|null;items:Line[]};
type MonthlySummary={withoutCoverage:number;rows:MonthlyCreditRow[]};
type Site={monthlyProjected:number|null;id:string;name:string;status:string;projected:number|null;required:number|null;delivered:number|null;lines:Line[];docs:Guide[];next:string|null;days:number|null;lead:number};
type Row={coverageStartMonth?:string|null;periodicity:string;monthlyBudget:number|null;monthlyProjected:number|null;monthlyDifference:number|null;id:string;name:string;contractId:string;contract:string;status:string;createdAt:string;months:number|null;budget:number|null;projected:number|null;required:number|null;delivered:number|null;sites:Site[]};
const money=(v:number|null|undefined)=>v==null?"—":new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(v);
const diff=(a:number|null,b:number|null)=>a===null||b===null?null:a-b;
const shortDate=(value:string)=>Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat("es-CL",{dateStyle:"medium",timeZone:"America/Santiago"}).format(new Date(value)):"Sin fecha";
const coverageMonthsLabel=(months:number|null)=>months===null?"meses sin definir":months===1?"1 mes":months+" meses";
const budgetTone=(v:number|null)=>v===null?"unknown":v<0?"exceeded":"remaining";
function clientMonthlyBudget(client:Client){
 const active=(client.contracts||[]).filter(k=>k.active!==false);
 const values=active.map(k=>configuredMonthlyBudget(k));
 return {contracts:active.map((k,i)=>({id:k.id,name:k.name,amount:values[i]})),total:active.length&&values.every(v=>v!==null)?values.reduce<number>((sum,v)=>sum+(v??0),0):null};
}
function FinanceMetric({label,value,tone="neutral",detail}:{label:string;value:number|null;tone?:string;detail?:string}){
 return <span data-finance-tone={tone}><small>{label}</small><b>{money(value)}</b>{detail&&<small>{detail}</small>}</span>;
}
function CampaignValueSummary({r}:{r:Row}){
 const period=coverageMonthsLabel(r.months),balance=diff(r.budget,r.projected);
 return <div className="financeCampaignValues"><div className="financeMetrics financeGroupedMetrics">
 <FinanceMetric label={"Presupuesto para la campaña ("+period+")"} value={r.budget} tone="authorized"/>
 <FinanceMetric label={"Máximo proyectado para la campaña ("+period+")"} value={r.projected} tone="projected"/>
 <FinanceMetric label="Saldo disponible proyectado de la campaña" value={balance} tone={budgetTone(balance)}/>
 </div></div>;
}
function CampaignExecutionSummary({r}:{r:Row}){
 const [showGuides,setShowGuides]=useState(false),guidesPanelId=useId();
 const guideGroups=r.sites.map(site=>({site,docs:site.docs.filter(d=>d.final)})).filter(group=>group.docs.length>0);
 const guideCount=guideGroups.reduce((count,group)=>count+group.docs.length,0);
 const difference=diff(r.delivered,r.required),plannedBalance=diff(r.budget,r.projected),requiredBalance=diff(r.budget,r.required),deliveredBalance=diff(r.budget,r.delivered);
 const distinctRequired=requiredBalance!==null&&(plannedBalance===null||Math.round(requiredBalance)!==Math.round(plannedBalance));
 const distinctDelivered=deliveredBalance!==null&&(requiredBalance===null||Math.round(deliveredBalance)!==Math.round(requiredBalance))&&(plannedBalance===null||Math.round(deliveredBalance)!==Math.round(plannedBalance));
 return <div className="financeCampaignExecution"><h4>Ejecución de la campaña</h4><div className="financeMetrics financeGroupedMetrics">
 <FinanceMetric label="Requerido para la campaña" value={r.required} tone="saved"/>
 <span data-finance-tone="saved"><button type="button" className="financeDeliveredMetric" aria-expanded={showGuides} aria-controls={guidesPanelId} onClick={()=>setShowGuides(v=>!v)}><small>Entregado valorizado a precio vigente</small><b>{money(r.delivered)}</b><small>{showGuides?"Ocultar guías":"Ver guías entregadas"} · {guideCount}</small></button></span>
 <FinanceMetric label="Diferencia valorizada: entregado − requerido" value={difference} tone={difference===null?"unknown":difference===0?"remaining":"projected"}/>
 {distinctRequired&&<FinanceMetric label="Saldo disponible para abastecer" value={requiredBalance} tone={budgetTone(requiredBalance)} detail="Presupuesto menos requerido"/>}
 {distinctDelivered&&<FinanceMetric label="Saldo de presupuesto según entregado" value={deliveredBalance} tone={budgetTone(deliveredBalance)} detail="Referencia al precio vigente"/>}
 </div>
 <section id={guidesPanelId} className="financeDeliveredGuides" hidden={!showGuides} aria-label="Guías que respaldan el monto entregado">
 <h4>Guías que respaldan el monto entregado</h4>
 {!guideCount?<p>Esta campaña no tiene guías con recepción registrada.</p>:guideGroups.map(({site,docs})=><div className="financeDeliveredGroup" key={site.id}><h5>{site.name}</h5>{docs.map(d=><Link className="financeDeliveredGuide" key={d.id} href={"/despachos/"+encodeURIComponent(d.id)+"/guia"} target="_blank" rel="noopener noreferrer"><span><b>{d.number}</b><small>{d.status} · {d.date?shortDate(d.date):"Sin fecha"}</small></span><span><b>{money(d.net)}</b><small>Ver guía →</small></span></Link>)}</div>)}
 </section>
 </div>;
}
function CampaignInstallationFinanceMatrix({r}:{r:Row}){
 const months=campaignFinanceMonths(r.coverageStartMonth,r.months),size=6;
 const [page,setPage]=useState(0);
 if(!months.length)return <p className="note">La campaña no tiene meses de cobertura informados. No se inventan fechas para la matriz.</p>;
 const pages=Math.ceil(months.length/size),current=Math.min(page,pages-1),shown=months.slice(current*size,(current+1)*size);
 return <section className="financeInstallationMatrix" aria-label="Valorización mensual por instalación y campaña">
 <h4>Máximo proyectado mensual por instalación</h4>
 <p className="note">Equivalente mensual del máximo autorizado de la campaña, no gasto ejecutado. Cupo del contrato: {money(r.monthlyBudget)} al mes.</p>
 <table><thead><tr><th scope="col">Instalación</th>{shown.map(month=><th scope="col" key={month}>{campaignFinanceMonthLabel(month)}</th>)}<th scope="col">Máximo campaña</th></tr></thead>
 <tbody>{r.sites.map(site=><tr key={site.id}><th scope="row">{site.name}</th>{shown.map(month=><td data-month={campaignFinanceMonthLabel(month)} key={month}>{money(site.monthlyProjected)}</td>)}<td data-month="Máximo campaña">{money(site.projected)}</td></tr>)}</tbody>
 <tfoot><tr><th scope="row">Total proyectado de la campaña</th>{shown.map(month=><td data-month={campaignFinanceMonthLabel(month)} key={month}>{money(r.monthlyProjected)}</td>)}<td data-month="Máximo campaña">{money(r.projected)}</td></tr><tr><th scope="row">Saldo disponible proyectado</th>{shown.map(month=><td data-month={campaignFinanceMonthLabel(month)} key={month} data-finance-tone={budgetTone(r.monthlyDifference)}>{money(r.monthlyDifference)}</td>)}<td data-month="Saldo del período" data-finance-tone={budgetTone(diff(r.budget,r.projected))}>{money(diff(r.budget,r.projected))}</td></tr></tfoot></table>
 {pages>1&&<div className="financeMatrixPager"><button type="button" disabled={current===0} onClick={()=>setPage(current-1)}>Meses anteriores</button><span>{current+1}/{pages}</span><button type="button" disabled={current+1>=pages} onClick={()=>setPage(current+1)}>Meses siguientes</button></div>}
 </section>;
}
function deliveryPeriod(label?:string){try{const p=JSON.parse(label||"{}");return campaignCoverage(p.coverageStartMonth,p.months)?.label||(typeof p.deliveryPeriod==="string"?p.deliveryPeriod.trim():"")}catch{return ""}}
export default function CampaignFinanceModule({campaigns,clients}:{campaigns:Campaign[];clients:Client[]}){
 const [monthly,setMonthly]=useState<MonthlySummary|null>(null);
 const [id,setId]=useState(""),[query,setQuery]=useState(""),[campaignId,setCampaignId]=useState(""),[rows,setRows]=useState<Row[]>([]),[message,setMessage]=useState(""),[loading,setLoading]=useState(false),[open,setOpen]=useState(""),[siteOpen,setSiteOpen]=useState(""),[guideOpen,setGuideOpen]=useState(""),[page,setPage]=useState(0);
 useEffect(()=>{const c=new URLSearchParams(window.location.search).get("campana")||"";if(c){setCampaignId(c);const ids=new Set((campaigns.find(x=>x.id===c)?.campaign_installations||[]).map(x=>x.installations?.contracts?.client_id).filter(Boolean));if(ids.size===1)setId([...ids][0]||"")}},[campaigns]);
 useEffect(()=>{setRows([]);setMonthly(null);setMessage("");setOpen("");setSiteOpen("");setGuideOpen("");if(!id){setLoading(false);return}const ctrl=new AbortController();setLoading(true);fetch("/api/finance/client?cliente="+encodeURIComponent(id),{cache:"no-store",signal:ctrl.signal}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);setRows(d.campaigns||[]);setMonthly(d.monthlySummary??null)}).catch(e=>{if(e.name!=="AbortError")setMessage(e.message||"Error de consulta")}).finally(()=>{if(!ctrl.signal.aborted)setLoading(false)});return()=>ctrl.abort()},[id]);
 const selected=clients.find(c=>c.id===id),campaign=campaigns.find(c=>c.id===campaignId),allowed=campaignId?new Set((campaign?.campaign_installations||[]).map(x=>x.installations?.contracts?.client_id).filter(Boolean)):null;
 const clientRecords=(c:Client):DispatchContextRecord[]=>{const common=contextTag("client",c.id,c.legal_name,c.rut),associated=campaigns.filter(k=>k.campaign_installations?.some(i=>i.installations?.contracts?.client_id===c.id));return associated.length?associated.map(k=>({text:c.legal_name+" "+(c.rut||"")+" "+campaignPlan(k.label).name,tags:[...common,...contextTag("campaign",k.id,campaignPlan(k.label).name)]})):[{text:c.legal_name+" "+(c.rut||""),tags:common}]};
 const tags=[...contextTag("client",id,selected?.legal_name),...contextTag("campaign",campaignId,campaignPlan(campaign?.label||"").name||"Campaña")];
 const choices=clients.filter(c=>(!allowed||allowed.has(c.id))&&clientRecords(c).some(r=>matchesDispatchContext(r,tags.filter(t=>t.kind==="campaign"),query)));
 const visible=rows.filter(r=>(!campaignId||r.id===campaignId)&&matchesDispatchContext({text:[r.name,r.contract,...r.sites.map(s=>s.name)].join(" "),tags:[]},[],query)),pages=Math.max(1,Math.ceil(choices.length/12)),pg=Math.min(page,pages-1);
 const choose=(client:string)=>{setId(client);setQuery("");setPage(0)};
 return <section className="panel financeWorkspace">{selected&&<OperationalBack depth={2}><button type="button" onClick={()=>choose("")}>← Volver a clientes</button></OperationalBack>}<div className="financeHeading"><h2>{selected?selected.legal_name:"Expedientes financieros"}</h2></div>{selected&&<section className="financeClientBudget" aria-label="Presupuesto mensual autorizado del cliente"><div className="financeMetrics financeGroupedMetrics"><FinanceMetric label="Presupuesto mensual autorizado" value={clientMonthlyBudget(selected).total} tone="authorized" detail="Total de contratos activos"/></div>{clientMonthlyBudget(selected).contracts.length>1&&<div className="financeClientBudgetContracts">{clientMonthlyBudget(selected).contracts.map(k=><span key={k.id}>{k.name} · {money(k.amount)}</span>)}</div>}</section>}
 <DispatchContextSearch records={clients.flatMap(clientRecords)} tags={tags} query={query} onTags={v=>{const c=v.filter(t=>t.kind==="client").at(-1)?.id||"",k=v.filter(t=>t.kind==="campaign").at(-1)?.id||"";setId(c);setCampaignId(k);setPage(0)}} onQuery={v=>{setQuery(v);setPage(0)}} placeholder="Cliente, RUT o campaña"/>

 {!selected?<><div className="financeClientList">{choices.slice(pg*12,(pg+1)*12).map(c=>{const {contracts,total:budget}=clientMonthlyBudget(c);return <button type="button" className="financeClientRow" key={c.id} onClick={()=>choose(c.id)}><span><b>{c.legal_name}</b><small>{contracts.length} contratos activos</small></span><span><small>Presupuesto mensual autorizado</small><b>{money(budget)}</b></span><span>Ver →</span></button>})}{!choices.length&&<p>Sin clientes coincidentes.</p>}</div><div className="campaignPagination"><span>{choices.length} clientes · {pg+1}/{pages}</span><button type="button" disabled={pg===0} onClick={()=>setPage(pg-1)}>Anterior</button><button type="button" disabled={pg+1>=pages} onClick={()=>setPage(pg+1)}>Siguiente</button></div></>:<>

 {monthly&&(monthly.withoutCoverage>0||monthly.rows.some(m=>m.overlaps>0||(m.campaignCount??0)>1))&&<details className="financeCampaign">
 <summary>Control mensual entre campañas del mismo contrato</summary>
 {monthly.withoutCoverage>0&&<p>{monthly.withoutCoverage} campaña(s) sin cobertura informada no se incluyen. El saldo solo considera períodos registrados.</p>}
 <p className="note">Los importes de esta sección son por mes, no el total de los meses agrupados.</p>{groupMonthlyFinanceRows(monthly.rows).map(m=><div className="financeMetrics financeGroupedMetrics" key={m.contractId+":"+m.startMonth}><span><small>{monthlyFinanceRange(m)} · {m.installationCount} instalaciones</small><b>{m.contract}</b></span><span data-finance-tone="authorized"><small>Cupo mensual autorizado</small><b>{money(m.budget)}</b></span><span data-finance-tone="projected"><small>Máximo proyectado mensual · todas las campañas</small><b>{money(m.projected)}</b></span><span data-finance-tone={budgetTone(m.difference)}><small>{m.overlaps?"Hay sedes duplicadas: revisar campañas":m.difference!==null&&m.difference<0?"Exceso mensual proyectado":"Saldo mensual disponible proyectado"}</small><b>{money(m.difference===null?null:Math.abs(m.difference))}</b></span></div>)}
 </details>}
 {loading?<p role="status">Consultando expediente…</p>:message?<p role="alert">{message}</p>:!visible.length?<p>Sin campañas para este cliente.</p>:<div className="financeCampaignList">{visible.map(r=>{const k=r.id+":"+r.contractId,period=deliveryPeriod(campaigns.find(c=>c.id===r.id)?.label);return <article className="financeCampaign" key={k}><button type="button" className="financeCampaignHead" onClick={()=>{setOpen(open===k?"":k);setSiteOpen("");setGuideOpen("")}} aria-expanded={open===k}><span><b>{r.name}</b><small>{r.contract} · {r.status} · {r.sites.length} instalaciones</small><small>Creada {shortDate(r.createdAt)} · {period?period:"Período sin fechas informadas"}{" · "+r.periodicity}</small></span><span>{open===k?"Cerrar":"Abrir"} →</span></button><CampaignValueSummary r={r}/>
 {(open===k||visible.length===1||campaignId===r.id)&&<><CampaignInstallationFinanceMatrix r={r}/><CampaignExecutionSummary r={r}/></>}
 {open===k&&<>{r.sites.map(s=>{const sk=k+":"+s.id,deliveredDocs=s.docs.filter(d=>d.final);return <div className="financeSite" key={sk}><button type="button" className="financeCampaignHead" aria-expanded={siteOpen===sk} onClick={()=>{setSiteOpen(siteOpen===sk?"":sk);setGuideOpen("")}}><span><b>{s.name}</b><small>{deliveredDocs.length} guías entregadas</small></span><span>{money(s.delivered)} →</span></button>{s.next&&<p className="financeCycle">Próximo ciclo estimado: {s.next}{s.days!==null&&s.days<=s.lead?" · "+(s.days<0?"Reabastecimiento vencido":"Programar abastecimiento"):""}</p>}{siteOpen===sk&&<><div className="financeMetrics"><span><small>Máximo proyectado de esta instalación (campaña)</small><b>{money(s.projected)}</b></span><span><small>Máximo proyectado mensual · instalación</small><b>{money(s.monthlyProjected)}</b></span><span><small>Requerido para esta instalación</small><b>{money(s.required)}</b></span><span><small>Entregado valorizado a precio vigente</small><b>{money(s.delivered)}</b></span></div><details><summary>Programación por material ({s.lines.length})</summary>{s.lines.map(l=><div className="financeLine" key={l.id}><span><b>{l.name}</b><small>{l.unit}</small></span><span><small>Máximo del período</small>{l.maximum??"—"}</span><span><small>Requerido</small>{l.required??"—"}</span></div>)}</details>{deliveredDocs.map(d=><div className="financeGuide" key={d.id}><button type="button" className="financeCampaignHead" aria-expanded={guideOpen===d.id} onClick={()=>setGuideOpen(guideOpen===d.id?"":d.id)}><span><b>{s.name} · {d.number}</b><small>{d.status} · {d.date?.slice(0,10)||"Sin entrega"}</small></span><span>{money(d.net)} →</span></button>{guideOpen===d.id&&<><Link className="btn" href={"/despachos/"+d.id+"/guia"}>Abrir documento →</Link>{d.items.map(l=><div className="financeLine" key={l.id}><span><b>{l.name}</b></span><span><small>Guía</small>{l.required??"—"}</span><span><small>Recibido</small>{l.delivered??"—"}</span></div>)}</>}</div>)}</>}</div>})}</>}
 </article>})}</div>}</>}
 </section>
}
