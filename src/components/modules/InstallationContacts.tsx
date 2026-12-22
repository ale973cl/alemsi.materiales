"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import ActionFeedbackForm from "@/components/ActionFeedbackForm";
import {ContactFields,type ResponsibleContact} from "./ClientContactFields";
import {saveInstallationResponsibleContact} from "@/app/installation-actions";
type ContactRow={id:string;name:string;client:string;clientId:string;contract:string;address?:string|null;commune?:string|null;region?:string|null;contact?:ResponsibleContact|null};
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
.installationDirectoryGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.installationDirectory button.installationDirectoryCard{min-width:0;width:100%;min-height:115px;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:7px;text-align:left;padding:13px 14px;border-radius:12px!important;background:white!important;color:#173650!important;border:1px solid #c8dce6!important;box-shadow:none!important;text-shadow:none!important;transition:background .15s,border-color .15s}
.installationDirectory button.installationDirectoryCard:hover,.installationDirectory button.installationDirectoryCard:focus-visible{border-color:#288f91!important;background:#f5fcfb!important;outline:0}
.installationDirectory .directoryCardHead{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%}
.installationDirectory .directoryCardHead strong{font-size:15px;line-height:1.25;overflow-wrap:anywhere;color:#0c3651;font-weight:800}
.installationDirectory .directoryCardHead i{font-style:normal;color:#28878e;font-size:19px;line-height:1}
.installationDirectory .directoryClientName{font-size:11px;font-weight:600;line-height:1.35;color:#48687c;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.installationDirectory .directoryLocation{font-size:12px;font-weight:600;line-height:1.3;color:#657c87}
.installationDirectory .directoryStatus{margin-top:auto;font-size:11px;line-height:1.15;font-weight:800;border-radius:999px;padding:5px 8px;color:#135f4e;background:#e4f4ef}
.installationDirectory .directoryStatus.pending{color:#865b21;background:#fff2dc}
.installationDirectory .directoryPager{display:flex;align-items:center;justify-content:center;gap:12px;margin:18px 0 2px;font-size:13px}
@media(max-width:850px){.installationDirectoryGrid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:520px){.installationDirectoryGrid{grid-template-columns:1fr;gap:8px}.installationDirectory button.installationDirectoryCard{min-height:100px;padding:11px 12px}.installationDirectory .directoryControls{margin-bottom:12px}}
`;
export default function InstallationContacts({rows,initialId,initialClient,directory=false,canEdit=true}:{rows:ContactRow[];initialId?:string;initialClient?:string;directory?:boolean;canEdit?:boolean}){
 const [query,setQuery]=useState(""),[selectedId,setSelectedId]=useState(initialId||""),[client,setClient]=useState(initialClient||"");
 const [page,setPage]=useState(0),[editing,setEditing]=useState(!directory),[filter,setFilter]=useState<"all"|"pending"|"registered">("all"),router=useRouter();
 const selected=rows.find(r=>r.id===selectedId);
 const terms=normalized(query).split(/\s+/).filter(Boolean);
 const hasContact=(r:ContactRow)=>Boolean(r.contact?.name||r.contact?.phone||r.contact?.email);const filtered=rows.filter(r=>(!client||r.clientId===client)&&terms.every(t=>normalized([r.client,r.name,r.contract,r.address,r.commune,r.region].filter(Boolean).join(" ")).includes(t)));const matches=filtered.filter(r=>filter==="all"||(filter==="registered"?hasContact(r):!hasContact(r)));
 if(selected)return <section className="panel installationDirectory" style={{padding:18,margin:0}}><style>{directoryCss}</style>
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
 return <section className="installationDirectory">
  <style>{directoryCss}</style>
  <div className="directoryControls">
   <label className="directorySearch">Buscar cliente, instalación, comuna o dirección<input type="search" placeholder="Ej. Fiscalía Loncoche" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
   <div className="directorySummary"><span role="status"><strong>{matches.length}</strong> instalaciones {query.trim()?"encontradas":"disponibles"}</span>{client&&<button className="directoryFilter" type="button" onClick={()=>{setClient("");setPage(0)}}>Ver todos los clientes</button>}</div>
   <div className="directoryFilters" aria-label="Filtrar estado de contacto">
    {([["all","Todas"],["pending","Sin contacto"],["registered","Con contacto"]] as const).map(([id,label])=><button key={id} type="button" className="directoryFilter" aria-pressed={filter===id} onClick={()=>{setFilter(id);setPage(0)}}>{label} ({id==="all"?filtered.length:filtered.filter(r=>id==="registered"?hasContact(r):!hasContact(r)).length})</button>)}
   </div>
  </div>
  <div className="installationDirectoryGrid">{matches.slice(page*18,page*18+18).map(r=><button type="button" className="installationDirectoryCard" key={r.id} onClick={()=>{setEditing(!directory);setSelectedId(r.id)}}>
   <span className="directoryCardHead"><strong>{r.name}</strong><i aria-hidden="true">→</i></span>
   <span className="directoryClientName">{r.client||r.contract}</span>
   <span className="directoryLocation">{[r.commune,r.region].filter(Boolean).join(" · ")||"Ubicación pendiente"}</span>
   <span className={"directoryStatus"+(hasContact(r)?"":" pending")}>{r.contact?.name|| (hasContact(r)?"Contacto registrado":"Contacto pendiente")}</span>
  </button>)}</div>
  {matches.length===0&&<div className="panel"><p>No hay instalaciones autorizadas que coincidan.</p></div>}
  {matches.length>18&&<div className="directoryPager"><button className="directoryFilter" type="button" disabled={!page} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>{page+1} / {Math.ceil(matches.length/18)}</span><button className="directoryFilter" type="button" disabled={(page+1)*18>=matches.length} onClick={()=>setPage(p=>p+1)}>Siguiente</button></div>}
 </section>;
}
