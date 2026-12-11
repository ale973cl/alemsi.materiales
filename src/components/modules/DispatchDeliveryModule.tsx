"use client";
import {OperationalBack} from "@/components/OperationalBack";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect,useId,useMemo,useRef,useState,useTransition} from "react";
import {createDispatchV1,decideManualDispatchBudget,listManualDispatchBudget,transitionDispatchV1} from "@/app/actions";
import {deliveryGuideAvailable} from "@/lib/campaign-dispatch-balance";
import {createCampaignDispatch,createComplementaryDispatch,regularizeDispatchPending} from "@/app/dispatch-actions";
import {createDeliveryRoute} from "@/app/route-actions";
import type {MaterialCatalogRow} from "./MaterialsCatalogModule";
import type {ClientInstallationGroup} from "./ClientInstallationsModule";
import DeliveryRegistrationModal from "./DeliveryRegistrationModal";
import VehicleCustodyPanel from "./VehicleCustodyPanel";
import PreparationBeforeGuideModal from "./PreparationBeforeGuideModal";
import DeliveryRoutesModule from "./DeliveryRoutesModule";
import {printPreparationConsolidated} from "@/lib/print-batch-consolidated";
import {formatInternalGuideNumber} from "@/lib/guide-number";
import {matchesDispatchContext,campaignIdForDispatch,normalizeDispatchText,type DispatchTag,type DispatchContextRecord} from "@/lib/dispatch-search";
import DispatchContextSearch from "./DispatchContextSearch";

type DispatchLine={id:string;material_id:string;required_qty:number|string;delivered_qty:number|string;pending_qty:number|string;materials?:{id:string;family?:string;name:string;supplier_code?:string;presentation?:string;unit?:string}};
type Dispatch={id:string;delivery_route_dispatches?:{delivery_routes?:{status:string}|null}[];campaign_id?:string|null;guide_number?:string;internal_number?:string;status:string;observations?:string;parent_dispatch_id?:string|null;recipient_name?:string;recipient_email?:string;recipient_phone?:string;recipient_rut?:string;recipient_role?:string;recipient_signature?:string;created_at:string;delivered_at?:string;installations?:any;dispatch_lines:DispatchLine[];complementary_dispatches?:{id:string;status:string;internal_number?:string;guide_number?:string}[]};
type Suggestion={survey_id:string;campaign_id:string;campaign_name:string;delivery_period:string;installation_id:string;installation_name:string;address:string;client_id:string;client_name:string;contract_id:string;contract_name:string;confirmed_at:string;total_pending:number;allocatable:number;needs_supply:boolean;lines:{material_id:string;name:string;unit:string;pending:number;available:number;can_allocate:number}[]};
type RouteUser={id:string;full_name?:string|null;email?:string|null;role:string;active:boolean};

const n=(value:unknown)=>Number(value||0);
const normalize=(v:unknown)=>String(v||"").toLocaleLowerCase("es-CL");
const location=(d:Dispatch)=>d.installations||{};
const contract=(d:Dispatch)=>location(d).contracts||{};
const client=(d:Dispatch)=>contract(d).clients||{};
const locality=(site?:{commune?:string|null;city?:string|null})=>String(site?.commune||"").trim()||String(site?.city||"").trim();
const communesOf=(sites:{commune?:string|null;city?:string|null}[])=>{
 const distinct=new Map<string,string>();
 for(const site of sites){const label=locality(site);if(label)distinct.set(normalizeDispatchText(label),label);}
 return [...distinct].map(([id,label])=>({kind:"city" as const,id,label})).sort((a,b)=>a.label.localeCompare(b.label,"es-CL"));
};
const guideName=(d:Dispatch)=>formatInternalGuideNumber(d.internal_number||d.guide_number);
const hasRoute=(d:Dispatch)=>(d.delivery_route_dispatches||[]).some(x=>x.delivery_routes?.status!=="Anulada");
const stageForStatus=(status:string)=>["Borrador","Pendiente"].includes(status)?"Guías pendientes":["En preparación","Listo para despacho"].includes(status)?"Designar ruta":status==="En tránsito"?"En tránsito":["Entregado conforme","Entrega con observaciones","Entrega parcial regularizada"].includes(status)?"Entregadas":["Entrega parcial","Rechazado/No entregado"].includes(status)?"Pendientes material":"Otros";

