"use client";
import {useEffect,useState} from "react";
import {loadInstallationDeliveryReport} from "@/app/installation-delivery-report-actions";
import {compareInstallationBudget} from "@/lib/paper-unit-circuit";
type Result=Awaited<ReturnType<typeof loadInstallationDeliveryReport>>;
const money=(v:number|null)=>v===null?"Sin dato":new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(v);
const currentMonth=new Intl.DateTimeFormat("sv-SE",{year:"numeric",month:"2-digit",timeZone:"America/Santiago"}).format(new Date());
const yearStart=currentMonth.slice(0,4)+"-01";
export default function InstallationDeliveryReconciliation({contractId,contractCode,expanded}:{contractId:string;contractCode?:string|null;expanded:boolean}){
 const [from,setFrom]=useState(yearStart),[to,setTo]=useState(currentMonth),[result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false);
 async function load(){setBusy(true);setConfirmed(false);setResult(null);try{setResult(await loadInstallationDeliveryReport(contractId,from,to));}catch{setResult({ok:false,error:"No se pudo consultar el informe."});}finally{setBusy(false);}}
 useEffect(()=>{
  if(!expanded)return;
  let cancelled=false;
  setBusy(true);setFrom(yearStart);setTo(currentMonth);setResult(null);setConfirmed(false);
  void loadInstallationDeliveryReport(contractId,yearStart,currentMonth).then(r=>{if(!cancelled)setResult(r)}).catch(()=>{if(!cancelled)setResult({ok:false,error:"No se pudo consultar el informe."})}).finally(()=>{if(!cancelled)setBusy(false)});
  return()=>{cancelled=true};
 },[contractId,expanded]);
 return <section className="acContractConfig"><h3>Entregas por instalación</h3><div className="acConfigGrid"><label>Desde<input type="month" disabled={busy} value={from} onChange={e=>{setFrom(e.target.value);setResult(null);setConfirmed(false)}}/></label><label>Hasta<input type="month" disabled={busy} value={to} onChange={e=>{setTo(e.target.value);setResult(null);setConfirmed(false)}}/></label><button type="button" disabled={busy||!from||!to||from>to} onClick={()=>void load()}>{busy?"Consultando…":"Consultar entregas"}</button></div>
 {busy&&<p role="status">Consultando entregas e historial…</p>}{result&&!result.ok&&<p role="alert">{result.error}</p>}{result?.ok&&<><p>Lectura operativa preliminar con el costo neto guardado al confirmar. Si el dato histórico falta, se omite el importe. La distribución presupuestaria existente no especifica su período.</p><label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo que la asignación presupuestaria registrada corresponde exactamente al período consultado.</label><div className="materialBudgetRows">{result.rows.map(r=>{const b=compareInstallationBudget(confirmed?r.allocation:null,r.deliveredReferenceNet,null);
 const h=result.history.find(site=>site.installationId===r.installationId);
 const guidesByCampaign=new Map<string|null,NonNullable<typeof h>["guides"]>();
 for(const g of h?.guides||[]){const group=guidesByCampaign.get(g.campaign_id)??[];group.push(g);guidesByCampaign.set(g.campaign_id,group);}
 const historicalByPeriod=new Map<string,NonNullable<typeof h>["historical"]>();
 for(const line of h?.historical||[]){const key=line.period_label||line.delivery_date?.slice(0,7)||"Sin período confirmado";const group=historicalByPeriod.get(key)??[];group.push(line);historicalByPeriod.set(key,group);}
 const galvarinoGuide=contractCode==="1906-1-LP26"&&r.installationName.trim().toLowerCase()==="galvarino"&&from<="2026-07"&&to>="2026-04";
 return <article className="materialBudgetRow" key={r.installationId}><div><b>{r.installationName}</b><small>{r.guideCount} guías · {r.lines} líneas entregadas{r.undated?" · Guías sin fecha: "+r.undated:""}{r.missingPrices?" · Líneas sin valor válido: "+r.missingPrices:""}</small></div><div><small>Asignación neta registrada</small><strong>{money(r.allocation)}</strong></div><div><small>Entregado neto referencial</small><strong>{money(r.deliveredReferenceNet)}</strong></div><div><small>Saldo del período</small><strong>{money(b.balance)}</strong>{b.overBudget&&<b role="alert">Exceso</b>}</div>
 {(guidesByCampaign.size>0||historicalByPeriod.size>0||galvarinoGuide)&&<div style={{gridColumn:"1 / -1"}}>
 {Array.from(guidesByCampaign,([campaignId,guides])=><details key={campaignId||"manual"}><summary>{guides[0].campaignName||"Guías sin campaña"} · {guides.length}</summary><ul>{guides.map(g=><li key={g.id}>Guía {g.guide_number||g.internal_number||"sin número"} · {g.status}{g.delivered_at?" · "+new Date(g.delivered_at).toLocaleDateString("es-CL",{timeZone:"America/Santiago"}):" · fecha no confirmada"}</li>)}</ul></details>)}
 {(historicalByPeriod.size>0||galvarinoGuide)&&<details><summary>Historial de referencia</summary><p>Documentos anteriores. No mueven inventario ni se suman al saldo del período.</p>
 {galvarinoGuide&&<p><a href="https://drive.google.com/file/d/1vQewpV9zxrmg5hxEEBEBIKPtLsqJPu32/view" target="_blank" rel="noopener noreferrer">Guía 392 · abril a julio de 2026</a></p>}
 {Array.from(historicalByPeriod,([period,lines])=><details key={period}><summary>{period} · {lines.length} líneas</summary><ul>{lines.map(l=><li key={l.id}>{l.product_name_source||"Material"} · {l.quantity??"Cantidad sin confirmar"}{l.source_sheet?" · "+l.source_sheet:""}</li>)}</ul></details>)}</details>}</div>}</article>})}</div></>}
 </section>;
}
