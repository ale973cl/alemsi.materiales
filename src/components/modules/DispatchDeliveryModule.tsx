"use client";
import {OperationalBack} from "@/components/OperationalBack";
import Link from "next/link";
import {matchesGuideKpi,type GuideKpi} from "@/lib/home-insights";
import {useRouter} from "next/navigation";
import {useEffect,useMemo,useRef,useState,useTransition} from "react";
import {decideManualDispatchBudget,listManualDispatchBudget,transitionDispatchV1} from "@/app/actions";
import {DIRECT_CAMPAIGN_GUIDES,canAssignReservedRoute,deliveryGuideAvailable,isDirectCampaignGuide,isUnsignedDelivery} from "@/lib/campaign-dispatch-balance";
import {createCampaignDispatch,createComplementaryDispatch,regularizeDispatchLine} from "@/app/dispatch-actions";
import {createDeliveryRoute} from "@/app/route-actions";
import type {MaterialCatalogRow} from "./MaterialsCatalogModule";
import type {ClientInstallationGroup} from "./ClientInstallationsModule";
import DeliveryRegistrationModal from "./DeliveryRegistrationModal";
import PreparationBeforeGuideModal from "./PreparationBeforeGuideModal";
import DeliveryRoutesModule from "./DeliveryRoutesModule";
import {buildPreparationConsolidated} from "@/lib/print-batch-consolidated";
import {allocateWholeSites,classifySite,preparationViolation} from "@/lib/complete-delivery-rule";
import {formatInternalGuideNumber} from "@/lib/guide-number";
import {matchesDispatchContext,campaignIdForDispatch,normalizeDispatchText,type DispatchTag,type DispatchContextRecord} from "@/lib/dispatch-search";
import DispatchContextSearch from "./DispatchContextSearch";
import {ExtraordinaryDispatchWorkspace as CreateDispatchModal,ExtraordinaryDispatchInbox} from "./ExtraordinaryDispatchWorkspace";
import {MAX_PRINT_GUIDES} from "@/lib/issued-guide-print-policy";
import DispatchPaperEvidencePanel from "./DispatchPaperEvidencePanel";

type DispatchLine={id:string;material_id:string;required_qty:number|string;delivered_qty:number|string;pending_qty:number|string;replacement_cancelled_qty?:number|string;materials?:{id:string;family?:string;name:string;supplier_code?:string;presentation?:string;unit?:string}};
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
const routeEligible=(d:Dispatch)=>canAssignReservedRoute(d,(d.delivery_route_dispatches||[]).map(x=>x.delivery_routes||{}));
const stageForStatus=(status:string)=>["Borrador","Pendiente"].includes(status)?"Guías pendientes":["En preparación","Listo para despacho"].includes(status)?"Designar ruta":status==="En tránsito"?"En tránsito":["Entregado conforme","Entrega con observaciones","Entrega parcial regularizada"].includes(status)?"Entregadas":status==="Entrega parcial"?"Pendientes material":status==="Rechazado/No entregado"?"No entregadas":"Otros";

