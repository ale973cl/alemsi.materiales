"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {confirmRoutePrepared,startDeliveryRoute,updateDeliveryRouteOrder} from "@/app/route-actions";
import {deliveryGuideAvailable} from "@/lib/campaign-dispatch-balance";
import DispatchContextSearch from "./DispatchContextSearch";
import {defaultOpenRoute,isDeliverableStop,stopBuckets,workRoutes} from "@/lib/route-priority";
import {campaignIdForDispatch,matchesDispatchContext,type DispatchTag,type DispatchContextRecord} from "@/lib/dispatch-search";

export type DeliveryRoute={id:string;route_name:string;planned_date:string;status:string;preparation_assignee_id:string;delivery_assignee_id:string;created_at:string;prepared_at?:string|null;prepared_by?:string|null;preparation_assignee?:any;delivery_assignee?:any;delivery_route_dispatches?:any[]};
const person=(value:any)=>Array.isArray(value)?value[0]:value;
const inst=(d:any)=>Array.isArray(d?.installations)?d.installations[0]:d?.installations;
const routeLinks=(r:DeliveryRoute)=>[...(r.delivery_route_dispatches||[])].sort((a,b)=>Number(a.delivery_order)-Number(b.delivery_order));
const routeCampaign=(r:DeliveryRoute)=>{for(const x of routeLinks(r)){const o=String(x.dispatches?.observations||"");if(o.includes("CAMPAÑA:")){const parts=o.split(" · ");if(parts[1])return parts[1];}}return "Campaña no identificada"};
const clean=(value:any)=>String(value||"").trim();
const navigationAddress=(x:any)=>{const i=inst(x.dispatches)||{};const street=clean(i.address);if(!street)return "";const locality=clean(i.commune)||clean(i.city);return [street,locality,clean(i.region),"Chile"].filter(Boolean).join(", ")};
const displayAddress=(x:any)=>navigationAddress(x)||"Dirección pendiente";
const routeBatches=(r:DeliveryRoute)=>{const valid=routeLinks(r).filter(x=>Boolean(navigationAddress(x)));const batches:any[][]=[];for(let i=0;i<valid.length;i+=9)batches.push(valid.slice(i,i+9));return batches};
const mapsUrl=(batch:any[])=>{const pts=batch.map(navigationAddress).filter(Boolean);if(!pts.length)return "";const q=new URLSearchParams({api:"1",travelmode:"driving",dir_action:"navigate",destination:pts[pts.length-1]});if(pts.length>1)q.set("waypoints",pts.slice(0,-1).join("|"));return `https://www.google.com/maps/dir/?${q.toString()}`};

const FOCUS_KEY="alemsi.entregas.rutaActiva";
const readFocus=()=>{try{return window.sessionStorage.getItem(FOCUS_KEY)}catch{return null}};
const writeFocus=(id:string)=>{try{window.sessionStorage.setItem(FOCUS_KEY,id)}catch{}};