export default function DispatchDeliveryModule({dispatches,campaigns,clients,materials,role,users,currentUser}:{dispatches:Dispatch[];campaigns:any[];clients:ClientInstallationGroup[];materials:MaterialCatalogRow[];role:string;users:RouteUser[];currentUser:{id:string;full_name?:string|null}}){
 const router=useRouter();
 const [budgetInboxRefresh,setBudgetInboxRefresh]=useState(0);
 const canOperate=["Admin Total","Admin","Bodega"].includes(role);
 const canAssignRoutes=["Admin Total","Gerencia","Admin","Bodega"].includes(role);
 const canDeliver=canOperate||role==="Supervisora";
 const canArchive=["Admin Total","Gerencia","Admin","Finanzas","Bodega"].includes(role);
 const stages=(canAssignRoutes?["Guías pendientes","Designar ruta","Preparar","En tránsito","Entregadas","Pendientes material"]:["Preparar","En tránsito","Entregadas","Pendientes material"]);
 const [preparing,setPreparing]=useState<Suggestion|null>(null);const [active,setActive]=useState(stages[0]),[showNew,setShowNew]=useState(false),[delivery,setDelivery]=useState<Dispatch|null>(null),[complement,setComplement]=useState<Dispatch|null>(null),[regularize,setRegularize]=useState<Dispatch|null>(null),[notice,setNotice]=useState("");
 const [tags,setTags]=useState<DispatchTag[]>([]),[searchQuery,setSearchQuery]=useState("");
 const campaignLabel=(id:string)=>{const c=campaigns.find(c=>c.id===id);if(!c)return id;try{return JSON.parse(c.label).name||c.label}catch{return c.label}};
 useEffect(()=>{const id=new URLSearchParams(window.location.search).get("campana");if(id)setTags([{kind:"campaign",id,label:campaignLabel(id)}]);},[]);
 const changeStage=(name:string)=>{setActive(name);setTags([]);setSearchQuery("");};
 const facet=(kind:DispatchTag["kind"],id:string|undefined|null,label:string|undefined|null,detail?:string):DispatchTag[]=>id&&label?[{kind,id,label,detail}]:[];
 const dispatchContext=(d:Dispatch):DispatchContextRecord=>{const i=location(d),c=contract(d),cl=client(d),cid=campaignIdForDispatch(d);return {text:[d.guide_number,d.internal_number,i.name,i.address,i.city,i.commune,cl.legal_name,c.name].join(" "),tags:[...facet("campaign",cid,cid?campaignLabel(cid):""),...facet("client",cl.id,cl.legal_name),...facet("contract",c.id,c.name,cl.legal_name),...facet("installation",i.id,i.name,[cl.legal_name,c.name].filter(Boolean).join(" · ")),...facet("region",i.region,i.region),...communesOf([i]),...facet("guide",d.id,guideName(d),[cl.legal_name,i.name].filter(Boolean).join(" · "))]}};
 const [suggestions,setSuggestions]=useState<Suggestion[]>([]),[loadingSuggestions,setLoadingSuggestions]=useState(true),[generating,setGenerating]=useState(""),[batchSelected,setBatchSelected]=useState<string[]>([]),[batchOpen,setBatchOpen]=useState(false),[batchBusy,setBatchBusy]=useState(false);
 type ArchiveGuide={id:string;number:string;delivered_at:string|null;installation:string;contract:string;client:string;campaign_id:string|null;client_id:string;contract_id:string;installation_id:string;region:string};
 const [archiveMonth,setArchiveMonth]=useState(""),[archiveSelected,setArchiveSelected]=useState<string[]>([]),[archiveGuides,setArchiveGuides]=useState<ArchiveGuide[]>([]),[archiveLoading,setArchiveLoading]=useState(false),[archiveError,setArchiveError]=useState("");
 const [selected,setSelected]=useState<string[]>([]),[routeOpen,setRouteOpen]=useState(false),[nextGuideIds,setNextGuideIds]=useState<string[]>([]);
 const activeComplement=(d:Dispatch)=>(d.complementary_dispatches||[]).find(child=>child.status!=="Anulado");
 const remainsPending=(d:Dispatch)=>{return stageForStatus(d.status)==="Pendientes material"};
 const stageRows=dispatches.filter(d=>active==="Pendientes material"?remainsPending(d):stageForStatus(d.status)===active&&(active!=="Designar ruta"||!hasRoute(d)));
 const rows=stageRows.filter(d=>matchesDispatchContext(dispatchContext(d),tags,searchQuery));
 const preparationRows=useMemo(()=>dispatches.filter(d=>stageForStatus(d.status)==="Designar ruta"&&!hasRoute(d)),[dispatches]);
 // The transition already succeeded on the server; refresh may still
 // be returning the updated rows. Never claim the new stage is empty.
 const awaitingRouteRows=nextGuideIds.filter(id=>!preparationRows.some(d=>d.id===id));
 const refreshingRouteRows=active==="Designar ruta"&&awaitingRouteRows.length>0;
 const selectedDispatches=selected.map(id=>preparationRows.find(d=>d.id===id)).filter(Boolean) as Dispatch[];
 const loadSuggestions=async()=>{setLoadingSuggestions(true);try{const r=await fetch("/api/dispatch/suggestions",{cache:"no-store"});const b=await r.json();if(!r.ok)throw new Error(b.error||"No se pudieron cargar las guías sugeridas");setSuggestions(b.suggestions||[])}catch(e:any){setNotice(e.message)}finally{setLoadingSuggestions(false)}};
 useEffect(()=>{void loadSuggestions()},[]);
 useEffect(()=>{setSelected([])},[active]);
 const doTransition=async(d:Dispatch,status:string)=>{const reason=["Anulado","Rechazado/No entregado"].includes(status)?prompt("Motivo obligatorio:")||"":"";if(["Anulado","Rechazado/No entregado"].includes(status)&&!reason)return;try{await transitionDispatchV1(d.id,status,reason);setNotice(`Despacho actualizado a ${status}.`);router.refresh();await loadSuggestions()}catch(e:any){alert(e.message)}};
 const generateSuggestion=async(s:Suggestion,preparedLines:{material_id:string;quantity:number}[])=>{setGenerating(s.survey_id);try{const r=await createCampaignDispatch({surveyId:s.survey_id,preparedLines});await transitionDispatchV1(r.id,"En preparación","");setPreparing(null);setNextGuideIds([r.id]);changeStage("Designar ruta");setNotice(r.partial?`Preparación registrada y guía generada. Quedan ${r.pendingUnits} unidades sin cubrir.`:"Preparación confirmada. Guía generada para asignación de ruta.");router.refresh();await loadSuggestions()}catch(e:any){setNotice(e.message)}finally{setGenerating("")}};
 const batchRows=batchSelected.map(id=>suggestions.find(s=>s.survey_id===id)).filter(Boolean) as Suggestion[];
 const generateBatch=async(lines:Record<string,{material_id:string;quantity:number}[]>,differenceNote:string)=>{const eligible=batchRows.filter(s=>(lines[s.survey_id]||[]).some(l=>l.quantity>0));if(!eligible.length){setNotice("La tanda no tiene materiales preparados; no se pueden generar guías vacías.");return}setBatchBusy(true);const stamp=new Date().toISOString(),batchId=`TANDA-${stamp.replace(/\D/g,"").slice(0,14)}`;const createdIds:string[]=[];try{for(const s of eligible){const batch={id:batchId,createdAt:stamp,client:s.client_name,campaign:s.campaign_name,installations:eligible.filter(row=>row.client_id===s.client_id&&row.campaign_id===s.campaign_id).map(row=>row.installation_name),differenceNote:differenceNote.trim()};const r=await createCampaignDispatch({surveyId:s.survey_id,preparedLines:lines[s.survey_id]||[],batch});await transitionDispatchV1(r.id,"En preparación","");createdIds.push(r.id)}setNextGuideIds(createdIds);setNotice(`Tanda ${batchId} registrada: ${eligible.length} instalaciones con materiales preparados y guías generadas. ${batchRows.length-eligible.length} instalaciones sin material quedan pendientes.`);setBatchSelected([]);setBatchOpen(false);changeStage("Designar ruta");router.refresh();await loadSuggestions()}catch(e:any){setNotice(`Tanda ${batchId}: ${e.message}. Las instalaciones ya registradas conservan su guía y las demás quedan pendientes.`);router.refresh();await loadSuggestions()}finally{setBatchBusy(false)}};
 const installationById=new Map(clients.flatMap(c=>(c.contracts||[]).flatMap(k=>(k.installations||[]).map(i=>[i.id,i] as const))));
 const suggestionContext=(s:Suggestion):DispatchContextRecord=>{const i=installationById.get(s.installation_id);return {text:[s.client_name,s.contract_name,s.installation_name,s.campaign_name,s.address,i?.city,i?.commune].join(" "),tags:[...facet("campaign",s.campaign_id,s.campaign_name),...facet("client",s.client_id,s.client_name),...facet("contract",s.contract_id,s.contract_name,s.client_name),...facet("installation",s.installation_id,s.installation_name,s.client_name+" · "+s.contract_name),...facet("region",i?.region,i?.region),...communesOf(i?[i]:[])]};};
 const suggestionRows=suggestions.filter(s=>matchesDispatchContext(suggestionContext(s),tags,searchQuery));
 const isPreparation=active==="Guías pendientes";
 const isRouteSelection=active==="Designar ruta";
 const prepContextTags=tags.filter(t=>t.kind!=="city");
 const scopedSuggestions=suggestions.filter(s=>matchesDispatchContext(suggestionContext(s),prepContextTags,searchQuery));
 const communeOptions=isPreparation?communesOf(scopedSuggestions.flatMap(s=>{const i=installationById.get(s.installation_id);return i?[i]:[];})):isRouteSelection?communesOf(stageRows.map(location)):[];
 const selectedCommuneIds=tags.filter(t=>t.kind==="city").map(t=>t.id);
 const toggleCommune=(c:DispatchTag)=>setTags(old=>old.some(t=>t.kind==="city"&&t.id===c.id)?old.filter(t=>t.kind!=="city"||t.id!==c.id):[...old,c]);
 const clearCommunes=()=>setTags(old=>old.filter(t=>t.kind!=="city"));
 const visibleRouteIds=isRouteSelection?rows.map(d=>d.id):[];
 const addableRouteCount=visibleRouteIds.filter(id=>!selected.includes(id)).length;
 const addVisibleRouteStops=()=>setSelected(old=>[...new Set([...old,...visibleRouteIds])]);
 const archiveContext=(g:ArchiveGuide):DispatchContextRecord=>({text:[g.number,g.client,g.contract,g.installation].join(" "),tags:[...facet("campaign",g.campaign_id,g.campaign_id?campaignLabel(g.campaign_id):""),...facet("client",g.client_id,g.client),...facet("contract",g.contract_id,g.contract,g.client),...facet("installation",g.installation_id,g.installation,g.client+" · "+g.contract),...facet("region",g.region,g.region),...facet("guide",g.id,g.number,g.client+" · "+g.installation)]});
 const searchRecords=active==="Guías pendientes"?[...suggestions.map(suggestionContext),...stageRows.map(dispatchContext)]:active==="Entregadas"&&canArchive?archiveGuides.map(archiveContext):stageRows.map(dispatchContext);

 useEffect(()=>{
  if(active!=="Entregadas"||!canArchive)return;
  const controller=new AbortController();
  const params=new URLSearchParams({format:"list"});
  if(archiveMonth)params.set("month",archiveMonth);
  setArchiveLoading(true);setArchiveError("");
  fetch(`/api/reports/deliveries-zip?${params.toString()}`,{cache:"no-store",signal:controller.signal}).then(async response=>{const json=await response.json();if(!response.ok)throw new Error(json.error||"No se pudo consultar archivo");setArchiveGuides(json.guides||[]);}).catch(e=>{if(e.name!=="AbortError")setArchiveError(e.message||"Error consultando guías");}).finally(()=>{if(!controller.signal.aborted)setArchiveLoading(false)});
  return()=>controller.abort();
 },[active,canArchive,archiveMonth]);
 const archiveFiltered=archiveGuides.filter(g=>matchesDispatchContext(archiveContext(g),tags,searchQuery));
 const archiveSelectable=archiveFiltered.map(g=>g.id);
 const archiveAllSelected=archiveSelectable.length>0&&archiveSelectable.every(id=>archiveSelected.includes(id));
 const archiveParams=new URLSearchParams();if(archiveSelected.length)archiveParams.set("dispatch_ids",archiveSelected.join(","));

 const toggleSelected=(id:string)=>setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
 const stageCount=(name:string)=>name==="Designar ruta"?preparationRows.length+awaitingRouteRows.length:name==="Guías pendientes"?suggestions.length+dispatches.filter(d=>stageForStatus(d.status)===name).length:["Preparar","En tránsito"].includes(name)?null:name==="Pendientes material"?dispatches.filter(remainsPending).length:dispatches.filter(d=>stageForStatus(d.status)===name&&(name!=="Designar ruta"||!hasRoute(d))).length;
 const showRows=["Guías pendientes","Designar ruta","Pendientes material"].includes(active);
 const rowStyle:React.CSSProperties={display:"grid",gridTemplateColumns:["Designar ruta","Entregadas"].includes(active)?"34px minmax(180px,1.5fr) minmax(170px,1.2fr) minmax(150px,1fr) 110px minmax(180px,auto)":"minmax(190px,1.5fr) minmax(170px,1.2fr) minmax(150px,1fr) 110px minmax(180px,auto)",gap:10,alignItems:"center",padding:"9px 10px",borderBottom:"1px solid #dce8ef",fontSize:13};
 if(batchOpen)return <section className="panel dispatchModule batchPreparationWorkspace">{notice&&<div className="notice" role="status">{notice}</div>}<BatchPreparationWorkspace suggestions={batchRows} busy={batchBusy} close={()=>setBatchOpen(false)} confirm={(lines,note)=>void generateBatch(lines,note)}/></section>;
 return <section className="panel dispatchModule">
  <div className="catalogIntro"><div><h2>Despacho y guías</h2></div>{canOperate&&<button onClick={()=>setShowNew(true)}>+ Despacho extraordinario</button>}</div>

  {["Admin Total","Gerencia","Admin","Bodega"].includes(role)&&<ManualBudgetInbox refresh={budgetInboxRefresh} manager={["Admin Total","Gerencia"].includes(role)} currentUserId={currentUser.id}/>}
  {notice&&<div className="notice" role="status">{notice}</div>}{isRouteSelection&&nextGuideIds.length>0&&canAssignRoutes&&<section className="panel" style={{margin:"12px 0",border:"1px solid #a5c8cc"}}><h3>Reservas listas para asignar preparación y ruta</h3><button type="button" disabled={!nextGuideIds.every(id=>preparationRows.some(d=>d.id===id))} onClick={()=>{setSelected(nextGuideIds);setRouteOpen(true)}}>{nextGuideIds.every(id=>preparationRows.some(d=>d.id===id))?"Asignar ruta a estas guías":"Actualizando guías…"}</button><button type="button" className="clearFilters" onClick={()=>setNextGuideIds([])}>Continuar más tarde</button></section>}
  <div className="dispatchBuckets" style={{marginTop:14}} role="group" aria-label="Etapas de despacho">{stages.map(name=><button key={name} type="button" className={active===name?"active":""} aria-pressed={active===name} onClick={()=>changeStage(name)}><span>{name==="Guías pendientes"?"Preparación":name==="Designar ruta"?"Asignar ruta":name==="Preparar"?"Rutas asignadas":name==="En tránsito"?"En entrega":name}</span>{stageCount(name)!==null&&<b>{stageCount(name)}</b>}</button>)}</div>
  {active!=="Preparar"&&active!=="En tránsito"&&<DispatchContextSearch records={searchRecords} tags={tags} query={searchQuery} onTags={setTags} onQuery={setSearchQuery}/>}
  {communeOptions.length>0&&<div className="notice communeChips" style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}} aria-label="Filtrar por comunas">
   <b>Comunas del recorrido</b>
   {communeOptions.map(c=>{const pressed=selectedCommuneIds.includes(c.id);return <button key={c.id} type="button" aria-pressed={pressed} onClick={()=>toggleCommune(c)}>{pressed?"✓ ":""}{c.label}</button>;})}
  </div>}
  {communeOptions.length>0&&<CommuneFilter options={communeOptions} selectedIds={selectedCommuneIds} onToggle={toggleCommune} onClear={clearCommunes}/>}


  {active==="Guías pendientes"&&<section style={{margin:"12px 0 18px",border:"1px solid #c8dce8",borderRadius:14,overflow:"hidden"}}><div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",padding:"12px 14px",background:"#f7fbfd",flexWrap:"wrap"}}><div><h3 style={{margin:0}}>Instalaciones por preparar</h3></div><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><b>{suggestionRows.length} pendientes</b>{canOperate&&<><button type="button" disabled={!suggestionRows.length} onClick={()=>setBatchSelected(current=>{const visible=suggestionRows.filter(s=>s.allocatable>0).map(s=>s.survey_id);return visible.every(id=>current.includes(id))?current.filter(id=>!visible.includes(id)):[...new Set([...current,...visible])];})}>{suggestionRows.filter(s=>s.allocatable>0).every(s=>batchSelected.includes(s.survey_id))&&suggestionRows.some(s=>s.allocatable>0)?"Quitar selección visible":"Seleccionar todas con stock"}</button><button type="button" disabled={!batchRows.some(s=>s.allocatable>0)||batchBusy} onClick={()=>setBatchOpen(true)}>Preparar tanda ({batchRows.length})</button></>}</div></div>{loadingSuggestions?<div className="empty"><b>Cargando disponibilidad…</b></div>:suggestionRows.length?<div>{suggestionRows.map(s=><div key={s.survey_id} className="dispatchSuggestionRow">{canOperate?<input type="checkbox" aria-label={`Agregar ${s.installation_name} a tanda`} checked={batchSelected.includes(s.survey_id)} onChange={()=>setBatchSelected(old=>old.includes(s.survey_id)?old.filter(id=>id!==s.survey_id):[...old,s.survey_id])}/>:<span/>}<div><b>{s.installation_name}</b><br/><small>{s.address||"Dirección pendiente"}</small></div><div>{s.client_name}<br/><small>{s.contract_name}</small></div><div><b>{s.campaign_name}</b><br/><small>{s.delivery_period||"Período no informado"}</small></div><div><b>{s.allocatable}/{s.total_pending}</b><br/><small>{s.needs_supply?"Stock parcial":"Stock disponible"}</small></div><div>{canOperate?<button disabled={generating===s.survey_id||s.allocatable<=0} onClick={()=>setPreparing(s)}>{generating===s.survey_id?"Procesando…":s.allocatable>0?"Preparar":"Sin stock"}</button>:<span>Consulta</span>}</div></div>)}</div>:<div className="empty"><b>Sin instalaciones pendientes de guía</b></div>}</section>}
  {active==="Designar ruta"&&canAssignRoutes&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",margin:"12px 0",padding:"10px 12px",border:"1px solid #c8dce8",borderRadius:12,background:"#f8fbfc"}}><div><b>Designar y organizar ruta</b><br/><small>Responsables y orden de entrega.</small></div><div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}><button type="button" className="secondary" disabled={!addableRouteCount} onClick={addVisibleRouteStops}>{addableRouteCount===1?"Agregar 1 parada visible":`Agregar ${addableRouteCount} paradas visibles`}</button><button disabled={!selected.length} onClick={()=>setRouteOpen(true)}>Designar ruta ({selected.length})</button></div></div>}
  {active==="Preparar"&&<DeliveryRoutesModule currentUser={currentUser} role={role} statusFilter={["Asignada"]} onPrepared={()=>changeStage("En tránsito")}/>}
  {active==="En tránsito"&&<DeliveryRoutesModule key={dispatches.map(d=>d.id+":"+d.status).join("|")} currentUser={currentUser} role={role} statusFilter={["Preparada","En tránsito","Parcialmente entregada"]} onRegisterDelivery={(d)=>setDelivery(d as Dispatch)} onCompletePending={(d)=>setComplement(d as Dispatch)}/>}
  {canArchive&&active==="Entregadas"&&<section style={{border:"1px solid #bfd7e2",borderRadius:12,padding:14,margin:"12px 0 18px",background:"#fff"}}>
  <h3 style={{margin:"0 0 8px"}}>Archivo histórico de guías firmadas</h3>
  
  <div style={{display:"flex",gap:10,alignItems:"end",flexWrap:"wrap"}}>
   <label style={{display:"grid",gap:5,fontWeight:700}}>Filtrar por mes (opcional)<input type="month" value={archiveMonth} onChange={e=>{setArchiveMonth(e.target.value);setArchiveSelected([])}}/></label>
   <button type="button" onClick={()=>{setArchiveMonth("");setArchiveSelected([])}}>Todos los meses</button>
   <button type="button" disabled={!archiveSelectable.length} onClick={()=>setArchiveSelected(old=>archiveAllSelected?old.filter(id=>!archiveSelectable.includes(id)):[...new Set([...old,...archiveSelectable])].slice(0,250))}>{archiveAllSelected?"Deseleccionar las visibles":"Seleccionar todas las visibles"}</button>
   <a className="btn" aria-disabled={!archiveSelected.length} onClick={e=>{if(!archiveSelected.length)e.preventDefault()}} href={archiveSelected.length?"/api/reports/deliveries-zip?"+archiveParams.toString():"#"} download>Descargar ZIP ({archiveSelected.length} guías)</a>
  </div>
  <p style={{fontSize:12,margin:"10px 0"}}>Máximo 250 guías por descarga ZIP. {archiveLoading?"Consultando guías firmadas…":`${archiveFiltered.length} guías históricas encontradas`} {archiveError&&`· ${archiveError}`}</p>
  <div style={{maxHeight:430,overflow:"auto",border:"1px solid #e0e9ef",borderRadius:10}}>
   {archiveFiltered.map(g=><label key={g.id} style={{display:"grid",gridTemplateColumns:"30px minmax(150px,1fr) minmax(150px,1fr) minmax(110px,1fr) auto",gap:10,alignItems:"center",padding:10,borderBottom:"1px solid #e2edf2",fontSize:12}}>
    <input type="checkbox" checked={archiveSelected.includes(g.id)} onChange={()=>setArchiveSelected(old=>old.includes(g.id)?old.filter(x=>x!==g.id):old.length>=250?old:[...old,g.id])}/>
    <span><b>{g.number}</b><br/>{g.installation}</span><span>{g.client}<br/><small>{g.contract}</small></span><span>{g.delivered_at?new Date(g.delivered_at).toLocaleDateString("es-CL"):"Sin fecha"}</span>
    <a href={`/api/reports/deliveries-zip?dispatch_ids=${g.id}&format=pdf`} target="_blank" rel="noopener noreferrer" onClick={e=>e.stopPropagation()}>PDF</a>
   </label>)}
   {!archiveLoading&&!archiveFiltered.length&&<p style={{padding:12}}>No hay guías firmadas para los filtros aplicados.</p>}
  </div>
 </section>}
  {active==="Pendientes material"&&<VehicleCustodyPanel dispatches={dispatches} canReturn={canOperate} onReturned={text=>{setNotice(text);router.refresh()}}/>}
  {showRows&&<div style={{border:"1px solid #c8dce8",borderRadius:12,overflowX:"auto",background:"white"}}>{rows.map(d=>{const i=location(d),c=contract(d),cl=client(d),pending=d.dispatch_lines.reduce((s,l)=>s+n(l.pending_qty),0),child=activeComplement(d),childName=child?.internal_number||child?.guide_number;return <div key={d.id} style={rowStyle}>{(active==="Designar ruta"||active==="Entregadas")&&<input type="checkbox" checked={active==="Designar ruta"?selected.includes(d.id):archiveSelected.includes(d.id)} onChange={()=>active==="Designar ruta"?toggleSelected(d.id):setArchiveSelected(old=>old.includes(d.id)?old.filter(id=>id!==d.id):[...old,d.id])} aria-label={`Seleccionar ${i.name||guideName(d)}`}/>}<div><b>{i.name||"Instalación"}</b><br/><small>{guideName(d)} · {i.city||i.commune||i.region||"Ubicación pendiente"}</small>{active==="Pendientes material"&&child&&<><br/><small><b>Complementaria {childName||"generada"}</b> · {child.status} · pendiente de entrega y firma</small></>}</div><div>{cl.legal_name||"Cliente"}<br/><small>{c.name||"Contrato"}</small></div><div>{d.dispatch_lines.filter(l=>n(l.pending_qty)>0).length||d.dispatch_lines.length} materiales<br/><small>{pending} unidades pendientes</small></div><div><b>{d.status}</b></div><div style={{display:"flex",gap:6,justifyContent:"flex-end",flexWrap:"wrap"}}>{deliveryGuideAvailable(d,[])?<Link className="btn" href={`/despachos/${d.id}/guia`} target="_blank">Ver guía</Link>:<small>Documento pendiente de habilitación en ruta</small>}{active==="Entregadas"&&d.recipient_signature&&<a className="btn" href={`/api/reports/deliveries-zip?month=${String(d.delivered_at||d.created_at).slice(0,7)}&dispatch_ids=${d.id}&format=pdf`} download>PDF</a>}{child&&<small>Complementaria: {child.status}</small>}{canOperate&&["Borrador","Pendiente"].includes(d.status)&&<button onClick={()=>doTransition(d,"En preparación")}>Preparar</button>}{canDeliver&&d.status==="En tránsito"&&<button onClick={()=>setDelivery(d)}>Registrar entrega</button>}{canOperate&&d.status==="Entrega parcial"&&<>{!child&&<button onClick={()=>setComplement(d)}>Completar entrega</button>}<button className="secondary" onClick={()=>setRegularize(d)}>Regularizar diferencia</button></>}{canOperate&&!hasRoute(d)&&['Borrador','Pendiente','En preparación','Listo para despacho'].includes(d.status)&&<button className="dangerAction" onClick={()=>doTransition(d,"Anulado")}>Anular</button>}</div></div>})}{!rows.length&&<div className="empty" role="status"><b>{refreshingRouteRows?"Actualizando las guías que pasaron a Asignar ruta…":"Sin registros en esta etapa"}</b></div>}</div>}
  {showNew&&<CreateDispatchModal clients={clients} materials={materials} close={()=>setShowNew(false)} done={(message)=>{setShowNew(false);setNotice(message);setBudgetInboxRefresh(v=>v+1);router.refresh()}}/>}
  {preparing&&<PreparationBeforeGuideModal suggestion={preparing} close={()=>setPreparing(null)} busy={generating===preparing.survey_id} confirm={lines=>void generateSuggestion(preparing,lines)}/>}

  {delivery&&<DeliveryRegistrationModal dispatch={delivery} close={()=>setDelivery(null)} done={()=>{setDelivery(null);setNotice("Entrega registrada. Siguiente paso: revisar el historial firmado y regularizar los materiales no entregados, si corresponde.");router.refresh();void loadSuggestions()}}/>}
  {complement&&<ComplementaryDispatchModal dispatch={complement} close={()=>setComplement(null)} done={(id)=>{setComplement(null);setNotice(`Guía complementaria generada desde ${guideName(complement)}. La entrega continúa pendiente hasta registrar receptor y firma.`);setActive("Pendientes material");router.refresh();void loadSuggestions();void id}}/>}
  {regularize&&<RegularizePendingModal dispatch={regularize} clients={clients} close={()=>setRegularize(null)} done={(text)=>{setRegularize(null);setNotice(text);setActive("Entregadas");router.refresh();void loadSuggestions()}}/>}
  {routeOpen&&<RoutePreparationModal dispatches={selectedDispatches} users={users} currentUser={currentUser} canAssign={canAssignRoutes} close={()=>setRouteOpen(false)} done={(name)=>{setNextGuideIds([]);setSelected([]);setRouteOpen(false);setNotice(`Ruta guardada: ${name}. Los responsables ya tienen su tarea asignada. Siguiente paso: validar preparación física antes de habilitar las guías e iniciar la ruta.`);changeStage("Preparar");router.refresh()}}/>}
 </section>;
}

// Filtro compacto de comunas (piloto móvil de Entregas). Usa las mismas etiquetas "city"
// que los botones de escritorio y el buscador: no cambia qué filas quedan visibles.
function CommuneFilter({options,selectedIds,onToggle,onClear}:{options:DispatchTag[];selectedIds:string[];onToggle:(c:DispatchTag)=>void;onClear:()=>void}){
 const uid=useId(),toggleRef=useRef<HTMLButtonElement>(null),[open,setOpen]=useState(false),[query,setQuery]=useState("");
 const q=normalizeDispatchText(query),visible=q?options.filter(c=>normalizeDispatchText(c.label).includes(q)):options;
 const chosen=options.filter(c=>selectedIds.includes(c.id)).length;
 const close=()=>{setOpen(false);setQuery("");toggleRef.current?.focus()};
 return <div className="communeFilterCompact">
  <button ref={toggleRef} type="button" className="communeFilterToggle" aria-expanded={open} aria-controls={uid+"-panel"} onClick={()=>open?close():setOpen(true)}><span>Comunas del recorrido ({options.length})</span><b>{chosen?`${chosen} ${chosen===1?"elegida":"elegidas"}`:"Todas"} {open?"▴":"▾"}</b></button>
  {open&&<div id={uid+"-panel"} className="communeFilterPanel" role="group" aria-label="Elegir comunas del recorrido" onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();close()}}}>
   <input type="search" aria-label="Buscar comuna" placeholder="Buscar comuna" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}}/>
   <div className="communeFilterOptions">{visible.map(c=>{const pressed=selectedIds.includes(c.id);return <button key={c.id} type="button" aria-pressed={pressed} onClick={()=>onToggle(c)}>{pressed?"✓ ":""}{c.label}</button>})}{!visible.length&&<small>Sin comunas que coincidan.</small>}</div>
   <div className="communeFilterActions"><button type="button" className="secondary" disabled={!chosen} onClick={onClear}>Limpiar</button><button type="button" onClick={close}>Listo</button></div>
  </div>}
 </div>;
}

