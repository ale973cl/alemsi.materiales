"use client";

import {useEffect,useState,useTransition} from "react";
import {listVehicleCustody,returnVehicleCustody} from "@/app/dispatch-actions";
import {formatInternalGuideNumber} from "@/lib/guide-number";

type CustodyRow={dispatchId:string;lineId:string;materialId:string;custody:number;missing:number};
type DispatchRef={id:string;internal_number?:string|null;guide_number?:string|null;installations?:any;dispatch_lines:{id:string;materials?:{name?:string}|null}[]};

// Saldo bajo custodia del vehículo y faltantes en revisión. Uso interno: no aparece en la guía del cliente.
export default function VehicleCustodyPanel({dispatches,canReturn,onReturned}:{dispatches:DispatchRef[];canReturn:boolean;onReturned:(text:string)=>void}){
  const [rows,setRows]=useState<CustodyRow[]>([]);
  const [refresh,setRefresh]=useState(0);
  const [returning,setReturning]=useState<string|null>(null);
  const [reason,setReason]=useState("");
  const [error,setError]=useState("");
  const [pending,start]=useTransition();
  useEffect(()=>{let current=true;listVehicleCustody().then(r=>{if(current)setRows(r)}).catch(()=>{if(current)setRows([])});return()=>{current=false}},[refresh]);
  if(!rows.length)return null;
  const byDispatch=new Map<string,CustodyRow[]>();
  for(const r of rows)byDispatch.set(r.dispatchId,[...(byDispatch.get(r.dispatchId)||[]),r]);
  const nameOf=(d?:DispatchRef)=>formatInternalGuideNumber(d?.internal_number||d?.guide_number||"")||"Guía";
  const submit=(dispatchId:string)=>{setError("");if(!reason.trim())return setError("Indica quién recibió el retorno en bodega.");start(async()=>{const r=await returnVehicleCustody({dispatchId,reason});if(!r.ok)return setError(r.message);setReturning(null);setReason("");setRefresh(v=>v+1);onReturned(`Retorno físico registrado: ${r.units} unidades ingresan a bodega una sola vez.`)})};
  return <section className="vehicleCustodyPanel" aria-label="Custodia del vehículo">
    <b>Custodia del vehículo y revisión de Bodega</b>
    <small>El saldo en el vehículo puede usarse en otra sede de la misma ruta o volver a bodega con su retorno físico. Lo no encontrado queda en revisión.</small>
    {[...byDispatch.entries()].map(([dispatchId,lines])=>{const d=dispatches.find(x=>x.id===dispatchId);const custody=lines.reduce((s,l)=>s+l.custody,0);const material=(id:string)=>d?.dispatch_lines.find(l=>l.id===id)?.materials?.name||"Material";
      return <div className="vehicleCustodyRow" key={dispatchId}>
        <div><b>{nameOf(d)}</b> · {d?.installations?.name||"Instalación"}<ul>{lines.map(l=><li key={l.lineId}>{material(l.lineId)}{l.custody>0&&<> · en vehículo: {l.custody}</>}{l.missing>0&&<> · en revisión: {l.missing}</>}</li>)}</ul></div>
        {canReturn&&custody>0&&(returning===dispatchId
          ?<div className="vehicleCustodyReturn"><input value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} placeholder="Quién recibió en bodega" aria-label="Quién recibió el retorno en bodega"/><button type="button" disabled={pending} onClick={()=>submit(dispatchId)}>{pending?"Registrando…":`Confirmar retorno de ${custody}`}</button><button type="button" className="secondary" onClick={()=>{setReturning(null);setError("")}}>Cancelar</button></div>
          :<button type="button" className="secondary" onClick={()=>{setReturning(dispatchId);setReason("");setError("")}}>Registrar retorno físico a bodega</button>)}
      </div>})}
    {error&&<p className="error" role="alert">{error}</p>}
    <style jsx>{`.vehicleCustodyPanel{display:grid;gap:8px;border:1px solid #c8dce8;background:#f7fbfc;border-radius:12px;padding:12px;margin:0 0 12px}.vehicleCustodyPanel>small{color:#607887}.vehicleCustodyRow{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center;border-top:1px solid #dce8ed;padding-top:8px}.vehicleCustodyRow ul{margin:4px 0 0;padding-left:18px;font-size:13px}.vehicleCustodyReturn{display:flex;gap:6px;flex-wrap:wrap}.vehicleCustodyReturn input{min-width:180px}`}</style>
  </section>;
}
