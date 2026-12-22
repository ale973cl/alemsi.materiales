"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {loadInstallationDeliveryReport} from "@/app/installation-delivery-report-actions";
import {contractDeliverySummary} from "@/lib/installation-delivery-report";
type Result=Awaited<ReturnType<typeof loadInstallationDeliveryReport>>;
const money=(v:number|null)=>v===null?"Sin dato":new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(v);
const currentMonth=new Intl.DateTimeFormat("sv-SE",{year:"numeric",month:"2-digit",timeZone:"America/Santiago"}).format(new Date());
const yearStart=currentMonth.slice(0,4)+"-01";
export default function InstallationDeliveryReconciliation({contractId,contractCode,expanded,monthlyBudget}:{contractId:string;contractCode?:string|null;expanded:boolean;monthlyBudget:number|null}){
 const [from,setFrom]=useState(yearStart),[to,setTo]=useState(currentMonth),[result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false);
 async function load(){setBusy(true);setResult(null);try{setResult(await loadInstallationDeliveryReport(contractId,from,to));}catch{setResult({ok:false,error:"No se pudo consultar el informe."});}finally{setBusy(false);}}
 useEffect(()=>{
  if(!expanded)return;
  let cancelled=false;
  setBusy(true);setFrom(yearStart);setTo(currentMonth);setResult(null);
  void loadInstallationDeliveryReport(contractId,yearStart,currentMonth).then(r=>{if(!cancelled)setResult(r)}).catch(()=>{if(!cancelled)setResult({ok:false,error:"No se pudo consultar el informe."})}).finally(()=>{if(!cancelled)setBusy(false)});
  return()=>{cancelled=true};
 },[contractId,expanded]);
 return <section className="acContractConfig" aria-label="Detalle de entregas"><div className="acConfigGrid"><label>Desde<input type="month" disabled={busy} value={from} onChange={e=>{setFrom(e.target.value);setResult(null);}}/></label><label>Hasta<input type="month" disabled={busy} value={to} onChange={e=>{setTo(e.target.value);setResult(null);}}/></label><button type="button" disabled={busy||!from||!to||from>to} onClick={()=>void load()}>{busy?"Consultando…":"Consultar entregas"}</button></div>
 {busy&&<p role="status">Consultando entregas e historial…</p>}{result&&!result.ok&&<p role="alert">{result.error}</p>}{result?.ok&&<><p className="note">Entregado valorizado al precio neto vigente del maestro, no al costo histórico.</p><div className="matrixEconomics"><div><small>Cupo mensual autorizado del contrato</small><b>{money(monthlyBudget)}</b></div><div><small>Entregado neto referencial · período consultado</small><b>{money(contractDeliverySummary(result.rows,monthlyBudget,from,to).delivered)}</b></div>{from===to&&<div><small>Saldo mensual referencial del contrato</small><b style={contractDeliverySummary(result.rows,monthlyBudget,from,to).overBudget?{color:"#a31d17"}:undefined}>{money(contractDeliverySummary(result.rows,monthlyBudget,from,to).balance)}</b>{contractDeliverySummary(result.rows,monthlyBudget,from,to).overBudget&&<small role="alert">Presupuesto excedido</small>}</div>}</div><div className="materialBudgetRows">{result.rows.map(r=>{
 const h=result.history.find(site=>site.installationId===r.installationId);
 const guidesByCampaign=new Map<string|null,NonNullable<typeof h>["guides"]>();
 for(const g of h?.guides||[]){const group=guidesByCampaign.get(g.campaign_id)??[];group.push(g);guidesByCampaign.set(g.campaign_id,group);}
 const historicalByPeriod=new Map<string,NonNullable<typeof h>["historical"]>();
 for(const line of h?.historical||[]){const key=line.period_label||line.delivery_date?.slice(0,7)||"Sin período confirmado";const group=historicalByPeriod.get(key)??[];group.push(line);historicalByPeriod.set(key,group);}
 const galvarinoGuide=contractCode==="1906-1-LP26"&&r.installationName.trim().toLowerCase()==="galvarino"&&from<="2026-07"&&to>="2026-04";
 return <article className="materialBudgetRow" key={r.installationId}><div><b>{r.installationName}</b><small>{r.guideCount} guías · {r.lines} líneas entregadas{r.undated?" · Guías sin fecha: "+r.undated:""}{r.missingPrices?" · Líneas sin valor válido: "+r.missingPrices:""}</small></div><div><small>Entregado neto referencial</small><strong>{money(r.deliveredReferenceNet)}</strong></div>
 {(guidesByCampaign.size>0||historicalByPeriod.size>0||galvarinoGuide)&&<div style={{gridColumn:"1 / -1"}}>
 {Array.from(guidesByCampaign,([campaignId,guides])=><details key={campaignId||"manual"}><summary>{guides[0].campaignName||"Guías sin campaña"} · {guides.length}</summary><ul>{guides.map(g=><li key={g.id}><Link href={`/despachos/${encodeURIComponent(g.id)}/guia`} target="_blank" rel="noopener noreferrer" aria-label={`Consultar guía ${g.guide_number||g.internal_number||g.id}`}>Guía {g.guide_number||g.internal_number||"sin número"} ↗</Link> · {g.status}{g.delivered_at?" · "+new Date(g.delivered_at).toLocaleDateString("es-CL",{timeZone:"America/Santiago"}):" · fecha no confirmada"}</li>)}</ul></details>)}
 {(historicalByPeriod.size>0||galvarinoGuide)&&<details><summary>Historial de referencia</summary><p>Documentos anteriores. No mueven inventario ni se suman al saldo del período.</p>
 {galvarinoGuide&&<p><a href="https://drive.google.com/file/d/1vQewpV9zxrmg5hxEEBEBIKPtLsqJPu32/view" target="_blank" rel="noopener noreferrer">Guía 392 · abril a julio de 2026</a></p>}
 {Array.from(historicalByPeriod,([period,lines])=><details key={period}><summary>{period} · {lines.length} líneas</summary><ul>{lines.map(l=><li key={l.id}>{l.product_name_source||"Material"} · {l.quantity??"Cantidad sin confirmar"}{l.source_sheet?" · "+l.source_sheet:""}</li>)}</ul></details>)}</details>}</div>}</article>})}</div></>}
 </section>;
}
