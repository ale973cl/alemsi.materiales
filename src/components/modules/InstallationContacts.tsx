"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import ActionFeedbackForm from "@/components/ActionFeedbackForm";
import {ContactFields,type ResponsibleContact} from "./ClientContactFields";
import {saveInstallationResponsibleContact} from "@/app/installation-actions";
type ContactRow={id:string;name:string;client:string;clientId:string;contract:string;address?:string|null;commune?:string|null;region?:string|null;contact?:ResponsibleContact|null};
const normalized=(s:string)=>s.toLocaleLowerCase("es-CL").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
export default function InstallationContacts({rows,initialId,initialClient,directory=false,canEdit=true}:{rows:ContactRow[];initialId?:string;initialClient?:string;directory?:boolean;canEdit?:boolean}){
 const [query,setQuery]=useState(""),[selectedId,setSelectedId]=useState(initialId||""),[client,setClient]=useState(initialClient||"");
 const [page,setPage]=useState(0),[editing,setEditing]=useState(!directory),router=useRouter();
 const selected=rows.find(r=>r.id===selectedId);
 const terms=normalized(query).split(/\s+/).filter(Boolean);
 const matches=rows.filter(r=>(!client||r.clientId===client)&&terms.every(t=>normalized([r.client,r.name,r.contract,r.address,r.commune,r.region].filter(Boolean).join(" ")).includes(t)));
 if(selected)return <section className="panel" style={{margin:12}}>
  <button className="backButton" type="button" onClick={()=>setSelectedId("")}>← Buscar otra instalación</button>
  <h2>{selected.name}</h2><p>{[selected.client,selected.contract,selected.commune].filter(Boolean).join(" · ")}</p>
  {selected.address&&<p>{selected.address}</p>}
  {directory&&!editing?<div className="supplierSection"><span className="supplierSectionTitle">Responsable de la instalación</span>
   <div style={{display:"grid",gap:10}}><div><strong>{selected.contact?.name||"Contacto pendiente"}</strong></div><div>Teléfono: {selected.contact?.phone?<a href={"tel:"+selected.contact.phone}>{selected.contact.phone}</a>:"Sin registrar"}</div><div>Correo: {selected.contact?.email?<a href={"mailto:"+selected.contact.email}>{selected.contact.email}</a>:"Sin registrar"}</div></div>
   {canEdit&&<button type="button" onClick={()=>setEditing(true)} style={{marginTop:10}}>Actualizar contacto</button>}
  </div>:canEdit&&<ActionFeedbackForm key={selected.id} variant="editor" action={saveInstallationResponsibleContact} submitLabel="Guardar contacto" successMessage="Contacto de la instalación actualizado." errorMessage="No se pudo guardar el contacto. Revisa el permiso asignado." onCancel={()=>directory?setEditing(false):setSelectedId("")} onSaved={()=>{router.refresh();if(directory)setEditing(false)}}>
   <input type="hidden" name="installation_id" value={selected.id}/>
   <div className="supplierSection"><span className="supplierSectionTitle">Responsable de la instalación</span><div className="supplierGrid"><ContactFields prefix="responsible" contact={selected.contact}/></div></div>
   <small>Solo se actualiza este contacto. La persona que recibe una guía y sus datos de recepción se mantienen separados.</small>
  </ActionFeedbackForm>}
 </section>;
 return <section className="panel" style={{margin:12}}>
  <label>Buscar cliente o instalación<input type="search" placeholder="Ej. Fiscalía Loncoche" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}} style={{width:"100%",marginTop:6}}/></label>
  {client&&<button className="secondary" type="button" onClick={()=>{setClient("");setPage(0)}}>Mostrar todos los clientes autorizados</button>}
  <p role="status">{matches.length} instalaciones disponibles</p>
  <div style={{display:"grid",gap:8}}>{matches.slice(page*20,page*20+20).map(r=><button type="button" className="secondary" key={r.id} onClick={()=>{setEditing(!directory);setSelectedId(r.id)}} style={{textAlign:"left",padding:12,display:"grid",gap:5}}><strong>{r.name}</strong><span>{[r.client,r.contract,r.commune].filter(Boolean).join(" · ")}</span><small>{r.contact?.name?"Responsable: "+r.contact.name:"Contacto pendiente"}</small></button>)}</div>
  {matches.length===0&&<p>No hay instalaciones autorizadas que coincidan.</p>}
  {matches.length>20&&<div style={{display:"flex",gap:8,marginTop:12}}><button type="button" disabled={!page} onClick={()=>setPage(p=>p-1)}>Anterior</button><button type="button" disabled={(page+1)*20>=matches.length} onClick={()=>setPage(p=>p+1)}>Siguiente</button></div>}
 </section>;
}