function BatchPreparationWorkspace({suggestions,busy,close,confirm}:{suggestions:Suggestion[];busy:boolean;close:()=>void;confirm:(lines:Record<string,{material_id:string;quantity:number}[]>,differenceNote:string)=>void}){
 const availability=useMemo(()=>{const map=new Map<string,number>();for(const s of suggestions)for(const l of s.lines)map.set(l.material_id,Math.max(map.get(l.material_id)||0,l.available));return map},[suggestions]);
 const [checked,setChecked]=useState<Record<string,boolean>>({}),[editing,setEditing]=useState(""),[adjustments,setAdjustments]=useState<Record<string,number>>({}),[reasons,setReasons]=useState<Record<string,string>>({});
 const proposed=useMemo(()=>{const remaining=new Map(availability),out:Record<string,{material_id:string;quantity:number}[]>={};for(const s of suggestions){out[s.survey_id]=[];for(const l of s.lines){const q=Math.max(0,Math.min(l.pending,remaining.get(l.material_id)||0));remaining.set(l.material_id,Math.max(0,(remaining.get(l.material_id)||0)-q));if(q)out[s.survey_id].push({material_id:l.material_id,quantity:q})}}return out},[suggestions,availability]);
 const baseline=(s:Suggestion,id:string)=>proposed[s.survey_id]?.find(x=>x.material_id===id)?.quantity||0;
 const qty=(s:Suggestion,id:string)=>adjustments[s.survey_id+":"+id]??baseline(s,id);
 const prepared:Record<string,{material_id:string;quantity:number}[]>={};
 for(const s of suggestions)prepared[s.survey_id]=s.lines.map(l=>({material_id:l.material_id,quantity:qty(s,l.material_id)})).filter(l=>l.quantity>0);
 const catalog=useMemo(()=>{const m=new Map<string,{id:string;name:string;unit:string}>();for(const s of suggestions)for(const l of s.lines)m.set(l.material_id,{id:l.material_id,name:l.name,unit:l.unit});return [...m.values()].sort((a,b)=>a.name.localeCompare(b.name,"es"));},[suggestions]);
 const totals=new Map<string,number>();for(const entries of Object.values(prepared))for(const l of entries)totals.set(l.material_id,(totals.get(l.material_id)||0)+l.quantity);
 const total=[...totals.values()].reduce((a,b)=>a+b,0);
 const overStock=[...totals.entries()].some(([id,sum])=>sum>(availability.get(id)||0)+0.000001);
 const maxPreparedForSite=(s:Suggestion,l:Suggestion["lines"][number])=>{
  const assignedElsewhere=Math.max(0,(totals.get(l.material_id)||0)-qty(s,l.material_id));
  return Math.max(0,Math.min(l.pending,(availability.get(l.material_id)||0)-assignedElsewhere));
 };
 const allChecked=suggestions.length>0&&suggestions.every(s=>checked[s.survey_id]);
 const distinctClients=new Set(suggestions.map(s=>s.client_id)).size;const distinctCampaigns=new Set(suggestions.map(s=>s.campaign_id)).size;
 const audit=suggestions.flatMap(s=>s.lines.filter(l=>qty(s,l.material_id)!==baseline(s,l.material_id)).map(l=>s.client_name+" / "+s.campaign_name+" / "+s.installation_name+" / "+l.name+": "+baseline(s,l.material_id)+" → "+qty(s,l.material_id)+(reasons[s.survey_id+":"+l.material_id]?" ("+reasons[s.survey_id+":"+l.material_id]+")":""))).join("; ");
 const [view,setView]=useState<"sites"|"materials">("sites"),[sitePage,setSitePage]=useState(0),[materialPage,setMaterialPage]=useState(0),[query,setQuery]=useState(""),[materialQuery,setMaterialQuery]=useState(""),[expandedMaterial,setExpandedMaterial]=useState("");
 const confirmed=suggestions.filter(s=>checked[s.survey_id]).length;
 const matching=suggestions.filter(s=>[s.installation_name,s.client_name,s.contract_name,s.campaign_name].some(x=>normalize(x).includes(normalize(query))));
 const preparedCatalog=catalog.filter(m=>(totals.get(m.id)||0)>0);
 const matchingMaterials=preparedCatalog.filter(m=>normalize(m.name+" "+m.unit).includes(normalize(materialQuery)));
 const pageSize=8,sitePages=Math.max(1,Math.ceil(matching.length/pageSize)),materialPages=Math.max(1,Math.ceil(matchingMaterials.length/pageSize)),sp=Math.min(sitePage,sitePages-1),mp=Math.min(materialPage,materialPages-1);
 const confirmSite=(s:Suggestion)=>{setChecked(c=>({...c,[s.survey_id]:true}));setEditing("");};
 return <div className="batchPrep">
  <header className="batchPrepHeader"><div><h2>Preparación de tanda</h2><small>{distinctClients} clientes · {distinctCampaigns} campañas · {suggestions.length} instalaciones</small></div><OperationalBack depth={2}><button type="button" className="batchSecondary" disabled={busy} onClick={close}>← Volver</button></OperationalBack></header>
  <div className="batchPrepSummary"><div><small>Confirmadas</small><b>{confirmed}/{suggestions.length}</b></div><div><small>Productos para cargar</small><b>{preparedCatalog.length}</b></div><div><small>Unidades preparadas</small><b>{total}</b></div></div>
  <div className="batchPrepProgress" role="progressbar" aria-label="Instalaciones confirmadas" aria-valuemin={0} aria-valuemax={Math.max(1,suggestions.length)} aria-valuenow={confirmed}><span style={{width:(suggestions.length?confirmed/suggestions.length*100:0)+"%"}}/></div>
  <div className="batchPrepToolbar"><div className="batchPrepTabs" role="group" aria-label="Vista de preparación"><button type="button" className="batchSecondary" aria-pressed={view==="sites"} onClick={()=>setView("sites")}>Instalaciones ({suggestions.length})</button><button type="button" className="batchSecondary" aria-pressed={view==="materials"} onClick={()=>setView("materials")}>Consolidado ({preparedCatalog.length})</button></div><button type="button" className="batchSecondary" disabled={busy||!total} onClick={()=>{if(!printPreparationConsolidated(suggestions,prepared))alert("Habilita las ventanas emergentes para imprimir.");}}>Imprimir consolidado para bodega</button></div>
  {view==="sites"?<>
   <div className="batchPrepToolbar"><label className="batchSearch"><span>Buscar instalación, cliente o campaña</span><input value={query} onChange={e=>{setQuery(e.target.value);setSitePage(0)}} placeholder="Buscar instalación, cliente o campaña"/></label><button type="button" className="batchSecondary" disabled={busy||!total||overStock||allChecked} onClick={()=>{setChecked(Object.fromEntries(suggestions.map(s=>[s.survey_id,true])));setEditing("");}}>Confirmar preparación de toda la tanda</button></div>
   <div className="batchSiteList">{matching.slice(sp*pageSize,(sp+1)*pageSize).map(s=>{
    const count=prepared[s.survey_id]?.length||0,hasDifference=s.lines.some(l=>qty(s,l.material_id)!==baseline(s,l.material_id)),open=editing===s.survey_id;
    return <article key={s.survey_id} className="batchSite">
     <div className="batchSiteRow"><div className="batchSiteIdentity"><b>{s.installation_name}</b><small>{s.client_name} · {s.contract_name} · {s.campaign_name}</small></div><div className="batchSiteStatus"><b>{checked[s.survey_id]?"Confirmada":"Pendiente"}</b><small>{count} {count===1?"producto":"productos"}{hasDifference?" · Con diferencia":""}{count===0?" · Sin material":""}</small></div><div className="batchSiteActions">
      <button type="button" className="batchConfirm" disabled={busy||Boolean(checked[s.survey_id])} onClick={()=>confirmSite(s)}>{checked[s.survey_id]?"Confirmada ✓":"Confirmar"}</button>
      <button type="button" className="batchSecondary" disabled={busy} aria-expanded={open} onClick={()=>{setEditing(open?"":s.survey_id);}}>{open?"Cerrar detalle":hasDifference?"Editar diferencia":"Diferencia / detalle"}</button>
     </div></div>
     {open&&<div className="batchDifference"><div className="batchDifferenceHead"><b>Materiales de {s.installation_name}</b><small>Las cantidades no preparadas quedan pendientes. Puedes ajustar dentro de la necesidad de esta sede y el stock libre de la tanda.</small></div>{s.lines.map(l=><div className="batchDifferenceRow" key={l.material_id}><span><b>{l.name}</b><small>{l.unit} · Necesidad {l.pending} · Previsto {baseline(s,l.material_id)}</small></span><label>Preparado<input aria-label={"Preparado "+l.name} type="number" min="0" max={maxPreparedForSite(s,l)} step="any" disabled={busy} value={qty(s,l.material_id)} onChange={e=>{setAdjustments(a=>({...a,[s.survey_id+":"+l.material_id]:Math.max(0,Math.min(maxPreparedForSite(s,l),Number(e.target.value)||0))}));setChecked(c=>({...c,[s.survey_id]:false}));}}/></label><span className="batchShortage">Faltan <b>{Math.max(0,l.pending-qty(s,l.material_id))}</b></span>{qty(s,l.material_id)!==baseline(s,l.material_id)&&<label className="batchReason">Motivo (opcional)<input disabled={busy} value={reasons[s.survey_id+":"+l.material_id]||""} onChange={e=>{setReasons(r=>({...r,[s.survey_id+":"+l.material_id]:e.target.value}));setChecked(c=>({...c,[s.survey_id]:false}));}}/></label>}</div>)}<button className="batchConfirm" type="button" disabled={busy} onClick={()=>confirmSite(s)}>Confirmar cantidades reales</button></div>}
    </article>})}{!matching.length&&<p>Sin instalaciones coincidentes.</p>}</div>
   <div className="batchPager"><small>{matching.length} instalaciones · {sp+1}/{sitePages}</small><button type="button" className="batchSecondary" disabled={sp===0} onClick={()=>{setSitePage(sp-1);setEditing("")}}>Anterior</button><button type="button" className="batchSecondary" disabled={sp+1>=sitePages} onClick={()=>{setSitePage(sp+1);setEditing("")}}>Siguiente</button></div>
  </>:<>
   <label className="batchSearch"><span>Buscar material</span><input value={materialQuery} onChange={e=>{setMaterialQuery(e.target.value);setMaterialPage(0)}} placeholder="Buscar material"/></label>
   <div className="batchMaterialList"><div className="batchMaterialHead"><span>Material</span><span>Total preparado</span><span>Destino</span></div>{matchingMaterials.slice(mp*pageSize,(mp+1)*pageSize).map(m=>{const destinations=suggestions.filter(s=>qty(s,m.id)>0),open=expandedMaterial===m.id;return <article className="batchMaterial" key={m.id}><div className="batchMaterialRow"><span><b>{m.name}</b><small>{m.unit}</small></span><b>{totals.get(m.id)||0}</b><button type="button" className="batchSecondary" aria-expanded={open} onClick={()=>setExpandedMaterial(open?"":m.id)}>{destinations.length} inst. {open?"−":"+"}</button></div>{open&&<div className="batchDestinationList">{destinations.map(s=><div key={s.survey_id}><span><b>{s.installation_name}</b><small>{s.client_name} · {s.campaign_name}</small></span><b>{qty(s,m.id)}</b></div>)}{!destinations.length&&<small>Sin cantidades preparadas.</small>}</div>}</article>})}</div>
   <div className="batchPager"><small>{matchingMaterials.length} materiales · {mp+1}/{materialPages}</small><button type="button" className="batchSecondary" disabled={mp===0} onClick={()=>{setMaterialPage(mp-1);setExpandedMaterial("")}}>Anterior</button><button type="button" className="batchSecondary" disabled={mp+1>=materialPages} onClick={()=>{setMaterialPage(mp+1);setExpandedMaterial("")}}>Siguiente</button></div>
  </>}
  {overStock&&<p className="warning" role="alert">Las cantidades superan las existencias disponibles. Ajusta los pedidos antes de continuar.</p>}
  {!total&&<p className="warning" role="status">No hay materiales disponibles para generar guías en esta selección.</p>}
  <footer className="batchPrepFooter"><span role="status">{allChecked?"Preparación confirmada":(suggestions.length-confirmed)+" instalaciones por confirmar"}<small>Una guía independiente por instalación con material preparado.</small></span><button type="button" className="batchConfirm" disabled={busy||!allChecked||!total||overStock} onClick={()=>confirm(prepared,audit)}>{busy?"Generando guías…":"Generar guías ("+suggestions.filter(s=>prepared[s.survey_id]?.length).length+")"}</button></footer>
 </div>;
}


 function ComplementaryDispatchModal({dispatch,close,done}:{dispatch:Dispatch;close:()=>void;done:(id:string)=>void}){
 const [pending,start]=useTransition();const lines=dispatch.dispatch_lines.filter(line=>n(line.pending_qty)>0);
 const confirm=()=>start(async()=>{try{const result=await createComplementaryDispatch({parentDispatchId:dispatch.id});done(result.id)}catch(e:any){alert(e.message)}});
 return <div className="modalBg"><div className="modal"><div className="modalHead"><div><h2>Completar entrega</h2><p>Saldo pendiente de {guideName(dispatch)}</p></div><button type="button" onClick={close}>Cerrar</button></div><div className="deliveryFixedSummary"><b>La guía original no se modificará</b><p>Al confirmar se generará la guía complementaria. La entrega seguirá pendiente: después deberá prepararse, salir a ruta y registrarse con los datos del receptor y su firma.</p></div><div className="deliveryLines deliveryLinesReadOnly">{lines.map(line=><div className="deliveryReadOnlyLine" key={line.id}><span><b>{line.materials?.name||"Material"}</b><small>{line.materials?.unit||""} · Pendiente</small></span><strong>{n(line.pending_qty)} {line.materials?.unit||""}</strong></div>)}</div><button type="button" className="deliveryConfirm" disabled={pending||!lines.length} onClick={confirm}>{pending?"Generando…":"Generar guía complementaria"}</button></div></div>;
}