export default function DeliveryRoutesModule({currentUser,role,statusFilter,reloadSignal=0,onPrepared,onRegisterDelivery,onCompletePending}:{currentUser:{id:string;full_name?:string|null};role:string;statusFilter?:string[];reloadSignal?:number;onPrepared?:()=>void;onRegisterDelivery?:(dispatch:any)=>void;onCompletePending?:(dispatch:any)=>void}){
 const router=useRouter();
 const [routes,setRoutes]=useState<DeliveryRoute[]>([]),[loading,setLoading]=useState(true),[message,setMessage]=useState("");
 const [tags,setTags]=useState<DispatchTag[]>([]),[query,setQuery]=useState("");
 const [prepConfirmation,setPrepConfirmation]=useState<string|null>(null),[prepReviewed,setPrepReviewed]=useState(false),[preparingRoute,setPreparingRoute]=useState(false),[prepError,setPrepError]=useState("");
 const prepInFlight=useRef(false);
 const [editing,setEditing]=useState<string>(""),[draft,setDraft]=useState<any[]>([]),[reason,setReason]=useState("");
 const upper=["Admin Total","Gerencia","Admin","Bodega"].includes(role);
 const [focus,setFocus]=useState<string|null>(null),[open,setOpen]=useState<string|null>(null),[lastDone,setLastDone]=useState<{route:string;name:string;number:number}|null>(null);
 // El aviso «Entrega registrada» solo se muestra después de confirmar; al abrir el formulario se guarda aquí.
 const startedRef=useRef<{route:string;name:string;number:number}|null>(null);
 const cardRefs=useRef<Record<string,HTMLElement|null>>({});
 // Recarga silenciosa: la lista no se vacía ni se desmonta, así no se pierde la posición en pantalla.
 const loadRoutes=async(silent=false)=>{if(!silent)setLoading(true);try{const r=await fetch("/api/delivery-routes",{cache:"no-store"});const b=await r.json();if(!r.ok)throw new Error(b.error||"No se pudieron cargar las rutas");setRoutes(b.routes||[]);return (b.routes||[]) as DeliveryRoute[]}catch(e:any){setMessage(e.message);return null}finally{if(!silent)setLoading(false)}};
 useEffect(()=>{const f=readFocus();setFocus(f);void loadRoutes().then(list=>{if(list)setOpen(defaultOpenRoute(list,f))})},[]);
 useEffect(()=>{if(!reloadSignal)return;if(startedRef.current){setLastDone(startedRef.current);startedRef.current=null}void loadRoutes(true).then(list=>{if(!list)return;const keep=defaultOpenRoute(list,focus);setOpen(keep);if(keep)window.requestAnimationFrame(()=>cardRefs.current[keep]?.scrollIntoView({block:"start",behavior:"smooth"}))})},[reloadSignal]);
 const startDelivery=(r:DeliveryRoute,x:any,number:number)=>{writeFocus(r.id);setFocus(r.id);setOpen(r.id);setLastDone(null);startedRef.current={route:r.id,name:inst(x.dispatches)?.name||"Instalación",number};onRegisterDelivery?.(x.dispatches)};
 const closePrepConfirmation=()=>{setPrepConfirmation(null);setPrepReviewed(false);setPrepError("");};
 const saveRoutePreparation=async(route:DeliveryRoute)=>{
  if(prepInFlight.current||!prepReviewed||prepConfirmation!==route.id)return;
  prepInFlight.current=true;setPreparingRoute(true);setPrepError("");setMessage("");
  try{
   await confirmRoutePrepared(route.id);
   closePrepConfirmation();
   const updated=await loadRoutes(true);
   setMessage(updated?`Ruta ${route.route_name} marcada como preparada. Todavía no registra salida.`:`Preparación guardada para ${route.route_name}, pero no se pudo actualizar el listado. Recarga antes de repetir.`);
   router.refresh();onPrepared?.();
  }catch{setPrepError("No se pudo confirmar la preparación. Revisa el estado de la ruta antes de volver a confirmar.");}
  finally{prepInFlight.current=false;setPreparingRoute(false);}
 };
 let visible=(statusFilter?.length?routes.filter(r=>statusFilter.includes(r.status)):routes).filter(r=>upper||r.preparation_assignee_id===currentUser.id||r.delivery_assignee_id===currentUser.id).sort((a,b)=>String(a.planned_date).localeCompare(String(b.planned_date))||String(a.created_at).localeCompare(String(b.created_at)));
 const contexts=(r:DeliveryRoute):DispatchContextRecord[]=>routeLinks(r).map(x=>{const d=x.dispatches||{},i=inst(d)||{},c=person(i.contracts)||{},cl=person(c.clients)||{},cid=campaignIdForDispatch(d),ca=person(d.campaigns);let name=ca?.label||cid;try{name=JSON.parse(name).name||name}catch{}const tag=(kind:DispatchTag["kind"],id:any,label:any,detail?:string):DispatchTag[]=>id&&label?[{kind,id:String(id),label:String(label),detail}]:[];return {text:[r.route_name,d.internal_number,d.guide_number,i.name,i.address,cl.legal_name].join(" "),tags:[...tag("route",r.id,r.route_name),...tag("campaign",cid,name),...tag("client",cl.id,cl.legal_name),...tag("contract",c.id,c.name,cl.legal_name),...tag("installation",i.id,i.name,cl.legal_name),...tag("guide",d.id,d.internal_number||d.guide_number,i.name)]}});
 const records=visible.flatMap(contexts);
 visible=workRoutes(visible.filter(r=>!tags.length&&!query||contexts(r).some(c=>matchesDispatchContext(c,tags,query))),focus);
 const assignedInStage=(route:DeliveryRoute)=>(route.status==="Asignada"?route.preparation_assignee_id:route.delivery_assignee_id)===currentUser.id;
 visible=[...visible.filter(assignedInStage),...visible.filter(route=>!assignedInStage(route))];
 const move=(i:number,d:number)=>setDraft(old=>{const next=[...old],t=i+d;if(t<0||t>=next.length)return old;[next[i],next[t]]=[next[t],next[i]];return next});
 return <section style={{margin:"12px 0 16px",border:"1px solid #c8dce8",borderRadius:14,overflow:"hidden",background:"#fff"}}>
  <div style={{padding:"12px 14px",background:"#f5fafb",borderBottom:"1px solid #dce8ef"}}><h3 style={{margin:"0 0 4px"}}>{upper?"Seguimiento de rutas":"Mis tareas de ruta"}</h3><small>Se muestran las rutas autorizadas para tu perfil. Una ruta preparada queda pendiente de salida hasta que la inicie quien entrega.</small></div>
  <DispatchContextSearch records={records} tags={tags} query={query} onTags={setTags} onQuery={setQuery} placeholder="Ruta, campaña, cliente, instalación o guía"/>
  {message&&<div className="notice" role="status" style={{margin:12}}>{message}</div>}
  <div style={{display:"grid",gap:10,padding:12}}>{loading?<div className="empty"><b>Cargando rutas…</b></div>:visible.map((r,index)=>{const links=routeLinks(r),prep=person(r.preparation_assignee),del=person(r.delivery_assignee);const canAdjust=upper||r.preparation_assignee_id===currentUser.id;const prepTask=r.preparation_assignee_id===currentUser.id;const deliveryTask=r.delivery_assignee_id===currentUser.id;const batches=routeBatches(r);const pendingAddress=links.filter(x=>!navigationAddress(x)).length;const {pending,registered,total}=stopBuckets(r);const next=pending.find(p=>isDeliverableStop(p.stop));const isOpen=open===r.id;const active=["En tránsito","Parcialmente entregada"].includes(r.status);return <article key={r.id} ref={el=>{cardRefs.current[r.id]=el}} style={{border:isOpen?"2px solid #5daea2":"1px solid #c8dce8",borderRadius:12,padding:12,scrollMarginTop:12}}>
 <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"start",flexWrap:"wrap"}}>
  <button type="button" onClick={()=>setOpen(isOpen?null:r.id)} aria-expanded={isOpen} style={{all:"unset",cursor:"pointer",flex:"1 1 260px"}}>
   {index===0&&assignedInStage(r)&&active&&<span style={{display:"inline-block",fontSize:11,fontWeight:800,color:"#0b526f",marginBottom:4}}>EN ENTREGA AHORA</span>}{index===0&&assignedInStage(r)&&!active&&<span style={{display:"inline-block",fontSize:11,fontWeight:800,color:"#0b526f",marginBottom:4}}>PRÓXIMA RUTA</span>}<br/>
   <b style={{fontSize:16}}>{isOpen?"▾":"▸"} {r.route_name}</b><br/>
   <small><b>{pending.length} por entregar</b> de {total}{registered?` · ${registered} ya registrada${registered===1?"":"s"}`:""} · {r.planned_date} · {r.status==="Preparada"?"Pendiente de salida":r.status}</small><br/><span style={{display:"inline-flex",alignItems:"baseline",flexWrap:"wrap",gap:"3px 7px",marginTop:6,padding:"4px 8px",borderRadius:8,fontSize:14,fontWeight:800,border:assignedInStage(r)?"1px solid #8fc8a7":"1px solid #e0bc70",background:assignedInStage(r)?"#e8f6ed":"#fff3d6",color:assignedInStage(r)?"#145233":"#654007"}}><span>{r.status==="Asignada"?"Responsable de preparación:":"Responsable de entrega:"} {(r.status==="Asignada"?prep:del)?.full_name||"Sin asignar"}</span><span>· {assignedInStage(r)?"A tu cargo":"Solo consulta"}</span></span>
  </button>
  <div style={{display:"flex",gap:7,flexWrap:"wrap"}}><button type="button" onClick={()=>setOpen(isOpen?null:r.id)}>{isOpen?"Ocultar paradas":"Ver paradas"}</button>{r.status==="Asignada"&&prepTask&&<button type="button" disabled={preparingRoute} aria-expanded={prepConfirmation===r.id} aria-controls={prepConfirmation===r.id?`prep-confirm-${r.id}`:undefined} onClick={()=>{setPrepConfirmation(r.id);setPrepReviewed(false);setPrepError("");}}>Marcar preparada</button>}{r.status==="Preparada"&&deliveryTask&&<button onClick={async()=>{try{writeFocus(r.id);setFocus(r.id);await startDeliveryRoute(r.id);await loadRoutes(true);setOpen(r.id);router.refresh()}catch(e:any){setMessage(e.message)}}}>Iniciar ruta</button>}</div>
 </div>
 {prepConfirmation===r.id&&r.status==="Asignada"&&prepTask&&<section id={`prep-confirm-${r.id}`} aria-label={`Confirmar preparación de ${r.route_name}`} className="note" style={{marginTop:10,padding:12}}>
  <strong>Confirmar preparación de «{r.route_name}»</strong>
  <p>Esto habilita la siguiente etapa. No registra una salida de bodega.</p>
  <label style={{display:"flex",alignItems:"center",gap:8}}><input type="checkbox" disabled={preparingRoute} checked={prepReviewed} onChange={e=>setPrepReviewed(e.target.checked)}/>Revisé físicamente los materiales y las cantidades de esta ruta.</label>
  <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}><button type="button" className="secondary" disabled={preparingRoute} onClick={closePrepConfirmation}>Cancelar</button><button type="button" disabled={!prepReviewed||preparingRoute} onClick={()=>void saveRoutePreparation(r)}>{preparingRoute?"Confirmando…":"Confirmar preparación"}</button></div>
  {prepError&&<p role="alert">{prepError}</p>}
 </section>}
 {isOpen&&<>
 {lastDone?.route===r.id&&<div className="notice" role="status" style={{marginTop:10}}>Entrega registrada: parada {lastDone.number}, {lastDone.name}. {pending.length?`Quedan ${pending.length} por entregar en esta ruta.`:"No quedan paradas por entregar en esta ruta."} El comprobante se envía en segundo plano.</div>}
 <div style={{marginTop:8,display:"flex",gap:7,flexWrap:"wrap",alignItems:"center"}}><small>Campaña: <b>{routeCampaign(r)}</b> · Prepara: <b>{prep?.full_name||"—"}</b> · Entrega: <b>{del?.full_name||"—"}</b></small>{r.status==="Asignada"&&<Link className="btn" href={`/rutas/${r.id}/consolidado`} target="_blank">Ver consolidado de preparación</Link>}{batches.map((batch,batchIndex)=>{const map=mapsUrl(batch);return map?<a key={batchIndex} className="btn" href={map} target="_blank" rel="noreferrer">{batches.length===1?"Abrir ruta en Google Maps":`Google Maps · Parte ${batchIndex+1}/${batches.length}`}</a>:null})}{canAdjust&&["Asignada","Preparada"].includes(r.status)&&<button onClick={()=>{setEditing(editing===r.id?"":r.id);setDraft(links);setReason("")}}>Adaptar orden</button>}</div>
 {pendingAddress>0&&<small style={{fontWeight:700}}>Dirección pendiente: {pendingAddress} instalación{pendingAddress===1?"":"es"} excluida{pendingAddress===1?"":"s"} de Maps.</small>}
 {(r.status==="Asignada"&&prepTask||deliveryTask)&&<div style={{marginTop:6,fontWeight:700,color:"#0b526f"}}>{r.status==="Asignada"&&prepTask?(deliveryTask?"Tu tarea: preparar y entregar":"Tu tarea: preparar ruta"):"Tu tarea: entregar ruta"}</div>}
  {!deliveryTask&&r.status!=="Asignada"&&pending.length>0&&<p className="note" style={{marginTop:8}}>Solo consulta. {del?.full_name?`El registro de entregas corresponde a ${del.full_name}.`:"El registro corresponde a la persona asignada a entregar."}</p>}
  {deliveryTask&&r.status==="Preparada"&&<p className="note" style={{marginTop:8}}>Pendiente de salida. Inicia la ruta cuando salga de bodega para habilitar el registro por parada.</p>}
 {editing===r.id&&<div style={{marginTop:12,padding:12,background:"#f8fbfc",borderRadius:10,border:"1px solid #dce8ef"}}><b>Adaptación de orden</b>{draft.map((x:any,i)=><div key={x.id} style={{display:"grid",gridTemplateColumns:"30px 1fr auto",gap:8,alignItems:"center",padding:"7px 0",borderBottom:"1px solid #e5eef2"}}><b>{i+1}</b><span>{inst(x.dispatches)?.name||"Instalación"}</span><span style={{display:"flex",gap:4}}><button disabled={i===0} onClick={()=>move(i,-1)}>↑</button><button disabled={i===draft.length-1} onClick={()=>move(i,1)}>↓</button></span></div>)}<textarea value={reason} onChange={e=>setReason(e.target.value)} placeholder="Justificación obligatoria de la adaptación" style={{width:"100%",marginTop:10,minHeight:70}}/><div style={{display:"flex",justifyContent:"flex-end",gap:8,marginTop:8}}><button onClick={()=>setEditing("")}>Cancelar</button><button onClick={async()=>{try{await updateDeliveryRouteOrder(r.id,draft.map((x:any)=>String(x.dispatch_id)),reason);setEditing("");setMessage("Orden de ruta actualizado y justificado.");await loadRoutes(true);router.refresh()}catch(e:any){setMessage(e.message)}}}>Guardar adaptación</button></div></div>}
 {deliveryTask&&active&&next&&<div style={{marginTop:12,border:"1px solid #8ac5c3",background:"#effaf7",borderRadius:10,padding:12}}>
  <small style={{fontWeight:800,color:"#07594f"}}>SIGUIENTE ENTREGA · PARADA {next.number} DE {total}</small>
  <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}>
   <div><b>{inst(next.stop.dispatches)?.name||"Instalación"}</b><br/><small>{displayAddress(next.stop)}</small></div>
   {onRegisterDelivery&&<button type="button" onClick={()=>startDelivery(r,next.stop,next.number)}>Registrar esta entrega</button>}
  </div>
 </div>}
 <div style={{display:"grid",gap:0,marginTop:8}}>{pending.filter(p=>p!==next).map(({stop:x,number})=>{const d:any=x.dispatches,irow=inst(d)||{};return <div key={x.id} style={{display:"grid",gridTemplateColumns:"34px minmax(180px,1fr) auto",gap:8,alignItems:"center",padding:"8px 0",borderBottom:"1px solid #e7eff3"}}><b>{number}</b><span><b>{irow.name||"Instalación"}</b><br/><small>{displayAddress(x)} · {r.status==="Preparada"&&d?.status==="En preparación"?"Pendiente de salida":d?.status||""}</small></span><span style={{display:"flex",gap:6,flexWrap:"wrap"}}>{deliveryGuideAvailable(d||{},[r])?<Link className="btn" href={`/despachos/${d?.id}/guia`} target="_blank">Ver guía</Link>:<small>Guía pendiente de preparación validada</small>}{onRegisterDelivery&&deliveryTask&&isDeliverableStop(x)&&<button onClick={()=>startDelivery(r,x,number)}>Registrar entrega</button>}</span></div>})}</div>
 {registered>0&&<small style={{display:"block",marginTop:8}}>{registered} parada{registered===1?" ya registrada salió":"s ya registradas salieron"} de esta lista: están en Entregadas y, si quedó saldo, en Pendientes material.</small>}
 </>}
 </article>})}{!loading&&!visible.length&&<div className="empty"><b>{tags.length||query?"Sin rutas coincidentes":upper?"Sin entregas pendientes en esta etapa":"Sin tareas de ruta asignadas"}</b><span>{tags.length||query?"Modifica la búsqueda.":upper?"Las rutas con paradas por entregar aparecerán aquí; lo ya registrado está en Entregadas.":"Cuando te designen una ruta para preparar o entregar, aparecerá aquí."}</span></div>}</div>
 </section>;
}
