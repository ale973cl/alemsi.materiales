"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import ActionFeedbackForm from "@/components/ActionFeedbackForm";
import {ContactFields,type ResponsibleContact} from "./ClientContactFields";
import {saveInstallationResponsibleContact} from "@/app/installation-actions";
import {missingResponsibleFields,clientHref} from "@/lib/installation-contact-status";
export type ContactRow={id:string;name:string;client:string;clientId:string;contract:string;address?:string|null;commune?:string|null;region?:string|null;contact?:ResponsibleContact|null};
const normalized=(s:string)=>s.toLocaleLowerCase("es-CL").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
const directoryCss=`
.installationDirectory{color:#173650}
.installationDirectory .directoryControls{display:grid;gap:12px;margin:0 0 18px}
.installationDirectory .directorySearch{display:grid;gap:5px;font-size:13px;font-weight:700;color:#294d60}
.installationDirectory .directorySearch input{width:100%;height:46px;border:1px solid #afcbd3;border-radius:10px;background:#fff;padding:0 12px;color:#173650}
.installationDirectory .directorySummary{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:13px;color:#516a78;margin:0}
.installationDirectory .directoryFilters{display:flex;flex-wrap:wrap;gap:7px}
.installationDirectory button.directoryFilter{background:#f3f8fa!important;color:#184966!important;border:1px solid #ccdde3!important;border-radius:999px!important;min-height:34px;padding:5px 12px;font-size:12px;box-shadow:none!important}
.installationDirectory button.directoryFilter[aria-pressed=true]{background:#e0f2ef!important;border-color:#439487!important;color:#0b635c!important}
.installationDirectory .supplierIndexList{overflow:visible}
.installationDirectory .installationDirectoryRow{grid-template-columns:minmax(200px,1.6fr) minmax(130px,1fr) minmax(150px,1fr) minmax(160px,1.1fr) minmax(90px,auto);min-width:0;padding:9px 12px;gap:10px}
.installationDirectory .installationDirectoryRow strong{color:#0b3651}
.installationDirectory .installationDirectoryRow>span{min-width:0;overflow-wrap:anywhere}
.installationDirectory .directoryStatus{justify-self:start;display:inline-block;font-size:11px;line-height:1.15;font-weight:800;border-radius:999px;padding:4px 8px;color:#135f4e;background:#e4f4ef}
.installationDirectory .directoryStatus.pending{color:#865b21;background:#fff2dc}
.installationDirectory .directoryPager{display:flex;align-items:center;justify-content:center;gap:12px;margin:18px 0 2px;font-size:13px}
@media(max-width:900px){.installationDirectory .installationDirectoryRow{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;min-width:0}.installationDirectory .installationDirectoryRow>span:first-child{grid-column:1/-1}.installationDirectory .supplierIndexActions{justify-content:flex-start}}
@media(max-width:520px){.installationDirectory .installationDirectoryRow{grid-template-columns:1fr 1fr;gap:7px;padding:10px}.installationDirectory .directoryControls{margin-bottom:12px}.installationDirectory .supplierIndexActions{grid-column:1/-1}}
`;
export default function InstallationContacts({rows,initialId,initialClient,directory=false,canEdit=true,canOpenClient=false}:{rows:ContactRow[];initialId?:string;initialClient?:string;directory?:boolean;canEdit?:boolean;canOpenClient?:boolean}){
 const [query,setQuery]=useState(""),[selectedId,setSelectedId]=useState(initialId||""),[client,setClient]=useState(initialClient||"");
 const [page,setPage]=useState(0),[editing,setEditing]=useState(!directory),[filter,setFilter]=useState<"all"|"pending"|"registered">("all"),router=useRouter();
 const selected=rows.find(r=>r.id===selectedId&&(!client||r.clientId===client));
 const clientLabel=rows.find(r=>r.clientId===client)?.client;
 const terms=normalized(query).split(/\s+/).filter(Boolean);
 const missing=(r:ContactRow)=>missingResponsibleFields(r.contact);const hasContact=(r:ContactRow)=>missing(r).length===0;const filtered=rows.filter(r=>(!client||r.clientId===client)&&terms.every(t=>normalized([r.client,r.name,r.contract,r.address,r.commune,r.region].filter(Boolean).join(" ")).includes(t)));const matches=filtered.filter(r=>filter==="all"||(filter==="registered"?hasContact(r):!hasContact(r)));
 if(selected)return <section className="panel clientCore suppliersModule installationDirectory" style={{margin:0}}><style>{directoryCss}</style>
  <button className="backButton" type="button" onClick={()=>setSelectedId("")}>← Buscar otra instalación</button>
  <div className="materialDedicatedHead"><div><h2>{editing?"Editar contacto":"Ficha de instalación"}</h2><p>{[selected.name,selected.client,selected.contract,selected.commune].filter(Boolean).join(" · ")}</p></div></div>
  {selected.address&&<p>{selected.address}</p>}
  {canOpenClient&&selected.clientId&&<p><a href={clientHref(selected.clientId)}>Abrir ficha del cliente →</a></p>}
  {missing(selected).length>0&&<p className="note" role="status"><b>Datos por completar:</b> {missing(selected).join(", ")}.</p>}
  {directory&&!editing?<div className="supplierSection"><span className="supplierSectionTitle">Responsable de la instalación</span>
   <div style={{display:"grid",gap:10}}><div><strong>{selected.contact?.name||"Contacto pendiente"}</strong></div><div>RUT: {selected.contact?.rut||"Sin registrar"}</div><div>Teléfono: {selected.contact?.phone?<a href={"tel:"+selected.contact.phone}>{selected.contact.phone}</a>:"Sin registrar"}</div><div>Correo: {selected.contact?.email?<a href={"mailto:"+selected.contact.email}>{selected.contact.email}</a>:"Sin registrar"}</div></div>
   {canEdit&&<button type="button" onClick={()=>setEditing(true)} style={{marginTop:10}}>Actualizar contacto</button>}
  </div>:canEdit&&<ActionFeedbackForm key={selected.id} variant="editor" action={saveInstallationResponsibleContact} submitLabel="Guardar contacto" successMessage="Contacto de la instalación actualizado." errorMessage="No se pudo guardar el contacto. Revisa el permiso asignado." onCancel={()=>directory?setEditing(false):setSelectedId("")} onSaved={()=>{router.refresh();if(directory)setEditing(false)}}>
   <input type="hidden" name="installation_id" value={selected.id}/>
   <div className="supplierSection"><span className="supplierSectionTitle">Responsable de la instalación</span><div className="supplierGrid"><ContactFields prefix="responsible" contact={selected.contact}/></div></div>
   <small>Solo se actualiza este contacto. La persona que recibe una guía y sus datos de recepción se mantienen separados.</small>
  </ActionFeedbackForm>}
 </section>;
 return <section className="panel clientCore suppliersModule installationDirectory">
  <style>{directoryCss}</style>
  <div className="directoryControls">
   <label className="directorySearch">Buscar cliente, instalación, comuna o dirección<input type="search" placeholder="Ej. Fiscalía Loncoche" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
   <div className="directorySummary"><span role="status"><strong>{matches.length}</strong> instalaciones {query.trim()?"encontradas":"disponibles"}</span>{client&&<div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><b>Cliente: {clientLabel||"Sin instalaciones disponibles"}</b>{canOpenClient&&clientLabel&&<a href={clientHref(client)}>Abrir cliente</a>}<button className="directoryFilter" type="button" onClick={()=>{setClient("");setPage(0);setSelectedId("")}}>Ver todos los clientes</button></div>}</div>
   <div className="directoryFilters" aria-label="Filtrar estado de contacto">
    {([["all","Todas"],["pending","Por completar"],["registered","Contacto completo"]] as const).map(([id,label])=><button key={id} type="button" className="directoryFilter" aria-pressed={filter===id} onClick={()=>{setFilter(id);setPage(0)}}>{label} ({id==="all"?filtered.length:filtered.filter(r=>id==="registered"?hasContact(r):!hasContact(r)).length})</button>)}
   </div>
  </div>
  <div className="supplierIndexList">{matches.slice(page*18,page*18+18).map(r=><article className="supplierIndexRow installationDirectoryRow" key={r.id}>
   <span className="supplierIdentity"><b>{r.name}</b><small>{r.client||r.contract}</small></span>
   <span><small>Ubicación</small><b>{r.commune||"Pendiente"}</b><small>{r.region||""}</small></span>
   <span><small>Responsable</small><b>{r.contact?.name||"Sin registrar"}</b><small className={"directoryStatus"+(hasContact(r)?"":" pending")}>{hasContact(r)?"Contacto completo":"Por completar"}</small>{!hasContact(r)&&<small>Falta: {missing(r).join(", ")}</small>}</span>
   <span><small>Teléfono / correo</small><b>{r.contact?.phone||"—"}</b><small>{r.contact?.email||""}</small></span>
   <span className="supplierIndexActions"><button type="button" onClick={()=>{setEditing(!directory);setSelectedId(r.id)}}>{directory?"Ver ficha":"Editar →"}</button></span>
  </article>)}</div>
  {matches.length===0&&<div className="panel"><p>No hay instalaciones autorizadas que coincidan.</p></div>}
  {matches.length>18&&<div className="directoryPager"><button className="directoryFilter" type="button" disabled={!page} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>{page+1} / {Math.ceil(matches.length/18)}</span><button className="directoryFilter" type="button" disabled={(page+1)*18>=matches.length} onClick={()=>setPage(p=>p+1)}>Siguiente</button></div>}
 </section>;
}