export default function DispatchDeliveryModule({dispatches,campaigns,clients,materials,role,users,currentUser,preparationOnly=false,guideFilter=null}:{preparationOnly?:boolean;guideFilter?:GuideKpi|null;dispatches:Dispatch[];campaigns:any[];clients:ClientInstallationGroup[];materials:MaterialCatalogRow[];role:string;users:RouteUser[];currentUser:{id:string;full_name?:string|null}}){
 const router=useRouter();
 const [budgetInboxRefresh,setBudgetInboxRefresh]=useState(0);
 const canOperate=["Admin Total","Admin","Bodega"].includes(role);
 const canRequestExtraordinary=canOperate||role==="Gerencia";
 const canPrepareCampaign=canOperate||role==="Gerencia";
 const canAssignRoutes=["Admin Total","Gerencia","Admin","Bodega"].includes(role);
 const canDeliver=canOperate||role==="Supervisora"||role==="Gerencia";
 const canArchive=["Admin Total","Gerencia","Admin","Finanzas","Bodega"].includes(role);
 const stages=[...(canAssignRoutes?["Guías pendientes","Designar ruta","Preparar","En tránsito","Entregadas"]:["Preparar","En tránsito","Entregadas"]),"Pendientes material",...(dispatches.some(d=>d.status==="Rechazado/No entregado")?["No entregadas"]:[])];
 const [preparing,setPreparing]=useState<Suggestion|null>(null);const [active,setActive]=useState(preparationOnly?"Guías pendientes":stages[0]),[showNew,setShowNew]=useState(false),[delivery,setDelivery]=useState<Dispatch|null>(null),[complement,setComplement]=useState<Dispatch|null>(null),[routesReload,setRoutesReload]=useState(0),[regularize,setRegularize]=useState<Dispatch|null>(null),[notice,setNotice]=useState("");
 const [tags,setTags]=useState<DispatchTag[]>([]),[searchQuery,setSearchQuery]=useState("");
 const [preparationCampaign,setPreparationCampaign]=useState("");
 const campaignLabel=(id:string)=>{const c=campaigns.find(c=>c.id===id);if(!c)return id;try{return JSON.parse(c.label).name||c.label}catch{return c.label}};
 useEffect(()=>{const id=new URLSearchParams(window.location.search).get("campana");if(id){setPreparationCampaign(id);setTags([{kind:"campaign",id,label:campaignLabel(id)}]);}},[]);
 const changeStage=(name:string)=>{setActive(name);setTags([]);setSearchQuery("");};
 const facet=(kind:DispatchTag["kind"],id:string|undefined|null,label:string|undefined|null,detail?:string):DispatchTag[]=>id&&label?[{kind,id,label,detail}]:[];
 const dispatchContext=(d:Dispatch):DispatchContextRecord=>{const i=location(d),c=contract(d),cl=client(d),cid=campaignIdForDispatch(d);return {text:[d.guide_number,d.internal_number,i.name,i.address,i.city,i.commune,cl.legal_name,c.name].join(" "),tags:[...facet("campaign",cid,cid?campaignLabel(cid):""),...facet("client",cl.id,cl.legal_name),...facet("contract",c.id,c.name,cl.legal_name),...facet("installation",i.id,i.name,[cl.legal_name,c.name].filter(Boolean).join(" · ")),...facet("region",i.region,i.region),...communesOf([i]),...facet("guide",d.id,guideName(d),[cl.legal_name,i.name].filter(Boolean).join(" · "))]}};
 const [suggestions,setSuggestions]=useState<Suggestion[]>([]),[loadingSuggestions,setLoadingSuggestions]=useState(true),[generating,setGenerating]=useState(""),[batchSelected,setBatchSelected]=useState<string[]>([]),[batchOpen,setBatchOpen]=useState(false),[batchBusy,setBatchBusy]=useState(false);
 type ArchiveGuide={id:string;number:string;delivered_at:string|null;status?:string;pending_lines?:number;installation:string;contract:string;client:string;campaign_id:string|null;client_id:string;contract_id:string;installation_id:string;region:string;paper_eligible?:boolean};
 const [paperGuide,setPaperGuide]=useState<Pick<ArchiveGuide,"id"|"number">|null>(null);
 const [archiveMonth,setArchiveMonth]=useState(""),[archiveSelected,setArchiveSelected]=useState<string[]>([]),[archiveGuides,setArchiveGuides]=useState<ArchiveGuide[]>([]),[archiveLoading,setArchiveLoading]=useState(false),[archiveError,setArchiveError]=useState("");
 const [selected,setSelected]=useState<string[]>([]),[routeOpen,setRouteOpen]=useState(false),[nextGuideIds,setNextGuideIds]=useState<string[]>([]);
 const [printSelected,setPrintSelected]=useState<string[]>([]),[printBusy,setPrintBusy]=useState(false);
 const downloadIssuedGuides=async(ids:string[])=>{
  if(printBusy||!ids.length||ids.length>MAX_PRINT_GUIDES)return;
  setPrintBusy(true);setNotice("Generando PDF de las guías emitidas…");
  try{
   const response=await fetch("/api/reports/issued-guides-print",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({dispatch_ids:ids}),cache:"no-store"});
   if(!response.ok)throw Error(await response.text()||"No se pudo descargar el PDF.");
   const blob=await response.blob();if(blob.type!=="application/pdf")throw Error("El servidor no devolvió un PDF.");
   const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="ALEMSI_Guias_Impresion_"+ids.length+".pdf";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
   setNotice(ids.length+" guías descargadas para impresión. La recepción sigue pendiente.");
  }catch(e:any){setNotice(e.message||"No se pudo descargar las guías. Ninguna entrega se modificó.");}
  finally{setPrintBusy(false);}
 };
 const directRequests=useRef(new Map<string,string>());
 const directRequest=(surveyId:string,lines:{material_id:string;quantity:number}[],mode:"manual"|"digital"="manual")=>{
  const key=JSON.stringify([surveyId,mode,[...lines].sort((a,b)=>a.material_id.localeCompare(b.material_id))]);
  const previous=directRequests.current.get(key);
  if(previous)return previous;
  const id=crypto.randomUUID();directRequests.current.set(key,id);return id;
 };
 const activeComplement=(d:Dispatch)=>(d.complementary_dispatches||[]).find(child=>child.status!=="Anulado");
 const remainsPending=(d:Dispatch)=>d.status==="Entrega parcial"&&d.dispatch_lines.some(l=>n(l.pending_qty)>0);
 const directIssued=(d:Dispatch)=>d.status==="En tránsito"&&isDirectCampaignGuide(d)&&!hasRoute(d);
 const stageRows=dispatches.filter(d=>active==="Pendientes material"?remainsPending(d):
  active==="Designar ruta"&&DIRECT_CAMPAIGN_GUIDES?directIssued(d)||(stageForStatus(d.status)===active&&!hasRoute(d)):
  stageForStatus(d.status)===active&&(active!=="Designar ruta"||!hasRoute(d)));
 const rows=stageRows.filter(d=>matchesDispatchContext(dispatchContext(d),tags,searchQuery));
 const preparationRows=useMemo(()=>dispatches.filter(d=>!hasRoute(d)&&(stageForStatus(d.status)==="Designar ruta"||DIRECT_CAMPAIGN_GUIDES&&d.status==="En tránsito"&&isDirectCampaignGuide(d))),[dispatches]);
 // The transition already succeeded on the server; refresh may still
 // be returning the updated rows. Never claim the new stage is empty.
 const awaitingRouteRows=nextGuideIds.filter(id=>!preparationRows.some(d=>d.id===id));
 const refreshingRouteRows=active==="Designar ruta"&&awaitingRouteRows.length>0;
 const selectedDispatches=selected.map(id=>preparationRows.find(d=>d.id===id&&routeEligible(d))).filter(Boolean) as Dispatch[];
 const loadSuggestions=async()=>{setLoadingSuggestions(true);try{const r=await fetch("/api/dispatch/suggestions",{cache:"no-store"});const b=await r.json();if(!r.ok)throw new Error(b.error||"No se pudieron cargar las guías sugeridas");setSuggestions(b.suggestions||[])}catch(e:any){setNotice(e.message)}finally{setLoadingSuggestions(false)}};
 useEffect(()=>{void loadSuggestions()},[]);
 useEffect(()=>{setSelected([]);setPrintSelected([])},[active]);
 const doTransition=async(d:Dispatch,status:string)=>{const reason=["Anulado","Rechazado/No entregado"].includes(status)?prompt("Motivo obligatorio:")||"":"";if(["Anulado","Rechazado/No entregado"].includes(status)&&!reason)return;try{await transitionDispatchV1(d.id,status,reason);setNotice(`Despacho actualizado a ${status}.`);router.refresh();await loadSuggestions()}catch(e:any){alert(e.message)}};
 const generateSuggestion=async(s:Suggestion,preparedLines:{material_id:string;quantity:number}[],shortfallReason?:string,receiptMode:"manual"|"digital"="manual")=>{if(!preparationCampaign||s.campaign_id!==preparationCampaign){setNotice("Selecciona una campaña.");return;}if(!s.lines.every(l=>n(l.pending)<=0||preparedLines.find(p=>p.material_id===l.material_id)?.quantity===n(l.pending))){setNotice("La instalación debe quedar completamente preparada. Los faltantes siguen pendientes.");return;}setGenerating(s.survey_id);try{const r=await createCampaignDispatch({surveyId:s.survey_id,preparedLines,shortfallReason,receiptMode,requestId:DIRECT_CAMPAIGN_GUIDES?directRequest(s.survey_id,preparedLines,receiptMode):undefined});if(!r.dispatched)await transitionDispatchV1(r.id,"En preparación","");setPreparing(null);setNextGuideIds([r.id]);if(!preparationOnly)changeStage("Designar ruta");setNotice(r.partial?`Guía generada con un elemento faltante registrado (${r.pendingUnits} unidades pendientes).`:r.dispatched?"Guía emitida y salida de bodega registrada. La entrega al cliente sigue pendiente.":"Preparación completa confirmada. Guía generada para asignación de ruta.");router.refresh();await loadSuggestions()}catch(e:any){setNotice(e.message)}finally{setGenerating("")}};
 const batchRows=batchSelected.map(id=>suggestions.find(s=>s.survey_id===id&&s.campaign_id===preparationCampaign)).filter(Boolean) as Suggestion[];
 const generateBatch=async(lines:Record<string,{material_id:string;quantity:number}[]>,differenceNote:string,shortfall:Record<string,string>={},receiptMode:"manual"|"digital"="manual")=>{if(!preparationCampaign||!batchRows.length||batchRows.some(s=>s.campaign_id!==preparationCampaign)){setNotice("Prepara una sola campaña a la vez.");return;}const eligible=batchRows.filter(s=>{
  const prepared=lines[s.survey_id]||[];
  return prepared.some(l=>l.quantity>0)&&s.lines.every(l=>n(l.pending)<=0||prepared.find(p=>p.material_id===l.material_id)?.quantity===n(l.pending));
 });if(!eligible.length){setNotice("Ninguna instalación está completamente preparada: no se pueden generar guías vacías o incompletas. Los faltantes siguen pendientes de abastecimiento.");return}setBatchBusy(true);const stamp=new Date().toISOString(),batchId=`TANDA-${stamp.replace(/\D/g,"").slice(0,14)}`;const createdIds:string[]=[];try{for(const s of eligible){const batch={id:batchId,createdAt:stamp,client:s.client_name,campaign:s.campaign_name,installations:eligible.filter(row=>row.client_id===s.client_id&&row.campaign_id===s.campaign_id).map(row=>row.installation_name),differenceNote:differenceNote.trim()};const prepared=lines[s.survey_id]||[];const r=await createCampaignDispatch({surveyId:s.survey_id,preparedLines:prepared,shortfallReason:shortfall[s.survey_id],batch,receiptMode,requestId:DIRECT_CAMPAIGN_GUIDES?directRequest(s.survey_id,prepared,receiptMode):undefined});if(!r.dispatched)await transitionDispatchV1(r.id,"En preparación","");createdIds.push(r.id)}setNextGuideIds(createdIds);setNotice(`Tanda ${batchId} registrada: ${eligible.length} instalaciones con guía generada${DIRECT_CAMPAIGN_GUIDES?" y salida de bodega registrada":" "}. ${batchRows.length-eligible.length} instalaciones quedan pendientes enteras.`);setBatchSelected([]);setBatchOpen(false);if(!preparationOnly)changeStage("Designar ruta");router.refresh();await loadSuggestions()}catch(e:any){if(DIRECT_CAMPAIGN_GUIDES&&createdIds.length){setNextGuideIds(createdIds);setBatchOpen(false);setBatchSelected([]);if(!preparationOnly)changeStage("Designar ruta");}setNotice(`Tanda ${batchId}: ${e.message}. Las instalaciones ya registradas conservan su guía y las demás quedan pendientes.`);router.refresh();await loadSuggestions()}finally{setBatchBusy(false)}};
 const installationById=new Map(clients.flatMap(c=>(c.contracts||[]).flatMap(k=>(k.installations||[]).map(i=>[i.id,i] as const))));
 const suggestionContext=(s:Suggestion):DispatchContextRecord=>{const i=installationById.get(s.installation_id);return {text:[s.client_name,s.contract_name,s.installation_name,s.campaign_name,s.address,i?.city,i?.commune].join(" "),tags:[...facet("campaign",s.campaign_id,s.campaign_name),...facet("client",s.client_id,s.client_name),...facet("contract",s.contract_id,s.contract_name,s.client_name),...facet("installation",s.installation_id,s.installation_name,s.client_name+" · "+s.contract_name),...facet("region",i?.region,i?.region),...communesOf(i?[i]:[])]};};
 const campaignSuggestions=suggestions.filter(s=>s.campaign_id===preparationCampaign);
 const suggestionRows=campaignSuggestions.filter(s=>matchesDispatchContext(suggestionContext(s),tags,searchQuery));
 const openPreparation=()=>{if(!canPrepareCampaign||batchBusy||!campaignSuggestions.length)return;setBatchSelected(campaignSuggestions.map(s=>s.survey_id));setBatchOpen(true);};
 const isPreparation=active==="Guías pendientes";
 const isRouteSelection=active==="Designar ruta"&&canAssignRoutes&&preparationRows.some(routeEligible);
 const isPrintSelection=active==="Designar ruta"&&DIRECT_CAMPAIGN_GUIDES&&canPrepareCampaign;
 const visiblePrintIds=isPrintSelection?rows.filter(directIssued).map(d=>d.id):[];
 const allPrintVisible=visiblePrintIds.length>0&&visiblePrintIds.every(id=>printSelected.includes(id));
 const hiddenPrintSelected=printSelected.filter(id=>!visiblePrintIds.includes(id)).length;
 const togglePrint=(id:string)=>setPrintSelected(old=>old.includes(id)?old.filter(x=>x!==id):old.length>=MAX_PRINT_GUIDES?old:[...old,id]);
 const prepContextTags=tags.filter(t=>t.kind!=="city");
 const scopedSuggestions=campaignSuggestions.filter(s=>matchesDispatchContext(suggestionContext(s),prepContextTags,searchQuery));
 const communeOptions=isPreparation?communesOf(scopedSuggestions.flatMap(s=>{const i=installationById.get(s.installation_id);return i?[i]:[];})):isRouteSelection?communesOf(stageRows.map(location)):[];
 const visibleRouteIds=isRouteSelection?rows.filter(routeEligible).map(d=>d.id):[];
 const addVisibleRouteStops=()=>setSelected(old=>[...new Set([...old,...visibleRouteIds])]);
 const archiveContext=(g:ArchiveGuide):DispatchContextRecord=>({text:[g.number,g.client,g.contract,g.installation].join(" "),tags:[...facet("campaign",g.campaign_id,g.campaign_id?campaignLabel(g.campaign_id):""),...facet("client",g.client_id,g.client),...facet("contract",g.contract_id,g.contract,g.client),...facet("installation",g.installation_id,g.installation,g.client+" · "+g.contract),...facet("region",g.region,g.region),...facet("guide",g.id,g.number,g.client+" · "+g.installation)]});
 const searchRecords=active==="Guías pendientes"?[...campaignSuggestions.map(suggestionContext),...(!preparationOnly?stageRows.map(dispatchContext):[])]:active==="Entregadas"&&canArchive?archiveGuides.map(archiveContext):stageRows.map(dispatchContext);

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
 const archiveHiddenSelected=archiveSelected.filter(id=>!archiveSelectable.includes(id)).length;
 const archiveParams=new URLSearchParams();if(archiveSelected.length)archiveParams.set("dispatch_ids",archiveSelected.join(","));

 const toggleSelected=(id:string)=>{if(!preparationRows.some(d=>d.id===id&&routeEligible(d)))return;setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);};
 const stageCount=(name:string)=>name==="Designar ruta"?preparationRows.length+awaitingRouteRows.length:name==="Guías pendientes"?suggestions.length+dispatches.filter(d=>stageForStatus(d.status)===name).length:["Preparar","En tránsito"].includes(name)?null:name==="Pendientes material"?dispatches.filter(remainsPending).length:dispatches.filter(d=>stageForStatus(d.status)===name&&(name!=="Designar ruta"||!hasRoute(d))).length;
 const showRows=!preparationOnly&&["Guías pendientes","Designar ruta","Pendientes material","No entregadas"].includes(active);
 const rowStyle:React.CSSProperties={display:"grid",gridTemplateColumns:(isRouteSelection||isPrintSelection||active==="Entregadas")?"34px minmax(180px,1.5fr) minmax(170px,1.2fr) minmax(150px,1fr) 110px minmax(180px,auto)":"minmax(190px,1.5fr) minmax(170px,1.2fr) minmax(150px,1fr) 110px minmax(180px,auto)",gap:10,alignItems:"center",padding:"9px 10px",borderBottom:"1px solid #dce8ef",fontSize:13};
 if(guideFilter){const data=dispatches.slice(0,1000).filter(d=>matchesGuideKpi(d.status,guideFilter));const matching=data.filter(d=>matchesDispatchContext(dispatchContext(d),tags,searchQuery));return <section className="panel dispatchModule"><h2>{{conforme:"Guías conformes",incidencia:"Guías con incidencias",todas:"Guías registradas"}[guideFilter]}</h2><DispatchContextSearch records={data.map(dispatchContext)} tags={tags} query={searchQuery} onTags={setTags} onQuery={setSearchQuery}/><p role="status">{matching.length} guías</p>{matching.map(d=><article key={d.id} className="dispatchSuggestionRow"><b>{guideName(d)}</b><span>{client(d).legal_name||"Cliente sin identificar"}</span><span>{location(d).name||"Instalación sin identificar"}</span><span>{d.status}</span>{deliveryGuideAvailable(d,(d.delivery_route_dispatches||[]).flatMap(r=>r.delivery_routes?[r.delivery_routes]:[]))&&<Link href={`/despachos/${d.id}/guia`}>Ver guía</Link>}</article>)}</section>;}
 const openPreparationCampaign=(id:string)=>{setPreparationCampaign(id);setTags([]);setSearchQuery("");setBatchSelected([]);setPreparing(null);};
 const preparationGroups=[...new Set(suggestions.map(s=>s.campaign_id))].map(id=>{const items=suggestions.filter(s=>s.campaign_id===id);return {id,name:items[0].campaign_name,count:items.length,ready:items.filter(s=>s.total_pending>0&&s.allocatable>=s.total_pending&&!s.needs_supply).length};});
 if(showNew&&canRequestExtraordinary)return <CreateDispatchModal clients={clients} close={()=>setShowNew(false)} done={(message)=>{setShowNew(false);setNotice(message);setBudgetInboxRefresh(v=>v+1);router.refresh()}}/>;
 if(batchOpen)return <section className="panel dispatchModule batchPreparationWorkspace">{notice&&<div className="notice" role="status">{notice}</div>}<BatchPreparationWorkspace suggestions={batchRows} busy={batchBusy} close={()=>setBatchOpen(false)} confirm={(lines,note,shortfall,mode)=>void generateBatch(lines,note,shortfall,mode)}/></section>;
 return <section className="panel dispatchModule">
  <div className="catalogIntro"><div>{preparationOnly?<><h2>Preparación por campaña</h2>{DIRECT_CAMPAIGN_GUIDES&&<p className="directPrepLabel">Entrega directa · sin asignar ruta</p>}</>:<h2>Despacho y guías</h2>}</div>{!preparationOnly&&canRequestExtraordinary&&<button onClick={()=>setShowNew(true)}>+ Despacho extraordinario</button>}</div>

  {!preparationOnly&&canRequestExtraordinary&&<ExtraordinaryDispatchInbox manager={["Admin Total","Gerencia"].includes(role)} currentUserId={currentUser.id} refresh={budgetInboxRefresh} onIssued={id=>{setNotice("Guía extraordinaria emitida. Registra la recepción cuando se entregue.");setNextGuideIds([id]);changeStage("Designar ruta");router.refresh();}}/>}
  {!preparationOnly&&["Admin Total","Gerencia","Admin","Bodega"].includes(role)&&<ManualBudgetInbox refresh={budgetInboxRefresh} manager={["Admin Total","Gerencia"].includes(role)} currentUserId={currentUser.id}/>}
  {notice&&<div className="notice" role="status">{notice}</div>}{isRouteSelection&&!DIRECT_CAMPAIGN_GUIDES&&nextGuideIds.length>0&&canAssignRoutes&&<section className="panel" style={{margin:"12px 0",border:"1px solid #a5c8cc"}}><h3>Reservas listas para asignar preparación y ruta</h3><button type="button" disabled={!nextGuideIds.every(id=>preparationRows.some(d=>d.id===id))} onClick={()=>{setSelected(nextGuideIds);setRouteOpen(true)}}>{nextGuideIds.every(id=>preparationRows.some(d=>d.id===id))?"Asignar ruta a estas guías":"Actualizando guías…"}</button><button type="button" className="clearFilters" onClick={()=>setNextGuideIds([])}>Continuar más tarde</button></section>}
  {preparationOnly&&nextGuideIds.length>0&&<div className="notice" style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:8}}><b>{nextGuideIds.length} guías generadas.</b>{DIRECT_CAMPAIGN_GUIDES&&canPrepareCampaign&&<button type="button" disabled={printBusy||nextGuideIds.length>MAX_PRINT_GUIDES} onClick={()=>void downloadIssuedGuides(nextGuideIds)}>{printBusy?"Generando PDF…":"Descargar PDF para impresión ("+nextGuideIds.length+")"}</button>}{nextGuideIds.length===1&&<Link href={`/despachos/${nextGuideIds[0]}/guia`}>Ver guía</Link>}</div>}
  {!preparationOnly&&<div className="dispatchBuckets" style={{marginTop:14}}>{stages.map(name=><button key={name} className={active===name?"active":""} disabled={name==="Pendientes material"&&stageCount(name)===0} title={name==="Pendientes material"?"Instalaciones con entregas parciales y materiales por regularizar":undefined} onClick={()=>changeStage(name)}><span>{name==="Guías pendientes"?"Preparación":name==="Designar ruta"?(DIRECT_CAMPAIGN_GUIDES?"Guías generadas":"Asignar ruta"):name==="Preparar"?"Rutas asignadas":name==="En tránsito"?"En entrega":name==="Pendientes material"?"Entregas parciales":name}</span>{stageCount(name)!==null&&<b>{stageCount(name)}</b>}</button>)}</div>}
  {active!=="Preparar"&&active!=="En tránsito"&&(active!=="Guías pendientes"||!!preparationCampaign)&&<DispatchContextSearch records={searchRecords} tags={tags} query={searchQuery} onTags={setTags} onQuery={setSearchQuery}/>}
  {communeOptions.length>0&&<div className="notice" style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}} aria-label="Filtrar por comunas">
   <b>Comunas del recorrido</b>
   {communeOptions.map(c=>{const pressed=tags.some(t=>t.kind==="city"&&t.id===c.id);return <button key={c.id} type="button" aria-pressed={pressed} onClick={()=>setTags(old=>old.some(t=>t.kind==="city"&&t.id===c.id)?old.filter(t=>t.kind!=="city"||t.id!==c.id):[...old,c])}>{pressed?"✓ ":""}{c.label}</button>;})}
   {isRouteSelection&&canAssignRoutes&&<button type="button" disabled={!visibleRouteIds.some(id=>!selected.includes(id))} onClick={addVisibleRouteStops}>Agregar paradas visibles</button>}
  </div>}


  {active==="Guías pendientes"&&!preparationCampaign&&<section className="panel"><h3>Campañas disponibles para preparación</h3>{loadingSuggestions?<p>Cargando disponibilidad…</p>:!preparationGroups.length?<p>No hay campañas pendientes de preparación.</p>:<div className="campaignList">{preparationGroups.map(g=><article key={g.id} className="campaignPreparationRow"><div className="campaignPreparationName"><b>{g.name}</b></div><span>{g.count} instalaciones</span><span>{g.ready} completas · {g.count-g.ready} pendientes</span><button type="button" onClick={()=>openPreparationCampaign(g.id)}>Abrir campaña</button></article>)}</div>}</section>}
  {active==="Guías pendientes"&&!!preparationCampaign&&<div className="notice"><button type="button" onClick={()=>openPreparationCampaign("")}>← Volver a campañas</button> <b>{preparationGroups.find(g=>g.id===preparationCampaign)?.name||campaignLabel(preparationCampaign)}</b></div>}
  {active==="Guías pendientes"&&!!preparationCampaign&&<section style={{margin:"12px 0 18px",border:"1px solid #c8dce8",borderRadius:14,overflow:"hidden"}}><div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",padding:"12px 14px",background:"#f7fbfd",flexWrap:"wrap"}}><div><h3 style={{margin:0}}>Instalaciones por preparar</h3>{DIRECT_CAMPAIGN_GUIDES&&<small>Entrega directa · abre Preparar campaña para imprimir el consolidado y generar las guías.</small>}</div><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><b>{suggestionRows.length} pendientes</b>{canPrepareCampaign&&<button type="button" disabled={batchBusy||!campaignSuggestions.length} onClick={openPreparation}>Preparar campaña</button>}{!canPrepareCampaign&&<span className="note">Tu perfil permite consultar, no confirmar preparación.</span>}</div></div>{loadingSuggestions?<div className="empty"><b>Cargando disponibilidad…</b></div>:suggestionRows.length?<div>{!suggestionRows.some(s=>s.allocatable>0)&&<p className="warning" role="status" style={{margin:"10px 14px"}}>Ninguna de estas {suggestionRows.length} instalaciones tiene stock libre en bodega para lo que le falta, por eso quedarán pendientes de abastecimiento. Lo pendiente se resuelve en Abastecimiento: comprar lo que no tiene orden de compra o recibir la que está abierta.</p>}{suggestionRows.map(s=><div key={s.survey_id} className="dispatchSuggestionRow"><span aria-hidden="true"/><div><b>{s.installation_name}</b><br/><small>{s.address||"Dirección pendiente"}</small></div><div>{s.client_name}<br/><small>{s.contract_name}</small></div><div><b>{s.campaign_name}</b><br/><small>{s.delivery_period||"Período no informado"}</small></div><div><b>{s.allocatable}/{s.total_pending}</b><br/><small>{s.allocatable<=0?"Sin stock libre: falta comprar o recibir":s.needs_supply?"Stock parcial":"Stock disponible"}</small></div><div><span>{s.allocatable>=s.total_pending&&s.total_pending>0&&!s.needs_supply?"Disponible para consolidar":"Pendiente de abastecimiento"}</span></div></div>)}</div>:<div className="empty"><b>Sin instalaciones pendientes de guía</b></div>}</section>}
  {isRouteSelection&&canAssignRoutes&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",margin:"12px 0",padding:"10px 12px",border:"1px solid #c8dce8",borderRadius:12,background:"#f8fbfc"}}><div><b>Ruta de entrega · guías reservadas</b><br/><small>Solo reservas sin ruta. Las guías directas se imprimen por separado.</small></div><button disabled={!selectedDispatches.length||selectedDispatches.length!==selected.length} onClick={()=>setRouteOpen(true)}>Designar ruta ({selectedDispatches.length})</button></div>}
  {active==="Designar ruta"&&DIRECT_CAMPAIGN_GUIDES&&<p className="note">Guías directas: imprime sin asignar ruta y conserva la firma manuscrita para digitalizar después. «En tránsito» indica salida de bodega registrada, no recepción del cliente. Las rutas ya creadas siguen en su sección.</p>}
  {isPrintSelection&&<section className="notice" style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}} aria-label="Impresión masiva de guías">
   <b>Impresión masiva en un solo PDF</b>
   {nextGuideIds.length>0&&<button type="button" disabled={printBusy||nextGuideIds.length>MAX_PRINT_GUIDES} onClick={()=>void downloadIssuedGuides(nextGuideIds)}>{printBusy?"Generando…":"Descargar última tanda ("+nextGuideIds.length+")"}</button>}
   <button type="button" disabled={!visiblePrintIds.length||printBusy} onClick={()=>setPrintSelected(old=>allPrintVisible?old.filter(id=>!visiblePrintIds.includes(id)):[...new Set([...old,...visiblePrintIds])].slice(0,MAX_PRINT_GUIDES))}>{allPrintVisible?"Deseleccionar visibles":"Seleccionar visibles"}</button>
   <button type="button" disabled={!printSelected.length||printBusy} onClick={()=>setPrintSelected([])}>Deseleccionar todas</button>
   <button type="button" disabled={!printSelected.length||printBusy} onClick={()=>void downloadIssuedGuides(printSelected)}>{printBusy?"Generando PDF…":"Descargar PDF ("+printSelected.length+")"}</button>
   <small role="status">{printSelected.length} seleccionadas{hiddenPrintSelected>0?" · "+hiddenPrintSelected+" fuera del filtro":""} · máximo {MAX_PRINT_GUIDES} por descarga. No registra recepción.</small>
  </section>}
  {active==="Preparar"&&<DeliveryRoutesModule currentUser={currentUser} role={role} statusFilter={["Asignada"]} onPrepared={()=>changeStage("En tránsito")}/>}
  {active==="En tránsito"&&<DeliveryRoutesModule reloadSignal={routesReload} currentUser={currentUser} role={role} statusFilter={["Preparada","En tránsito","Parcialmente entregada"]} onRegisterDelivery={(d)=>setDelivery(d as Dispatch)} onCompletePending={(d)=>setComplement(d as Dispatch)}/>}
  {canArchive&&active==="Entregadas"&&<section style={{border:"1px solid #bfd7e2",borderRadius:12,padding:14,margin:"12px 0 18px",background:"#fff"}}>
  <h3 style={{margin:"0 0 8px"}}>Archivo histórico de guías entregadas</h3>
  
  <div style={{display:"flex",gap:10,alignItems:"end",flexWrap:"wrap"}}>
   <label style={{display:"grid",gap:5,fontWeight:700}}>Filtrar por mes (opcional)<input type="month" value={archiveMonth} onChange={e=>{setArchiveMonth(e.target.value);setArchiveSelected([])}}/></label>
   <button type="button" onClick={()=>{setArchiveMonth("");setArchiveSelected([])}}>Todos los meses</button>
   <button type="button" disabled={!archiveSelectable.length} onClick={()=>setArchiveSelected(old=>archiveAllSelected?old.filter(id=>!archiveSelectable.includes(id)):[...new Set([...old,...archiveSelectable])].slice(0,250))}>{archiveAllSelected?"Deseleccionar las visibles":"Seleccionar todas las visibles"}</button>
   <button type="button" disabled={!archiveSelected.length} onClick={()=>setArchiveSelected([])}>Deseleccionar todas</button>
   <a className="btn" aria-disabled={!archiveSelected.length} onClick={e=>{if(!archiveSelected.length)e.preventDefault()}} href={archiveSelected.length?"/api/reports/deliveries-zip?"+archiveParams.toString():"#"} download>Descargar ZIP ({archiveSelected.length} guías)</a>
  </div>
  <p style={{fontSize:12,margin:"10px 0"}}>Máximo 250 guías por descarga ZIP. <span role="status">{archiveSelected.length} seleccionadas{archiveHiddenSelected>0?` · ${archiveHiddenSelected} fuera del filtro`:""}. </span>{archiveLoading?"Consultando guías entregadas…":`${archiveFiltered.length} guías históricas encontradas`} {archiveError&&`· ${archiveError}`}</p>
  {paperGuide&&<DispatchPaperEvidencePanel key={paperGuide.id} dispatchId={paperGuide.id} guideNumber={paperGuide.number} onClose={()=>setPaperGuide(null)}/>}
  <div style={{maxHeight:430,overflow:"auto",border:"1px solid #e0e9ef",borderRadius:10}}>
   {archiveFiltered.map(g=><div key={g.id} style={{display:"grid",gridTemplateColumns:"30px minmax(150px,1fr) minmax(150px,1fr) minmax(110px,1fr) auto",gap:10,alignItems:"center",padding:10,borderBottom:"1px solid #e2edf2",fontSize:12}}>
    <input type="checkbox" aria-label={"Seleccionar "+g.number} checked={archiveSelected.includes(g.id)} onChange={()=>setArchiveSelected(old=>old.includes(g.id)?old.filter(x=>x!==g.id):old.length>=250?old:[...old,g.id])}/>
    <span><b>{g.number}</b><br/>{g.installation}</span><span>{g.client}<br/><small>{g.contract}</small></span><span>{g.delivered_at?new Date(g.delivered_at).toLocaleDateString("es-CL"):"Sin fecha"}<br/><small>{g.status||"Estado no verificado"}{typeof g.pending_lines==="number"&&g.pending_lines>0?` · ${g.pending_lines} líneas pendientes`:""}</small></span>
    <span style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><a href={`/api/reports/deliveries-zip?dispatch_ids=${g.id}&format=pdf`} target="_blank" rel="noopener noreferrer">PDF</a>{g.paper_eligible&&<button type="button" className="secondary" onClick={()=>setPaperGuide(g)}>Respaldo escaneado</button>}</span>
   </div>)}
   {!archiveLoading&&!archiveFiltered.length&&<p style={{padding:12}}>No hay guías entregadas para los filtros aplicados.</p>}
  </div>
 </section>}
  {active==="Pendientes material"&&<p className="note">Instalaciones con guías parciales y materiales por regularizar. No incluye preparaciones ni guías ya regularizadas.</p>}
  {showRows&&<div style={{border:"1px solid #c8dce8",borderRadius:12,overflowX:"auto",background:"white"}}>{rows.map(d=>{const i=location(d),c=contract(d),cl=client(d),pending=d.dispatch_lines.reduce((s,l)=>s+n(l.pending_qty),0),child=activeComplement(d),childName=child?.internal_number||child?.guide_number;return <div key={d.id} style={rowStyle}>{isPrintSelection&&directIssued(d)?<input type="checkbox" checked={printSelected.includes(d.id)} disabled={printBusy} onChange={()=>togglePrint(d.id)} aria-label={`Seleccionar ${guideName(d)} para imprimir`}/>:isRouteSelection&&routeEligible(d)?<input type="checkbox" checked={selected.includes(d.id)} onChange={()=>toggleSelected(d.id)} aria-label={`Seleccionar ${guideName(d)} para ruta`}/>:active==="Entregadas"?<input type="checkbox" checked={archiveSelected.includes(d.id)} onChange={()=>setArchiveSelected(old=>old.includes(d.id)?old.filter(id=>id!==d.id):[...old,d.id])} aria-label={`Seleccionar ${i.name||guideName(d)}`}/>:isPrintSelection||isRouteSelection?<span aria-hidden="true"/>:null}<div><b>{i.name||"Instalación"}</b><br/><small>{guideName(d)} · {i.city||i.commune||i.region||"Ubicación pendiente"}</small>{active==="Pendientes material"&&child&&<><br/><small><b>Complementaria {childName||"generada"}</b> · {child.status} · pendiente de entrega y firma</small></>}</div><div>{cl.legal_name||"Cliente"}<br/><small>{c.name||"Contrato"}</small></div><div>{d.dispatch_lines.filter(l=>n(l.pending_qty)>0).length||d.dispatch_lines.length} materiales<br/><small>{pending} unidades pendientes</small></div><div><b>{d.status}</b>{active==="Pendientes material"&&<small style={{display:"block"}}>{String(d.observations||"").match(/AJUSTE DE ENTREGA:\s*([^·\n]+)/i)?.[1]?.trim()||"Revisar detalle de la guía"}</small>}</div><div style={{display:"flex",gap:6,justifyContent:"flex-end",flexWrap:"wrap"}}>{deliveryGuideAvailable(d,(d.delivery_route_dispatches||[]).flatMap(r=>r.delivery_routes?[r.delivery_routes]:[]))?<Link className="btn" href={`/despachos/${d.id}/guia`} target="_blank">{isDirectCampaignGuide(d)?"Abrir / imprimir guía":"Ver guía"}</Link>:<small>{DIRECT_CAMPAIGN_GUIDES?"Guía anterior sin preparación habilitada":"Documento pendiente de habilitación en ruta"}</small>}{active==="Entregadas"&&(d.recipient_signature||isUnsignedDelivery(d))&&<a className="btn" href={`/api/reports/deliveries-zip?month=${String(d.delivered_at||d.created_at).slice(0,7)}&dispatch_ids=${d.id}&format=pdf`} download>PDF</a>}{child&&<small>Complementaria: {child.status}</small>}{canOperate&&["Borrador","Pendiente"].includes(d.status)&&<button onClick={()=>doTransition(d,"En preparación")}>Preparar</button>}{directIssued(d)&&canRequestExtraordinary&&campaigns.some(c=>c.id===campaignIdForDispatch(d)&&c.status==="Cerrada"&&c.operational_closed_at)&&<button type="button" className="secondary" onClick={()=>setPaperGuide({id:d.id,number:guideName(d)})}>Digitalizar respaldo firmado</button>}{(directIssued(d)?canRequestExtraordinary:canDeliver)&&d.status==="En tránsito"&&<button onClick={()=>setDelivery(d)}>{String(d.observations||"").includes("MODO RECEPCIÓN DIGITAL")?"Registrar entrega digital":"Registrar entrega física (opcional)"}</button>}{canOperate&&d.status==="Entrega parcial"&&<>{!child&&!d.dispatch_lines.some(l=>n(l.replacement_cancelled_qty)>0)&&<button onClick={()=>setComplement(d)}>Completar entrega</button>}<button className="secondary" onClick={()=>setRegularize(d)}>Regularizar diferencia</button></>}{canOperate&&!hasRoute(d)&&['Borrador','Pendiente','En preparación','Listo para despacho'].includes(d.status)&&<button className="dangerAction" onClick={()=>doTransition(d,"Anulado")}>Anular</button>}</div></div>})}{!rows.length&&<div className="empty" role="status"><b>{refreshingRouteRows?"Actualizando las guías que pasaron a Asignar ruta…":"Sin registros en esta etapa"}</b></div>}</div>}

  {preparing&&<PreparationBeforeGuideModal suggestion={preparing} close={()=>setPreparing(null)} busy={generating===preparing.survey_id} confirm={(lines,reason,mode)=>void generateSuggestion(preparing,lines,reason,mode)}/>}

  {delivery&&<DeliveryRegistrationModal allowDirectUnsigned={directIssued(delivery)} dispatch={delivery} close={()=>setDelivery(null)} done={()=>{setDelivery(null);setRoutesReload(v=>v+1);router.refresh();void loadSuggestions()}}/>}
  {complement&&<ComplementaryDispatchModal dispatch={complement} close={()=>setComplement(null)} done={(id,label,existing)=>{setComplement(null);setNotice(existing?`El saldo de ${guideName(complement)} ya tiene su guía complementaria ${label}. No se creó otra; sigue pendiente de preparar, salir a ruta y registrar receptor y firma.`:`Guía complementaria ${label} generada desde ${guideName(complement)}. La entrega continúa pendiente hasta registrar receptor y firma.`);setRoutesReload(v=>v+1);router.refresh();void loadSuggestions();void id}}/>}
  {regularize&&<RegularizePendingModal dispatch={regularize} canCancel={["Admin Total","Admin"].includes(role)} close={()=>setRegularize(null)} done={(text,closed)=>{setRegularize(null);setNotice(text);setActive(closed?"Entregadas":"Pendientes material");router.refresh();void loadSuggestions()}}/>}
  {routeOpen&&<RoutePreparationModal dispatches={selectedDispatches} users={users} currentUser={currentUser} canAssign={canAssignRoutes} close={()=>setRouteOpen(false)} done={(name)=>{setNextGuideIds([]);setSelected([]);setRouteOpen(false);setNotice(`Ruta guardada: ${name}. Los responsables ya tienen su tarea asignada. Siguiente paso: validar preparación física antes de habilitar las guías e iniciar la ruta.`);changeStage("Preparar");router.refresh()}}/>}
 </section>;
}

