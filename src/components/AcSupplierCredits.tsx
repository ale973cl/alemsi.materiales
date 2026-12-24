"use client";
import {useEffect,useMemo,useState} from "react";
import {matchesCreditFilter,creditFilterTotals,type CreditFilter} from "@/lib/supplier-credit-filters";
type Invoice={id:string;folio:string;supplier:string;issueDate:string|null;siiReceiptDate:string|null;paymentTerms:"Contado"|"Crédito"|"Sin Costo";creditDays:number;totalCLP:number;paidCLP:number;configured:boolean;dueDate:string|null;claimDeadline:string|null;state:string;lateDays:number;outstandingCLP:number;remainingDays:number|null;paymentState:"Pagada"|"Pendiente"|"Parcial";payments:{id:string;amount:number;date:string;reference:string|null}[]};
const money=(v:number)=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(v);
type CommercialInvoice={id:string;folio:string;supplier:string;issueDate:string|null;commercialDue:string|null;commercialTerms:string;creditDays:number|null;totalCLP:number};
const dateLabel=(v:string|null)=>v?v.split("-").reverse().join("/"):"Sin confirmar";
function dueLabel(r:Invoice){if(r.outstandingCLP===0||r.state==="No aplica")return "";if(r.remainingDays===null)return "Sin vencimiento informado";if(r.remainingDays===0)return "Vence hoy";return r.remainingDays<0?`Vencida hace ${r.lateDays} día(s)`:`Faltan ${r.remainingDays} día(s) para pagar`;}
export default function AcSupplierCredits(){
 const [commercialRows,setCommercialRows]=useState<CommercialInvoice[]>([]);
 const [rows,setRows]=useState<Invoice[]>([]),[available,setAvailable]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [filter,setFilter]=useState<CreditFilter>("pending"),[page,setPage]=useState(0),[supplier,setSupplier]=useState("");
 const [open,setOpen]=useState(""),[terms,setTerms]=useState<"Crédito"|"Contado"|"Sin Costo">("Crédito"),[days,setDays]=useState(30),[sii,setSii]=useState(""),[issue,setIssue]=useState("");
 const [pay,setPay]=useState(""),[date,setDate]=useState(""),[reference,setReference]=useState("");
 const load=async()=>{try{const res=await fetch("/api/ac/credits",{cache:"no-store"});const data=await res.json();if(!res.ok)throw Error(data.error||"No se pudo cargar vencimientos");setAvailable(Boolean(data.available));setRows(data.rows||[]);setCommercialRows(data.commercialRows||[]);setMessage(data.available?"":data.reason||"Registro de pagos no disponible.")}catch(e:any){setAvailable(false);setMessage("No se pudieron cargar las facturas.")}};
 useEffect(()=>{void load()},[]);
 const selected=rows.find(r=>r.id===open);
 const suppliers=useMemo(()=>Array.from(new Set([...rows,...commercialRows].map(r=>r.supplier))).sort((a,b)=>a.localeCompare(b,"es")),[rows,commercialRows]);
 const supplierRows=useMemo(()=>rows.filter(r=>!supplier||r.supplier===supplier),[rows,supplier]);
 const supplierCommercialRows=useMemo(()=>commercialRows.filter(r=>!supplier||r.supplier===supplier),[commercialRows,supplier]);
 const summary=useMemo(()=>({pending:creditFilterTotals(supplierRows,"pending"),late:creditFilterTotals(supplierRows,"late"),soon:creditFilterTotals(supplierRows,"soon"),unconfigured:creditFilterTotals(supplierRows,"unconfigured")}),[supplierRows]);
 const filtered=useMemo(()=>supplierRows.filter(r=>matchesCreditFilter(r,filter)),[supplierRows,filter]);
 const pageSize=8,pageCount=Math.max(1,Math.ceil(filtered.length/pageSize)),currentPage=Math.min(page,pageCount-1),visibleRows=filtered.slice(currentPage*pageSize,(currentPage+1)*pageSize);
 const chooseFilter=(next:typeof filter)=>{setFilter(next);setPage(0);setOpen("");};
 const save=async(payload:any)=>{setBusy(true);setMessage("");try{const res=await fetch("/api/ac/credits",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({receiptId:open,...payload})});const data=await res.json();if(!res.ok)throw Error(data.error||"Error al registrar");await load();setMessage(data.message);if(payload.action==="payment"){setPay("");setDate("");setReference("");}}catch(e:any){setMessage(e.message)}finally{setBusy(false)}};
 return <section className="panel acSupplierCredits"><div className="acOverviewHead"><h3>Vencimientos de proveedores</h3><label>Proveedor<select value={supplier} onChange={e=>{setSupplier(e.target.value);setPage(0);setOpen("")}}><option value="">Todos los proveedores</option>{suppliers.map(name=><option key={name} value={name}>{name}</option>)}</select></label></div>
  {available===null?<p role="status">Cargando facturas…</p>:!available?<><p role="status">{message||"Sin control de vencimientos configurado"}</p><div className="acCreditList">{supplierCommercialRows.map(r=><article key={r.id} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:6,padding:8,borderBottom:"1px solid #d3e3e9"}}><span><b>{r.supplier} · {r.folio}</b><small style={{display:"block"}}>{r.commercialTerms}{r.commercialTerms==="Crédito"?" · "+(r.creditDays??"—")+" días":""} · Emisión: {dateLabel(r.issueDate)} · Vencimiento comercial: {dateLabel(r.commercialDue)}</small></span><b>{money(r.totalCLP)}</b></article>)}</div></>:<>
   <div className="acCreditSummary" aria-label="Filtrar vencimientos">{([{id:"pending",label:"Pendientes de pago"},{id:"late",label:"Vencidas"},{id:"soon",label:"Por vencer (5 días)"},{id:"unconfigured",label:"Sin vencimiento informado"}] as const).map(card=><button key={card.id} type="button" aria-pressed={filter===card.id} data-credit-kind={card.id} onClick={()=>chooseFilter(card.id)}><span>{card.label}</span><b>{money(summary[card.id].balance)}</b><small>{summary[card.id].count} {summary[card.id].count===1?"factura":"facturas"} · saldo</small></button>)}</div>
   <p className="acCreditMetricNote">Pendientes de pago incluye las vencidas, por vencer y sin fecha configurada; las tarjetas no son montos adicionales.</p>
   <div className="acCreditListHeader"><span>{filtered.length} facturas {filter!=="all"?"en este filtro":""}</span>{filter!=="all"&&<button type="button" onClick={()=>chooseFilter("all")}>Ver todas</button>}</div>
   <div className="acCreditList acCreditPagedList">{visibleRows.map(r=><button type="button" key={r.id} className={open===r.id?"selected":""} aria-expanded={open===r.id} data-credit-kind={r.paymentState==="Pagada"?"paid":r.state==="No aplica"?"unconfigured":!r.dueDate?"unconfigured":r.state==="Vencida"?"late":r.state==="Por Vencer"?"soon":"pending"} onClick={()=>{setOpen(r.id);setTerms(r.paymentTerms);setDays(r.creditDays);setSii(r.siiReceiptDate||"");setIssue(r.issueDate||"");setPay("");setReference("");setDate("")}}>
    <span className="acCreditIdentity"><b>{r.supplier}</b><small>Folio {r.folio} · Emisión: {dateLabel(r.issueDate)}</small><small>Vencimiento{!r.siiReceiptDate&&r.dueDate?" comercial":""}: {dateLabel(r.dueDate)}</small><small className="acCreditState">{r.state==="No aplica"?"No aplica":r.paymentState==="Pagada"?"Pagada":!r.dueDate?"Sin vencimiento informado":dueLabel(r)||r.paymentState}</small></span><span className="acCreditMoney"><strong>Saldo {money(r.outstandingCLP)}</strong><small>Total {money(r.totalCLP)}</small><small>Abonado {money(r.paidCLP)} · {r.paymentState}</small></span></button>)}</div>
   {!filtered.length&&<p>Sin facturas en esta selección.</p>}
   {pageCount>1&&<div className="acCreditPagination" aria-label="Páginas de vencimientos"><button type="button" disabled={currentPage===0} onClick={()=>{setPage(currentPage-1);setOpen("")}}>Anterior</button><span>Página {currentPage+1} de {pageCount}</span><button type="button" disabled={currentPage+1>=pageCount} onClick={()=>{setPage(currentPage+1);setOpen("")}}>Siguiente</button></div>}
   {selected&&<div className="acCreditEditor"><h4>{selected.folio} · {selected.supplier}</h4>
    <div className="acConfigGrid">
     <label>Condición<select value={terms} onChange={e=>setTerms(e.target.value as typeof terms)}><option>Crédito</option><option>Contado</option><option>Sin Costo</option></select></label>
     <label>Días crédito<input type="number" min="0" max="3650" value={days} onChange={e=>setDays(Number(e.target.value))}/></label>
     <label>Emisión<input type="date" value={issue} onChange={e=>setIssue(e.target.value)}/></label>
     <label>Recepción SII<input type="date" value={sii} onChange={e=>setSii(e.target.value)}/></label>
    </div>
    <p><a href={"/api/receipts/document?receipt_id="+encodeURIComponent(selected.id)} target="_blank" rel="noopener noreferrer">Ver factura original →</a></p><p>Vencimiento: {selected.dueDate||"Sin vencimiento informado"} · Límite de reclamo: {selected.claimDeadline||"No calculable"}</p>
    <div className="acConfigActions"><button type="button" disabled={busy} onClick={()=>void save({action:"terms",paymentTerms:terms,creditDays:days,siiReceiptDate:sii||null,issueDate:issue||null})}>{busy?"Guardando…":"Guardar condiciones"}</button></div>
    <p><b>Total {money(selected.totalCLP)} · Abonado {money(selected.paidCLP)} · Saldo {money(selected.outstandingCLP)}</b></p><h4>Pagos acreditados</h4>{selected.payments.length?<ul>{selected.payments.map(p=><li key={p.id}><strong>{dateLabel(p.date)}</strong> · {money(p.amount)}{p.reference?" · "+p.reference:""}</li>)}</ul>:<p>No hay abonos acreditados.</p>}{selected.outstandingCLP>0&&selected.state!=="No aplica"&&<><h4>Registrar abono o pago</h4><div className="acConfigGrid"><label>Monto CLP<input type="number" min="1" max={selected.outstandingCLP} value={pay} onChange={e=>setPay(e.target.value)}/></label><label>Fecha de pago<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label>Referencia comprobante<input value={reference} onChange={e=>setReference(e.target.value)}/></label></div>
    <button type="button" disabled={busy||!pay||Number(pay)<=0||Number(pay)>selected.outstandingCLP||!date||!reference.trim()} onClick={()=>void save({action:"payment",amount:Number(pay),date,reference})}>{busy?"Registrando…":"Acreditar pago"}</button></>}
   </div>}
   {message&&<p role="status">{message}</p>}
  </>}
 </section>;
}