function RoutePreparationModal({dispatches,users,currentUser,canAssign,close,done}:{dispatches:Dispatch[];users:RouteUser[];currentUser:{id:string;full_name?:string|null};canAssign:boolean;close:()=>void;done:(name:string)=>void}){
 const [ordered,setOrdered]=useState(dispatches),[pending,setPending]=useState(false),[routeName,setRouteName]=useState("");
 const [plannedDate,setPlannedDate]=useState(new Date().toISOString().slice(0,10));
 const [prep,setPrep]=useState(currentUser.id),[delivery,setDelivery]=useState(currentUser.id);
 const activeUsers=users.filter(u=>u.active&&["Admin Total","Gerencia","Admin","Bodega","Supervisora"].includes(u.role));
 const move=(index:number,delta:number)=>setOrdered(old=>{const next=[...old],target=index+delta;if(target<0||target>=next.length)return old;[next[index],next[target]]=[next[target],next[index]];return next});
 const loading=[...ordered].reverse();
 const includedCommunes=communesOf(ordered.map(location));
 const saveRoute=async()=>{if(!ordered.length)return;setPending(true);try{const result=await createDeliveryRoute({routeName,plannedDate,preparationAssigneeId:prep,deliveryAssigneeId:delivery,dispatchIds:ordered.map(d=>d.id)});done(result.name)}catch(e:any){alert(e.message)}finally{setPending(false)}};
 return <div className="modalBg"><div className="modal" style={{maxWidth:980,width:"94vw",maxHeight:"92vh",overflow:"auto"}}><div className="modalHead"><div><h2>Designar y organizar ruta</h2></div><button onClick={close}>Cerrar</button></div><h3>1. Designación</h3><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10,margin:"8px 0 18px"}}><label><b>Referencia opcional</b><input value={routeName} onChange={e=>setRouteName(e.target.value)} placeholder="Ej.: Angol, Renaico y alrededores"/></label><label><b>Fecha prevista</b><input type="date" value={plannedDate} onChange={e=>setPlannedDate(e.target.value)}/></label>{canAssign?<><label><b>Quién prepara</b><select value={prep} onChange={e=>setPrep(e.target.value)}>{activeUsers.map(u=><option key={u.id} value={u.id}>{u.full_name||u.email||u.role}</option>)}</select></label><label><b>Quién entrega</b><select value={delivery} onChange={e=>setDelivery(e.target.value)}>{activeUsers.map(u=><option key={u.id} value={u.id}>{u.full_name||u.email||u.role}</option>)}</select></label></>:<div><b>Responsable</b><p>{currentUser.full_name||"Usuario actual"}</p></div>}</div><h3>2. Organizar ruta</h3><p>{ordered.length} paradas{includedCommunes.length?` · ${includedCommunes.length} comunas: ${includedCommunes.map(c=>c.label).join(", ")}`:" · Comunas no informadas"}</p><div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}><section><h4>Orden de entrega</h4>{ordered.map((d,i)=><div key={d.id} style={{display:"grid",gridTemplateColumns:"32px 1fr auto",gap:8,alignItems:"center",padding:"8px 0",borderBottom:"1px solid #dce8ef"}}><b>{i+1}</b><span><b>{location(d).name}</b><br/><small>{[location(d).city,location(d).commune,location(d).region].filter(Boolean).join(" · ")}</small></span><span style={{display:"flex",gap:4}}><button type="button" disabled={i===0} onClick={()=>move(i,-1)}>↑</button><button type="button" disabled={i===ordered.length-1} onClick={()=>move(i,1)}>↓</button></span></div>)}</section><section><h4>Orden de carga</h4>{loading.map((d,i)=><div key={d.id} style={{display:"grid",gridTemplateColumns:"32px 1fr",gap:8,alignItems:"center",padding:"8px 0",borderBottom:"1px solid #dce8ef"}}><b>{i+1}</b><span><b>{location(d).name}</b><br/><small>{i===loading.length-1?"Junto a la puerta · primera entrega":"Carga previa"}</small></span></div>)}</section></div><div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap",position:"sticky",bottom:0,background:"white",padding:"14px 0 4px",borderTop:"1px solid #dce8ef",marginTop:12}}><button type="button" disabled={pending||!ordered.length} onClick={saveRoute}>{pending?"Guardando ruta…":`Guardar y asignar ruta (${ordered.length})`}</button></div></div></div>;
}
function escapeHtml(value:unknown){return String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#039;"}[char]||char))}

type RequestLine={material_id:string;name:string;unit:string|null;quantity:number;unit_net:number};
type BudgetRequest={id:string;installation:string;contract:string;requested_by:string;request_month:string;requested_net:number;available_net:number;reason:string;status:string;lines:RequestLine[];approved_lines?:RequestLine[]|null;decision_reason?:string|null};
function ManualBudgetInbox({refresh,manager,currentUserId}:{refresh:number;manager:boolean;currentUserId:string}){
 const [rows,setRows]=useState<BudgetRequest[]>([]),[enabled,setEnabled]=useState(false),[selected,setSelected]=useState(""),[reason,setReason]=useState(""),[edits,setEdits]=useState<Record<string,string>>({}),[message,setMessage]=useState(""),[pending,start]=useTransition();
 const read=async()=>{try{const r=await listManualDispatchBudget();setEnabled(r.enabled);setRows(r.rows as BudgetRequest[]);}catch{setMessage("No se pudo consultar la bandeja de autorizaciones.");}};
 useEffect(()=>{void read()},[refresh]);
 const format=(n:number)=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(Number(n));
 const review=(item:BudgetRequest)=>{setSelected(item.id);setReason("");setEdits(Object.fromEntries(item.lines.map(l=>[l.material_id,String(l.quantity)])));setMessage("");};
 const decide=(item:BudgetRequest,approved:boolean)=>{const lines=item.lines.map(l=>({material_id:l.material_id,quantity:edits[l.material_id]===""?NaN:Number(edits[l.material_id])}));if(reason.trim().length<3||(approved&&(!lines.some(l=>l.quantity>0)||lines.some(l=>!Number.isSafeInteger(l.quantity)||l.quantity<0)))){setMessage("Indica el motivo y deja cantidades enteras válidas.");return}start(async()=>{try{await decideManualDispatchBudget({id:item.id,approve:approved,reason:reason.trim(),lines});setSelected("");setMessage(approved?"Autorización registrada. No se emitió guía ni se movió stock.":"Solicitud rechazada.");await read();}catch(e:any){setMessage(e.message||"No se pudo registrar la decisión.");}});};
 if(!enabled&&!message)return null;
 const waiting=rows.filter(r=>r.status==="Pendiente").length;
 return <details className="campaignUniversePreview">
  <summary><b>Autorizaciones de despacho manual · {waiting} pendientes</b></summary>
  {message&&<p role="status">{message}</p>}
  <button type="button" className="secondary" onClick={()=>void read()}>Actualizar</button>
  {!rows.length&&<p>No hay solicitudes registradas.</p>}
  {rows.map(item=><article className="panel" key={item.id}>
   <b>{item.installation}</b> · {item.status}<br/><small>{item.contract} · {item.request_month}</small>
   <p>Solicitado: {format(item.requested_net)} · Saldo al solicitar: {format(item.available_net)}<br/>{item.reason}</p>
   {item.status==="Autorizada"&&<small>Autorización registrada; despacho aún no habilitado.</small>}
   {item.decision_reason&&<p>Motivo: {item.decision_reason}</p>}
   {manager&&item.status==="Pendiente"&&item.requested_by!==currentUserId&&(selected!==item.id?<button type="button" onClick={()=>review(item)}>Revisar borrador</button>:<>
    {item.lines.map(l=><label key={l.material_id} style={{display:"block"}}>{l.name} · {l.unit||"unidad"}<input type="number" min="0" step="1" inputMode="numeric" aria-label={"Cantidad aprobada de "+l.name} value={edits[l.material_id]??""} onChange={e=>{const v=e.target.value;setEdits(old=>({...old,[l.material_id]:v}));}} disabled={pending}/></label>)}
    <p>Neto de cantidades editadas: <b>{format(item.lines.reduce((sum,l)=>sum+(Number(edits[l.material_id])||0)*Number(l.unit_net),0))}</b></p>
    <label>Motivo de la decisión<textarea maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} disabled={pending}/></label>
    <button type="button" disabled={pending} onClick={()=>decide(item,true)}>Autorizar</button> <button type="button" disabled={pending} onClick={()=>decide(item,false)}>Rechazar</button>
   </>)}
  </article>)}
 </details>;
}

