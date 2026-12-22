"use client";
import {useEffect,useState} from "react";
import {configureGuideSequence,getGuideSequenceStatus} from "@/app/guide-number-actions";
const folio=(n:number)=>"GI"+String(n).padStart(4,"0");
export default function GuideNumberSettings(){
 const [loading,setLoading]=useState(true),[next,setNext]=useState(0),[highest,setHighest]=useState(0),[requested,setRequested]=useState(""),[message,setMessage]=useState(""),[canConfigure,setCanConfigure]=useState(false),[confirming,setConfirming]=useState(false);
 const load=async(keepMessage=false)=>{
  setLoading(true);setConfirming(false);if(!keepMessage)setMessage("");
  try{
   const data=await getGuideSequenceStatus();
   if(!data.ok){setNext(0);setHighest(0);setRequested("");setCanConfigure(false);setMessage(data.message);return false;}
   setNext(data.next);setHighest(data.highest);setRequested(String(data.next));setCanConfigure(data.canConfigure);return true;
  }catch{setNext(0);setCanConfigure(false);setMessage("No se pudo consultar correlativo. Intenta nuevamente.");return false;}
  finally{setLoading(false)}
 };
 useEffect(()=>{void load()},[]);
 const valid=canConfigure&&Number.isSafeInteger(Number(requested))&&Number(requested)>=Math.max(1,next)&&Number(requested)<=999999;
 const save=async()=>{
  const value=Number(requested);
  if(!valid||!confirming)return;
  setLoading(true);setConfirming(false);setMessage("");
  try{
   const result=await configureGuideSequence(value);
   if(!result.ok){setMessage(result.message);return}
   const refreshed=await load(true);setMessage("Próxima guía: "+folio(result.next)+". Configuración guardada."+(!refreshed?" No se pudo releer el estado; actualiza la consulta.":""));
  }catch{setMessage("No se pudo comprobar el cambio. Consulta el correlativo antes de reintentar.")}
  finally{setLoading(false)}
 };
 return <section className="guideSettingsDirect">
  <p>Numeración interna simple: <b>GI0001, GI0002, GI0003…</b>. La fecha y recepción quedan dentro de la guía, no en el correlativo.</p>
  {next>0&&<p>Última emitida: <b>{highest>0?folio(highest):"Sin guías emitidas"}</b> · Próxima: <b>{folio(next)}</b></p>}
  {next>0&&!canConfigure&&<p className="note">Consulta de solo lectura. Admin Total puede modificar el correlativo.</p>}
  <label>Próximo correlativo<input type="number" min={Math.max(1,next)} max={999999} step={1} value={requested} onChange={e=>{setRequested(e.target.value);setConfirming(false)}} disabled={loading||!next||!canConfigure}/></label>
  <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
   {canConfigure&&!confirming&&<button type="button" disabled={loading||!next||!valid||Number(requested)===next} onClick={()=>setConfirming(true)}>Revisar cambio</button>}
   <button type="button" disabled={loading} onClick={()=>void load()}>{loading?"Verificando…":"Actualizar consulta"}</button>
  </div>
  {confirming&&<div className="warning" role="group" aria-label="Confirmar correlativo"><p>La próxima guía comenzará en <b>{folio(Number(requested))}</b>. Este cambio no renumera las guías existentes.</p><button type="button" disabled={loading||!valid} onClick={()=>void save()}>Confirmar cambio</button> <button type="button" onClick={()=>setConfirming(false)}>Cancelar</button></div>}
  {message&&<p role="status" className="note">{message}</p>}
 </section>;
}