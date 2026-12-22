"use client";
import {useCallback,useEffect,useState,useTransition} from "react";
import {listDeliveryPeople,saveDeliveryPerson,setDeliveryPersonActive} from "@/app/delivery-people-actions";
import {DELIVERY_PERSON_ROLES,type DeliveryPerson} from "@/lib/delivery-people";

// Administración de códigos cortos de quien entrega (conductor o peoneta). El código se pide al confirmar cada entrega.
export default function DeliveryPeopleModule(){
 const [people,setPeople]=useState<DeliveryPerson[]>([]),[available,setAvailable]=useState(true),[canManage,setCanManage]=useState(false),[loading,setLoading]=useState(true);
 const [message,setMessage]=useState(""),[readError,setReadError]=useState(false),[pending,start]=useTransition(),[editing,setEditing]=useState<DeliveryPerson|null>(null);
 const [code,setCode]=useState(""),[name,setName]=useState(""),[role,setRole]=useState<string>("Conductor");
 const load=useCallback(async()=>{setLoading(true);setReadError(false);try{const r=await listDeliveryPeople();if(!r.ok){setReadError(true);setMessage(r.message);setCanManage(false);return}setAvailable(r.available);setPeople(r.people);setCanManage(r.canManage)}catch{setReadError(true);setCanManage(false);setMessage("No se pudo consultar los códigos de entrega. Vuelve a intentar.")}finally{setLoading(false)}},[]);
 useEffect(()=>{void load()},[load]);
 const reset=()=>{setEditing(null);setCode("");setName("");setRole("Conductor")};
 const edit=(p:DeliveryPerson)=>{setEditing(p);setCode(p.code);setName(p.full_name);setRole(p.role);setMessage("")};
 const save=()=>start(async()=>{setMessage("");try{const r=await saveDeliveryPerson({id:editing?.id,code,fullName:name,role});if(!r.ok){setMessage(r.message);return}setMessage(editing?`Código ${code} actualizado.`:`Código ${code} creado para ${name.trim()}.`);reset();await load()}catch{setMessage("No se pudo confirmar el guardado. Actualiza la consulta antes de reintentar.")}});
 const toggle=(p:DeliveryPerson)=>start(async()=>{setMessage("");try{const r=await setDeliveryPersonActive({id:p.id,active:!p.active});if(!r.ok){setMessage(r.message);return}setMessage("Estado del código actualizado.");await load()}catch{setMessage("No se pudo comprobar el cambio. Actualiza la consulta antes de reintentar.")}});
 return <section className="panel deliveryPeople"><h2>Códigos de entrega</h2>
  <p>Cada conductor o peoneta tiene un código de 4 dígitos. Al confirmar una entrega se ingresa ese código y la guía registra su nombre como «Entregado por», aunque la sesión sea de Operaciones.</p>
  {message&&<p role="status" className="note">{message}</p>}
  {loading?<p role="status">Cargando…</p>:readError?<button type="button" onClick={()=>{setMessage("");void load()}}>Volver a consultar</button>:!available?<p role="status">Los códigos de entrega aún no están habilitados en esta base. Mientras tanto, la guía registra al usuario de la sesión.</p>:<>
   {canManage&&<form className="adminForm" onSubmit={e=>{e.preventDefault();save()}}>
    <label>Código (4 dígitos)<input value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,4))} inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required placeholder="0506"/></label>
    <label>Nombre<input value={name} onChange={e=>setName(e.target.value)} required maxLength={120} placeholder="Nombre y apellido"/></label>
    <label>Función<select value={role} onChange={e=>setRole(e.target.value)}>{DELIVERY_PERSON_ROLES.map(r=><option key={r} value={r}>{r}</option>)}</select></label>
    <button disabled={pending}>{pending?"Guardando…":editing?"Guardar cambios":"Crear código"}</button>
    {editing&&<button type="button" onClick={reset}>Cancelar</button>}
   </form>}
   {!people.length?<p>Todavía no hay códigos creados. Mientras no haya ninguno activo, la guía registra al usuario de la sesión.</p>:
   <table><thead><tr><th>Código</th><th>Nombre</th><th>Función</th><th>Estado</th>{canManage&&<th/>}</tr></thead><tbody>{people.map(p=><tr key={p.id} className={p.active?"":"inactive"}><td><b>{p.code}</b></td><td>{p.full_name}</td><td>{p.role}</td><td>{p.active?"Activo":"Inactivo"}</td>{canManage&&<td><button type="button" disabled={pending} onClick={()=>edit(p)}>Editar</button> <button type="button" disabled={pending} onClick={()=>toggle(p)}>{p.active?"Desactivar":"Activar"}</button></td>}</tr>)}</tbody></table>}
  </>}
  <style jsx>{`.deliveryPeople table{width:100%;border-collapse:collapse;margin-top:12px}.deliveryPeople th,.deliveryPeople td{text-align:left;padding:8px;border-bottom:1px solid #dbe7ec}.deliveryPeople tr.inactive{color:#8a9aa5}.deliveryPeople td b{letter-spacing:2px}`}</style>
 </section>;
}