function CreateDispatchModal({clients,materials,close,done}:{clients:ClientInstallationGroup[];materials:MaterialCatalogRow[];close:()=>void;done:(message:string)=>void}){const [clientId,setClientId]=useState(""),[contractId,setContractId]=useState(""),[installationId,setInstallationId]=useState(""),[qty,setQty]=useState<Record<string,string>>({}),[search,setSearch]=useState(""),[pending,start]=useTransition(),[error,setError]=useState("");const clientRow=clients.find(c=>c.id===clientId),contractRow=clientRow?.contracts.find(c=>c.id===contractId),installation=contractRow?.installations.find(i=>i.id===installationId);const visible=materials.filter(m=>n(m.availability)>0&&(!search||[m.family,m.supplier_code,m.product,m.presentation].some(v=>normalize(v).includes(normalize(search)))));const submit=(form:FormData)=>{const lines=materials.map(m=>({material_id:String(m.id),quantity:n(qty[String(m.id)])})).filter(l=>l.quantity>0);if(!installationId||!lines.length){alert("Selecciona una instalación y al menos un material.");return}start(async()=>{try{setError("");const r=await createDispatchV1({installationId,lines,observations:String(form.get("observations")||"")});if(!r.ok){setError(r.message);return;}done(r.pendingApproval?r.message:"Despacho extraordinario creado en Guías pendientes.")}catch(e:any){setError(e?.message||"No se pudo confirmar la guía.")}})};return <div className="modalBg"><div className="modal dispatchModal"><div className="modalHead"><div><h2>Despacho extraordinario</h2><p>Sujeto a máximos, presupuesto y stock libre.</p></div><button onClick={close}>Cerrar</button></div><div className="dispatchHierarchy"><label>Cliente<select value={clientId} onChange={e=>{setClientId(e.target.value);setContractId("");setInstallationId("");setQty({});setError("")}}><option value="">Seleccionar</option>{clients.map(c=><option value={c.id} key={c.id}>{c.legal_name}</option>)}</select></label><label>Contrato<select value={contractId} onChange={e=>{setContractId(e.target.value);setInstallationId("");setQty({});setError("")}} disabled={!clientRow}><option value="">Seleccionar</option>{clientRow?.contracts.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label>Instalación<select value={installationId} onChange={e=>{setInstallationId(e.target.value);setQty({});setError("")}} disabled={!contractRow}><option value="">Seleccionar</option>{contractRow?.installations.map(i=><option value={i.id} key={i.id}>{i.name}</option>)}</select></label></div>{installation&&<div className="contactSummary"><b>{installation.name}</b><span>{[installation.address,installation.commune,installation.city,installation.region].filter(Boolean).join(" · ")||"Dirección pendiente"}</span></div>}<input className="materialSearch" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar material, familia o código"/><div className="dispatchMaterialTable"><table><thead><tr><th>Código</th><th>Producto</th><th>Presentación</th><th>Unidad</th><th>Disponible</th><th>Cantidad despacho</th></tr></thead><tbody>{visible.map(m=><tr key={m.id}><td>{m.supplier_code||"—"}</td><td><b>{m.product}</b><small>{m.family}</small></td><td>{m.presentation||"—"}</td><td>{m.unit||"—"}</td><td>{n(m.availability)}</td><td><input type="number" min="0" max={n(m.availability)} step="1" value={qty[String(m.id)]||""} onChange={e=>setQty({...qty,[String(m.id)]:e.target.value})}/></td></tr>)}</tbody></table></div>{error&&<p role="alert" className="formError">{error}</p>}<form action={submit} className="dispatchSubmit"><textarea name="observations" placeholder="Motivo u observaciones del despacho extraordinario"/><button disabled={pending}>{pending?"Procesando…":"Generar guía"}</button></form></div></div>}


function RegularizePendingModal({dispatch,clients,close,done}:{dispatch:Dispatch;clients:ClientInstallationGroup[];close:()=>void;done:(text:string)=>void}){
 const [resolution,setResolution]=useState<"Retorno a bodega"|"Merma"|"Pérdida"|"Reasignación">("Retorno a bodega"),[reason,setReason]=useState(""),[target,setTarget]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const pending=dispatch.dispatch_lines.filter(l=>n(l.pending_qty)>0),installations=clients.flatMap(c=>(c.contracts||[]).flatMap(k=>(k.installations||[]).map(i=>({id:i.id,name:i.name,client:c.legal_name,contract:k.name}))));
 const submit=async()=>{if(!reason.trim())return setError("Indica qué ocurrió con el material.");if(resolution==="Reasignación"&&!target)return setError("Selecciona la instalación que recibirá el material.");setBusy(true);setError("");try{const r=await regularizeDispatchPending({dispatchId:dispatch.id,resolution,reason,targetInstallationId:target||undefined});if(!r.ok){setError(r.message);return}done(r.newDispatchId?"Diferencia regularizada y nueva guía creada para la reasignación. Siguiente paso: preparar esa guía.":"Diferencia regularizada. La guía original queda cerrada con las cantidades efectivamente entregadas.")}catch(e:any){setError(e?.message||"No se pudo regularizar")}finally{setBusy(false)}};
 return <div className="modalBg"><div className="modal" style={{maxWidth:760,width:"94vw"}}><div className="modalHead"><div><h2>Regularizar diferencia</h2><p>{guideName(dispatch)} · {pending.reduce((a,l)=>a+n(l.pending_qty),0)} unidades no entregadas</p></div><button onClick={close} disabled={busy}>Cerrar</button></div>
 <div className="deliveryLines deliveryLinesReadOnly">{pending.map(l=><div className="deliveryReadOnlyLine" key={l.id}><span><b>{l.materials?.name||"Material"}</b><small>Entregado {n(l.delivered_qty)} de {n(l.required_qty)}</small></span><strong>{n(l.pending_qty)} {l.materials?.unit||""}</strong></div>)}</div>
 <div className="compactFields" style={{marginTop:10}}><label>Destino del saldo<select value={resolution} onChange={e=>setResolution(e.target.value as any)}><option>Retorno a bodega</option><option>Reasignación</option><option>Merma</option><option>Pérdida</option></select></label>{resolution==="Reasignación"&&<label className="grow2">Nueva instalación<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Seleccionar</option>{installations.map(i=><option value={i.id} key={i.id}>{i.client} · {i.name}</option>)}</select></label>}<label className="grow2">Motivo / condición<input value={reason} onChange={e=>setReason(e.target.value)} placeholder="Ej.: cliente rechazó una caja cerrada"/></label></div>
 {error&&<p className="formError">{error}</p>}<div style={{display:"flex",justifyContent:"flex-end",gap:7,marginTop:12}}><button className="secondary" onClick={close} disabled={busy}>Cancelar</button><button onClick={()=>void submit()} disabled={busy}>{busy?"Guardando…":"Confirmar regularización"}</button></div></div></div>;
}
