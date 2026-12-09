"use client";
import {useState,useTransition} from "react";
import {createBusinessCenter} from "@/app/client-structure-actions";
import type {BusinessCenter} from "@/lib/business-centers";
export default function BusinessCentersModule({centers,canCreate}:{centers:BusinessCenter[]|null;canCreate:boolean}){
 const [message,setMessage]=useState(""),[pending,start]=useTransition();
 const save=(form:FormData)=>start(async()=>{setMessage("");
  try{await createBusinessCenter(form);setMessage("Centro guardado. Ya puedes elegirlo en la ficha de un cliente.");}
  catch(e){setMessage(e instanceof Error?e.message:"No se pudo guardar el centro.");}});
 return <section className="panel"><h2>Centros de negocio</h2>
  {centers===null?<p role="status">El maestro aún no está disponible en esta base.</p>:<>
   {canCreate&&<form action={save} className="adminForm">
    <label>Nombre del centro<input name="name" required maxLength={120} placeholder="Nombre del centro"/></label>
    <label>RUT del titular<input name="rut" required maxLength={18} placeholder="RUT del titular"/></label>
    <button disabled={pending}>{pending?"Guardando…":"Crear centro"}</button>
   </form>}
   {message&&<p role="status">{message}</p>}
   {!centers.length?<p>Todavía no hay centros creados.</p>:<ul>{centers.map(c=><li key={c.id}><b>{c.name}</b> · {c.rut}</li>)}</ul>}
  </>}
 </section>;
}