function BatchPreparationWorkspace({suggestions,busy,close,confirm}:{suggestions:Suggestion[];busy:boolean;close:()=>void;confirm:(lines:Record<string,{material_id:string;quantity:number}[]>,differenceNote:string,shortfall:Record<string,string>,mode?:"manual"|"digital")=>void}){
 const [showPrintPreview,setShowPrintPreview]=useState(false),[loadedPrintReport,setLoadedPrintReport]=useState<string|null>(null);
 const printFrame=useRef<HTMLIFrameElement>(null);
 const availability=useMemo(()=>{const map=new Map<string,number>();for(const s of suggestions)for(const l of s.lines)map.set(l.material_id,Math.max(map.get(l.material_id)||0,l.available));return map},[suggestions]);
 const [checked,setChecked]=useState<Record<string,boolean>>({}),[editing,setEditing]=useState(""),[adjustments,setAdjustments]=useState<Record<string,number>>({}),[reasons,setReasons]=useState<Record<string,string>>({});
 // Regla de cliente: la propuesta deja cada instalación entera o pendiente entera; un parcial vale con motivo.
 const proposed=useMemo(()=>allocateWholeSites(suggestions,availability),[suggestions,availability]);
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
 const siteCheck=(s:Suggestion)=>classifySite(s.lines,prepared[s.survey_id]||[]);
 const shortReasonKey=(s:Suggestion)=>siteCheck(s).kind==="partial"?s.survey_id+":motivo":"";
 const siteProblem=(s:Suggestion)=>{if(DIRECT_CAMPAIGN_GUIDES&&siteCheck(s).kind==="partial")return `${s.installation_name}: deja la instalación completamente preparada o pendiente entera.`;const key=shortReasonKey(s);return preparationViolation(siteCheck(s),key?reasons[key]:"",s.installation_name)};
 const blockedSites=suggestions.filter(s=>siteProblem(s));
 const shortfall:Record<string,string>=Object.fromEntries(suggestions.flatMap(s=>{const key=shortReasonKey(s);return key&&reasons[key]?.trim()?[[s.survey_id,reasons[key].trim()]]:[]}));
 const allChecked=suggestions.length>0&&suggestions.every(s=>checked[s.survey_id]);
 const distinctClients=new Set(suggestions.map(s=>s.client_id)).size;const distinctCampaigns=new Set(suggestions.map(s=>s.campaign_id)).size;
 const audit=suggestions.flatMap(s=>s.lines.filter(l=>qty(s,l.material_id)!==baseline(s,l.material_id)).map(l=>s.client_name+" / "+s.campaign_name+" / "+s.installation_name+" / "+l.name+": "+baseline(s,l.material_id)+" → "+qty(s,l.material_id)+(reasons[s.survey_id+":"+l.material_id]?" ("+reasons[s.survey_id+":"+l.material_id]+")":""))).join("; ");
 const [issueQuestion,setIssueQuestion]=useState(false);
 const [view,setView]=useState<"sites"|"materials">("materials"),[sitePage,setSitePage]=useState(0),[materialPage,setMaterialPage]=useState(0),[query,setQuery]=useState(""),[materialQuery,setMaterialQuery]=useState(""),[expandedMaterial,setExpandedMaterial]=useState("");
 const readySites=suggestions.filter(s=>siteCheck(s).kind==="complete");
 const confirmed=readySites.filter(s=>checked[s.survey_id]).length;
 const matching=suggestions.filter(s=>[s.installation_name,s.client_name,s.contract_name,s.campaign_name].some(x=>normalize(x).includes(normalize(query))));
 const preparedCatalog=catalog.filter(m=>(totals.get(m.id)||0)>0);
 const printPreview=total>0?buildPreparationConsolidated(suggestions,prepared):null;
 const printReady=printPreview!==null&&loadedPrintReport===printPreview&&!blockedSites.length&&!overStock;
 const matchingMaterials=preparedCatalog.filter(m=>normalize(m.name+" "+m.unit).includes(normalize(materialQuery)));
 const pageSize=8,sitePages=Math.max(1,Math.ceil(matching.length/pageSize)),materialPages=Math.max(1,Math.ceil(matchingMaterials.length/pageSize)),sp=Math.min(sitePage,sitePages-1),mp=Math.min(materialPage,materialPages-1);
 const confirmSite=(s:Suggestion)=>{const problem=siteProblem(s);if(problem){alert(problem);return;}setChecked(c=>({...c,[s.survey_id]:true}));setEditing("");if(DIRECT_CAMPAIGN_GUIDES&&suggestions.every(row=>row.survey_id===s.survey_id||checked[row.survey_id])){setView("materials");setIssueQuestion(true);}};
 return <div className="batchPrep">
  <header className="batchPrepHeader"><div><h2>Preparar campaña</h2>{DIRECT_CAMPAIGN_GUIDES&&<p className="directPrepLabel">Entrega directa · firma manuscrita, sin ruta</p>}<small>{suggestions[0]?.campaign_name||"Campaña"} · {distinctClients} clientes · {suggestions.length} instalaciones</small></div><OperationalBack depth={2}><button type="button" className="batchSecondary" disabled={busy} onClick={close}>← Volver</button></OperationalBack></header>
  <div className="batchPrepSummary"><div><small>Preparación confirmada</small><b>{confirmed}/{readySites.length}</b></div><div><small>Productos para cargar</small><b>{preparedCatalog.length}</b></div><div><small>Unidades preparadas</small><b>{total}</b></div></div>
  {DIRECT_CAMPAIGN_GUIDES&&allChecked&&<p className="note" role="status">Cantidades confirmadas y bloqueadas para esta generación. Si necesitas corregirlas, vuelve a Preparación antes de emitir las guías.</p>}
  <div className="batchPrepProgress" role="progressbar" aria-label="Instalaciones confirmadas" aria-valuemin={0} aria-valuemax={Math.max(1,readySites.length)} aria-valuenow={confirmed}><span style={{width:(readySites.length?confirmed/readySites.length*100:0)+"%"}}/></div>
  <div className="batchPrepToolbar"><div className="batchPrepTabs" role="group" aria-label="Vista de preparación"><button type="button" className="batchSecondary" aria-pressed={view==="sites"} onClick={()=>setView("sites")}>Instalaciones ({suggestions.length})</button><button type="button" className="batchSecondary" aria-pressed={view==="materials"} onClick={()=>setView("materials")}>Consolidado ({preparedCatalog.length})</button></div><div className="batchPrepTabs" role="group" aria-label="Impresión de preparación"><button type="button" className="batchConfirm" disabled={busy||!printReady} onClick={()=>printFrame.current?.contentWindow?.print()}>Imprimir consolidado</button><button type="button" className="batchSecondary" disabled={!printPreview} aria-expanded={showPrintPreview} onClick={()=>setShowPrintPreview(v=>!v)}>{showPrintPreview?"Ocultar vista previa":"Ver vista previa"}</button></div></div>
  {DIRECT_CAMPAIGN_GUIDES&&<div className="directPrepFlow" role="status"><strong>1. Imprimir consolidado</strong><span>2. Confirmar preparación física</span><span>3. Elegir registro manual o digital</span></div>}
  {!printReady&&<p className="note" role="status">{!total?"Impresión de consolidado no disponible: no hay existencias para preparar una instalación completa. Revisa Abastecimiento.":overStock||blockedSites.length?"Ajusta las cantidades y las instalaciones incompletas para habilitar la impresión.":"Preparando el documento para impresión…"}</p>}
  {printPreview&&<section aria-label="Vista previa del consolidado" className="batchPrintPreview" aria-hidden={!showPrintPreview} style={showPrintPreview?undefined:{position:"absolute",left:-10000,top:0,width:800,height:1,overflow:"hidden",pointerEvents:"none"}}>
   {showPrintPreview&&<strong>Vista previa del consolidado de bodega</strong>}
   <iframe ref={printFrame} key={printPreview} onLoad={()=>setLoadedPrintReport(printPreview)} tabIndex={showPrintPreview?0:-1} title="Consolidado de preparación para bodega" sandbox="allow-same-origin allow-modals" srcDoc={printPreview}/>
  </section>}
  {view==="sites"?<>
   <div className="batchPrepToolbar"><label className="batchSearch"><span>Buscar instalación, cliente o campaña</span><input value={query} onChange={e=>{setQuery(e.target.value);setSitePage(0)}} placeholder="Buscar instalación, cliente o campaña"/></label></div>
   <div className="batchSiteList">{matching.slice(sp*pageSize,(sp+1)*pageSize).map(s=>{
    const count=prepared[s.survey_id]?.length||0,hasDifference=s.lines.some(l=>qty(s,l.material_id)!==baseline(s,l.material_id)),open=editing===s.survey_id;
    return <article key={s.survey_id} className="batchSite">
     <div className="batchSiteRow"><div className="batchSiteIdentity"><b>{s.installation_name}</b><small>{s.client_name} · {s.contract_name} · {s.campaign_name}</small></div><div className="batchSiteStatus"><b>{siteCheck(s).kind==="empty"?"Pendiente entera":checked[s.survey_id]?"Confirmada":"Por revisar"}</b><small>{count} {count===1?"producto":"productos"}{siteCheck(s).kind==="partial"?(reasons[shortReasonKey(s)]?.trim()?" · Parcial con motivo":" · Incompleta: falta motivo"):""}{count===0?" · Pendiente entera":""}</small></div><div className="batchSiteActions">
      <button type="button" className="batchSecondary" disabled={busy||allChecked||siteCheck(s).kind==="empty"} onClick={()=>{setAdjustments(prev=>({...prev,...Object.fromEntries(s.lines.map(l=>[s.survey_id+":"+l.material_id,0]))}));setChecked({});setIssueQuestion(false);}}>Dejar pendiente entera</button>
      <button type="button" className="batchSecondary" disabled={busy||(DIRECT_CAMPAIGN_GUIDES&&allChecked)} aria-expanded={open} onClick={()=>{setEditing(open?"":s.survey_id);}}>{open?"Cerrar detalle":hasDifference?"Editar diferencia":"Diferencia / detalle"}</button>
     </div></div>
     {open&&<div className="batchDifference"><div className="batchDifferenceHead"><b>Materiales de {s.installation_name}</b><small>Si falta material, déjala pendiente entera. Las demás instalaciones completas conservan su preparación.</small></div>{s.lines.map(l=><div className="batchDifferenceRow" key={l.material_id}><span><b>{l.name}</b><small>{l.unit} · Necesidad {l.pending} · Previsto {baseline(s,l.material_id)}</small></span><label>Preparado<input aria-label={"Preparado "+l.name} type="number" min="0" max={maxPreparedForSite(s,l)} step="any" disabled={busy} value={qty(s,l.material_id)} onChange={e=>{setAdjustments(a=>({...a,[s.survey_id+":"+l.material_id]:Math.max(0,Math.min(maxPreparedForSite(s,l),Number(e.target.value)||0))}));setChecked(c=>({...c,[s.survey_id]:false}));}}/></label><span className="batchShortage">Faltan <b>{Math.max(0,l.pending-qty(s,l.material_id))}</b></span></div>)}{shortReasonKey(s)&&<label className="batchReason">Motivo del faltante (obligatorio)<input disabled={busy} value={reasons[shortReasonKey(s)]||""} onChange={e=>{const key=shortReasonKey(s);setReasons(r=>({...r,[key]:e.target.value}));setChecked(c=>({...c,[s.survey_id]:false}));}}/></label>}{siteProblem(s)&&<p className="warning" role="alert">{siteProblem(s)}</p>}<button className="batchSecondary" type="button" disabled={busy} onClick={()=>setEditing("")}>Guardar revisión de cantidades</button></div>}
    </article>})}{!matching.length&&<p>Sin instalaciones coincidentes.</p>}</div>
   <div className="batchPager"><small>{matching.length} instalaciones · {sp+1}/{sitePages}</small><button type="button" className="batchSecondary" disabled={sp===0} onClick={()=>{setSitePage(sp-1);setEditing("")}}>Anterior</button><button type="button" className="batchSecondary" disabled={sp+1>=sitePages} onClick={()=>{setSitePage(sp+1);setEditing("")}}>Siguiente</button></div>
  </>:<>
   <label className="batchSearch"><span>Buscar material</span><input value={materialQuery} onChange={e=>{setMaterialQuery(e.target.value);setMaterialPage(0)}} placeholder="Buscar material"/></label>
   <div className="batchMaterialList"><div className="batchMaterialHead"><span>Material</span><span>Total preparado</span><span>Destino</span></div>{matchingMaterials.slice(mp*pageSize,(mp+1)*pageSize).map(m=>{const destinations=suggestions.filter(s=>qty(s,m.id)>0),open=expandedMaterial===m.id;return <article className="batchMaterial" key={m.id}><div className="batchMaterialRow"><span><b>{m.name}</b><small>{m.unit}</small></span><b>{totals.get(m.id)||0}</b><button type="button" className="batchSecondary" aria-expanded={open} onClick={()=>setExpandedMaterial(open?"":m.id)}>{destinations.length} inst. {open?"−":"+"}</button></div>{open&&<div className="batchDestinationList">{destinations.map(s=><div key={s.survey_id}><span><b>{s.installation_name}</b><small>{s.client_name} · {s.campaign_name}</small></span><b>{qty(s,m.id)}</b></div>)}{!destinations.length&&<small>Sin cantidades preparadas.</small>}</div>}</article>})}</div>
   <div className="batchPager"><small>{matchingMaterials.length} materiales · {mp+1}/{materialPages}</small><button type="button" className="batchSecondary" disabled={mp===0} onClick={()=>{setMaterialPage(mp-1);setExpandedMaterial("")}}>Anterior</button><button type="button" className="batchSecondary" disabled={mp+1>=materialPages} onClick={()=>{setMaterialPage(mp+1);setExpandedMaterial("")}}>Siguiente</button></div>
  </>}
  {blockedSites.length>0&&<p className="warning" role="alert">{blockedSites.length===1?"Una instalación sale incompleta":`${blockedSites.length} instalaciones salen incompletas`} : {blockedSites.map(s=>s.installation_name).join(", ")}. Corrige las cantidades o déjala pendiente entera antes de confirmar.</p>}
  {DIRECT_CAMPAIGN_GUIDES&&allChecked&&suggestions.some(s=>s.lines.some(l=>qty(s,l.material_id)<l.pending))&&<section className="note" aria-label="Saldo no abastecido"><b>Saldo no abastecido · no se incluye en las guías</b><ul>{suggestions.flatMap(s=>s.lines.filter(l=>qty(s,l.material_id)<l.pending).map(l=><li key={s.survey_id+":"+l.material_id}>{s.installation_name} · {l.name}: {l.pending-qty(s,l.material_id)} {l.unit} pendientes{shortfall[s.survey_id]?` · ${shortfall[s.survey_id]}`:""}</li>))}</ul></section>}
  {overStock&&<p className="warning" role="alert">Las cantidades superan las existencias disponibles. Ajusta los pedidos antes de continuar.</p>}
  {!total&&<p className="warning" role="status">No hay materiales disponibles para generar guías en esta selección.</p>}
  <footer className="batchPrepFooter"><span role="status">{allChecked?"Preparación de campaña confirmada":readySites.length+" instalaciones completas para preparar"}<small>{suggestions.length-readySites.length} instalaciones pendientes enteras · una guía por instalación completa.</small></span>{!allChecked?<button type="button" className="batchConfirm" disabled={busy||!readySites.length||!total||overStock||blockedSites.length>0} onClick={()=>{setChecked(Object.fromEntries(suggestions.map(s=>[s.survey_id,true])));setEditing("");setView("materials");setIssueQuestion(true);}}>Confirmar preparación de la campaña</button>:<div className="batchPrepTabs">{!issueQuestion&&<button type="button" className="batchConfirm" disabled={busy||!total||overStock||blockedSites.length>0} onClick={()=>setIssueQuestion(true)}>Generar guías</button>}<button type="button" className="batchSecondary" disabled={busy} onClick={()=>{setChecked({});setIssueQuestion(false);setView("sites");}}>Volver a revisar</button></div>}{issueQuestion&&allChecked&&<section className="panel directPrepQuestion" role="group" aria-label="Confirmar generación de guías"><h3>{DIRECT_CAMPAIGN_GUIDES?"Elige cómo registrar las guías de esta campaña":"¿Desea generar todas las guías de esta campaña?"}</h3><p>Se emitirán {readySites.length} guías; {suggestions.length-readySites.length} instalaciones quedan pendientes.</p>{DIRECT_CAMPAIGN_GUIDES&&<p>Sin asignar ruta. Se imprimen para firma manuscrita y digitalización posterior.</p>}{DIRECT_CAMPAIGN_GUIDES?<><button type="button" className="batchConfirm" disabled={busy||!allChecked||!total||overStock||blockedSites.length>0} onClick={()=>confirm(prepared,audit,shortfall,"manual")}>{busy?"Generando guías…":"Registro manual · emitir y cerrar proceso"}</button><button type="button" className="batchSecondary" disabled={busy||!allChecked||!total||overStock||blockedSites.length>0} onClick={()=>confirm(prepared,audit,shortfall,"digital")}>Registro digital · emitir guías</button><p className="note">Manual: cierre operativo cuando todas están cubiertas, firma en papel después. Digital: registrar recepción en el formulario.</p></>:<button type="button" className="batchConfirm" disabled={busy||!allChecked||!total||overStock||blockedSites.length>0} onClick={()=>confirm(prepared,audit,shortfall)}>{busy?"Generando guías…":"Sí, generar todas las guías ("+readySites.length+")"}</button>}<button type="button" className="batchSecondary" disabled={busy} onClick={()=>{setIssueQuestion(false);setChecked({})}}>Cancelar</button></section>}</footer>
 </div>;
}


 function ComplementaryDispatchModal({dispatch,close,done}:{dispatch:Dispatch;close:()=>void;done:(id:string,label:string,existing:boolean)=>void}){
 const [pending,start]=useTransition();const lines=dispatch.dispatch_lines.filter(line=>n(line.pending_qty)>0);
 const confirm=()=>start(async()=>{try{const result=await createComplementaryDispatch({parentDispatchId:dispatch.id});if(!result.ok){alert(result.message);return}done(result.id,result.label,result.existing)}catch(e:any){alert(e?.message||"No se pudo generar la guía complementaria. Intenta nuevamente.")}});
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

function RegularizePendingModal({dispatch,canCancel,close,done}:{dispatch:Dispatch;canCancel:boolean;close:()=>void;done:(text:string,closed:boolean)=>void}){
 const [kind,setKind]=useState<"warehouse_return"|"damage"|"unlocated"|"site_excess">("warehouse_return"),[lineId,setLineId]=useState(""),[quantity,setQuantity]=useState(""),[reason,setReason]=useState(""),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const lock=useRef(false),attempt=useRef<{key:string;id:string}|null>(null);
 const lines=dispatch.dispatch_lines.filter(l=>n(l.pending_qty)>0);
 const selected=lines.find(l=>l.id===lineId)||lines[0];
 const physical=n(selected?.pending_qty),replacement=Math.max(0,n(selected?.required_qty)-n(selected?.delivered_qty)-n(selected?.replacement_cancelled_qty));
 const max=kind==="site_excess"?replacement:physical;
 const needsPhysicalConfirmation=kind==="warehouse_return"||kind==="damage";
 const submit=async()=>{
  if(lock.current)return;
  const q=Number(quantity),why=reason.trim();
  if(!selected||!Number.isSafeInteger(q)||q<1||q>max)return setError("Indica una cantidad entera dentro del saldo de esta línea.");
  if(why.length<5||why.length>500)return setError("Escribe el motivo (entre 5 y 500 caracteres).");
  if(needsPhysicalConfirmation&&!checked)return setError("Confirma la comprobación física antes de guardar.");
  const key=JSON.stringify([selected.id,kind,q,why]);
  if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};
  lock.current=true;setBusy(true);setError("");
  try{
   const r=await regularizeDispatchLine({requestId:attempt.current.id,dispatchId:dispatch.id,lineId:selected.id,kind,quantity:q,reason:why});
   if(!r.ok){setError(r.message);return;}
   const message=kind==="unlocated"?"Diferencia de carga por validar. El saldo y el stock no cambiaron.":kind==="site_excess"?"Reposición cancelada por exceso. La custodia física sigue pendiente hasta comprobar su destino.":kind==="damage"?"Merma registrada. No se abonó stock.":"Retorno confirmado a bodega. Se abonó el stock una sola vez.";
   done(message,r.closed);
  }catch(e){setError(e instanceof Error?e.message:"No se pudo registrar la regularización. Puedes reintentar sin duplicarla.");}
  finally{lock.current=false;setBusy(false);}
 };
 return <div className="modalBg"><div className="modal" style={{maxWidth:760,width:"94vw"}}><div className="modalHead"><div><h2>Regularizar una línea</h2><p>{guideName(dispatch)} · No modifica lo firmado ni lo recibido.</p></div><button onClick={close} disabled={busy}>Cerrar</button></div>
 <div className="compactFields"><label className="grow2">Material<select value={selected?.id||""} onChange={e=>{setLineId(e.target.value);setQuantity("");setChecked(false);setError("")}} disabled={busy}>{lines.map(l=><option key={l.id} value={l.id}>{l.materials?.name||"Material"} · {n(l.pending_qty)} pendiente(s)</option>)}</select></label>
 <label>Registrar<select value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setQuantity("");setChecked(false);setError("")}} disabled={busy}><option value="warehouse_return">Retorno confirmado a bodega</option><option value="damage">Merma comprobada</option><option value="unlocated">No encontrado: diferencia por validar</option>{canCancel&&<option value="site_excess">Exceso en instalación: no reponer</option>}</select></label>
 <label>Cantidad<input type="number" min="1" step="1" max={max} value={quantity} onChange={e=>setQuantity(e.target.value)} disabled={busy}/></label>
 <label className="grow2">Motivo escrito<textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={500} disabled={busy}/></label></div>
 <p className="note">Custodia pendiente: {physical}. Reposición cancelada: {n(selected?.replacement_cancelled_qty)}. {kind==="site_excess"?"No declara retorno ni quita custodia.":kind==="unlocated"?"No declara pérdida ni devuelve existencias.":""}</p>
 {needsPhysicalConfirmation&&<label><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)} disabled={busy}/> {kind==="warehouse_return"?"Confirmo que la cantidad indicada ya ingresó físicamente a bodega.":"Confirmo que la merma y su cantidad fueron comprobadas."}</label>}
 {error&&<p role="alert" className="formError">{error}</p>}<div style={{display:"flex",justifyContent:"flex-end",gap:7,marginTop:12}}><button className="secondary" onClick={close} disabled={busy}>Cancelar</button><button onClick={()=>void submit()} disabled={busy||!selected}>{busy?"Guardando…":"Confirmar operación"}</button></div></div></div>;
}
