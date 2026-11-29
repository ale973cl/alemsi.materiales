"use client";
import {useEffect,useState} from "react";
import AcOverviewWidget from "@/components/AcOverviewWidget";
type Campaign={id:string;label:string;status:string};
type Row={id:string;name:string;client:string;monthly:number|null;budget:number|null;used:number|null;remaining:number|null;excess:number|null;missing:number;guides:number};
const label=(v:string)=>{try{return JSON.parse(v).name||v}catch{return v}};
const money=(v:number|null)=>v===null?"No disponible":new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(v);
export default function CampaignFinanceModule({campaigns}:{campaigns:Campaign[]}){
 const [id,setId]=useState(""),[rows,setRows]=useState<Row[]>([]),[message,setMessage]=useState(""),[loading,setLoading]=useState(false),[advanced,setAdvanced]=useState(false);
 useEffect(()=>{const id=new URLSearchParams(window.location.search).get("campana");if(id)setId(id)},[]);
 useEffect(()=>{setRows([]);setMessage("");if(!id){setLoading(false);return}const ctrl=new AbortController();setLoading(true);fetch("/api/finance/campaign?campana="+encodeURIComponent(id),{cache:"no-store",signal:ctrl.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error);setRows(data.rows||[])}).catch(e=>{if(e.name!=="AbortError")setMessage(e.message||"Error de consulta")}).finally(()=>{if(!ctrl.signal.aborted)setLoading(false)});return()=>ctrl.abort()},[id]);
 return <section className="panel materialBudget"><div className="materialBudgetHeading"><div><h2>Consumo de materiales por campaña</h2><p>Presupuesto por contrato y valorización de cantidades efectivamente entregadas. Las compras facturadas se consultan en una pantalla separada.</p></div></div>
 <label>Campaña<select value={id} onChange={e=>setId(e.target.value)}><option value="">Seleccionar campaña</option>{campaigns.map(c=><option key={c.id} value={c.id}>{label(c.label)} · {c.status}</option>)}</select></label>
 <p className="materialBudgetClarification">Valorización referencial al precio neto vigente del maestro; la base actual no guarda precios congelados en las guías. No es un costo histórico ni una autorización financiera. El presupuesto de campaña usa el presupuesto mensual configurado y la periodicidad declarada.</p>
 {loading?<p role="status">Consultando entregas…</p>:message?<p role="alert">{message}</p>:!id?<p>Selecciona una campaña para revisar presupuesto, consumo, saldo y exceso.</p>:rows.length?rows.map(r=><article className="materialBudgetRow" key={r.id}><div><b>{r.client} · {r.name}</b><small>{r.guides} guías con entrega registrada</small></div><div><small>Presupuesto mensual</small><strong>{money(r.monthly)}</strong></div><div><small>Presupuesto campaña</small><strong>{money(r.budget)}</strong></div><div><small>Entregado neto referencial</small><strong>{money(r.used)}</strong></div><div><small>Saldo referencial</small><strong>{money(r.remaining)}</strong></div><div><small>Exceso / evaluación</small><strong>{money(r.excess)}</strong><small>{r.excess!==null&&r.excess>0?"Pendiente de evaluación (informativo)":r.missing?"Faltan precios":r.budget===null?"Sin período o presupuesto confirmado":"Sin exceso referencial"}</small></div></article>):<p>No hay contratos vinculados a esta campaña.</p>}
 <button type="button" onClick={()=>setAdvanced(v=>!v)} aria-expanded={advanced}>{advanced?"Ocultar":"Consultar"} motor económico avanzado</button>{advanced&&<AcOverviewWidget/>}
 </section>;
}
