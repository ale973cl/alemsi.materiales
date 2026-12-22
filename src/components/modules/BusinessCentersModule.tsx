"use client";
import {useState,useTransition} from "react";
import {createBusinessCenter} from "@/app/client-structure-actions";
import type {BusinessCenter} from "@/lib/business-centers";
export default function BusinessCentersModule({centers,canCreate}:{centers:BusinessCenter[]|null;canCreate:boolean}){
 const [message,setMessage]=useState(""),[pending,start]=useTransition();
 const save=(form:FormData)=>start(async()=>{setMessage("");
  try{await createBusinessCenter(form);setMessage("Empresa guardada. Ya puedes seleccionarla en la ficha de un cliente.");}
  catch(e){setMessage(e instanceof Error?e.message:"No se pudo guardar la empresa.");}});
 return <section className="panel"><h2>Empresas adjudicadas</h2>
  {centers===null?<p role="status">El maestro aún no está disponible en esta base.</p>:<>
   {canCreate&&<form action={save} className="supplierEditor"><div className="supplierSection"><span className="supplierSectionTitle">Identificación de la empresa</span><div className="supplierGrid">
    <label>Nombre de la empresa<input name="name" required maxLength={120} placeholder="Nombre de la empresa"/></label>
    <label>RUT de la empresa<input name="rut" required maxLength={18} placeholder="RUT de la empresa"/></label>
    <button disabled={pending}>{pending?"Guardando…":"Crear empresa"}</button></div></div>
   </form>}
   {message&&<p role="status">{message}</p>}
   {!centers.length?<p>Todavía no hay empresas adjudicadas registradas.</p>:<ul>{centers.map(c=><li key={c.id}><b>{c.name}</b> · {c.rut}</li>)}</ul>}
  </>}
 </section>;
}
