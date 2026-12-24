"use client";
import {OperationalBack} from "@/components/OperationalBack";
import {useEffect,useMemo,useState} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {closeCampaign} from "@/app/actions";
import {siteCampaignPeriodName,supportsCampaignCoverage} from "@/lib/campaign-installation-period";
import {createRegionalCampaign,loadInstallationCampaignPeriods} from "@/app/campaign-create-actions";
import {forceCloseCampaign,justifyCampaignInstallation,editCampaignPlan} from "@/app/campaign-actions";
import {deleteCampaignSafe} from "@/app/delete-campaign-action";
import type {ClientInstallationGroup} from "@/components/modules/ClientInstallationsModule";
import SurveyLinkControl from "@/components/modules/SurveyLinkControl";
import {syncOpenCampaignMaterials} from "@/app/material-profile-actions";
import {isDirectPlan,normalizedSearch,isMonthlyPlan,campaignPlan,campaignCoverage,coverageMonthsEs} from "@/lib/campaign-plan";
import DispatchContextSearch from "./DispatchContextSearch";
import {contextTag,installationSearchContext,matchesDispatchContext,type DispatchTag,type DispatchContextRecord} from "@/lib/dispatch-search";
type CampaignInstallation={id?:string;installation_id?:string;status:string;justification?:string|null;installations?:{id?:string;name?:string|null;region?:string|null;city?:string|null;commune?:string|null;contracts?:{name?:string|null;clients?:{id?:string;legal_name?:string|null}|null}|null}|null};
type CampaignRow={id:string;label:string;status:string;created_at:string;operational_closed_at?:string|null;contracts?:{name?:string|null;clients?:{legal_name?:string|null}|null}|null;campaign_installations?:CampaignInstallation[]};
type FlatInstallation={region:string;city:string;commune:string;clientId:string;client:string;contractId:string;contract:string;installation:any};
type ViewFilter="all"|"pending"|"progress"|"done";
const campaignInfo=(label:string)=>{try{const value=JSON.parse(label);return typeof value?.name==="string"?value:{name:label,periodicity:"No indicada",clientCount:null}}catch{return{name:label,periodicity:"No indicada",clientCount:null}}};
const clean=(value?:string|null)=>String(value||"").trim();
const normalizeText=(value?:string|null)=>clean(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-CL").replace(/[’'`´\"“”._/\\-]+/g," ").replace(/[^a-z0-9]+/g," ").replace(/\s+/g," ").trim();
const labelScore=(value:string)=>(/[áéíóúüñ]/i.test(value)?4:0)+(value!==value.toUpperCase()?2:0)+(value.length?1:0);
const canonicalOptions=(values:string[])=>[...values.reduce((map,value)=>{const key=normalizeText(value);if(!key)return map;const current=map.get(key);if(!current||labelScore(value)>labelScore(current))map.set(key,value);return map},new Map<string,string>()).values()].sort((a,b)=>a.localeCompare(b,"es"));
const regionName=(value?:string|null)=>clean(value)||"Sin región";
const statusKey=(value?:string|null)=>{const s=clean(value).toLocaleLowerCase("es-CL");if(s.includes("complet")||s.includes("tomad"))return"done";if(s.includes("justific"))return"justified";if(s.includes("proceso")||s.includes("inici"))return"progress";return"pending"};
const statusLabel=(value?:string|null)=>statusKey(value)==="done"?"Toma completada":statusKey(value)==="progress"?"Toma en proceso":statusKey(value)==="justified"?"Justificada":"Pendiente de toma";

function CoverageBadge({months,excluded=false}:{months?:number|null;excluded?:boolean}){
 const unit=months===1?"1 mes":months?`${months} meses`:"período no definido";
 const palette=excluded?{background:"#fff2d8",color:"#673400",borderColor:"#bc7826"}:months===1?{background:"#e4f3ff",color:"#103c62",borderColor:"#5d96c1"}:{background:"#e3f4ec",color:"#143e2e",borderColor:"#56957a"};
 return <span style={{...palette,display:"inline-block",borderStyle:"solid",borderWidth:1,borderRadius:8,padding:"2px 7px",fontSize:"0.85em",fontWeight:700}}>{excluded?"No incluida · ":""}{months?`Abastecimiento para ${unit}`:"Sin periodicidad definida"}</span>;
}

function CampaignCreateSubmit({disabled,pending}:{disabled:boolean;pending:boolean}){
 return <button type="submit" disabled={disabled||pending} aria-busy={pending}>{pending?"Creando campaña…":"Crear campaña"}</button>;
}

export default function CampaignsModule({campaigns,clients,onOpenSurveys}:{campaigns:CampaignRow[];clients:ClientInstallationGroup[];onOpenSurveys?:(campaignId:string,installationId?:string)=>void}){
 const router=useRouter();
 const searchParams=useSearchParams();
 const selectedCampaignId=searchParams.get("campana")||"";
 const [creatingCampaign,setCreatingCampaign]=useState(false),[showNew,setShowNew]=useState(false),[selectedInstallationIds,setSelectedInstallationIds]=useState<string[]>([]),[adminCampaign,setAdminCampaign]=useState<string|null>(null),[viewFilter,setViewFilter]=useState<ViewFilter>("all"),[campaignMessage,setCampaignMessage]=useState(""),[deletingCampaign,setDeletingCampaign]=useState<string|null>(null);
 const [campaignMode,setCampaignMode]=useState<""|"survey"|"direct">("");
 const [coverageMonths,setCoverageMonths]=useState(4);
 const [coverageYear,setCoverageYear]=useState(()=>new Intl.DateTimeFormat("es-CL",{year:"numeric",timeZone:"America/Santiago"}).format(new Date()));
 const [coverageMonth,setCoverageMonth]=useState("");
 const startMonth=coverageYear+"-"+coverageMonth,selectedCoverage=campaignCoverage(startMonth,coverageMonths);
 const [sitePeriods,setSitePeriods]=useState<Record<string,number[]>>({});
 const [periodRead,setPeriodRead]=useState<{pending:boolean;error:string|null}>({pending:true,error:null});
 useEffect(()=>{if(!showNew||!campaignMode)return;let current=true;setPeriodRead({pending:true,error:null});
  void loadInstallationCampaignPeriods().then(r=>{if(current){setSitePeriods(r.periods);setPeriodRead({pending:false,error:r.error})}}).catch(()=>{if(current)setPeriodRead({pending:false,error:"No se pudieron cargar las periodicidades."})});return()=>{current=false};
 },[showNew,campaignMode]);
 const [syncing,setSyncing]=useState(false),[editingPlan,setEditingPlan]=useState(false);
 async function syncCampaign(id:string){if(syncing)return;setSyncing(true);setCampaignMessage("");try{const r=await syncOpenCampaignMaterials({campaignId:id});setCampaignMessage(r.message);router.refresh()}catch{setCampaignMessage("No se pudo confirmar la actualización. Recarga y verifica antes de repetir.")}finally{setSyncing(false)}}
 const [listStatus,setListStatus]=useState<"Abierta"|"Cerrada">("Abierta");
 const [listQuery,setListQuery]=useState(""),[listTags,setListTags]=useState<DispatchTag[]>([]),[listPage,setListPage]=useState(0);
 const [siteTags,setSiteTags]=useState<DispatchTag[]>([]),[search,setSearch]=useState(""),[sitePage,setSitePage]=useState(0),[showSelected,setShowSelected]=useState(false);
 useEffect(()=>{const open=()=>{if(selectedCampaignId||showNew)return;setSelectedInstallationIds([]);setCampaignMessage("");setCampaignMode("");setSiteTags([]);setSearch("");setSitePage(0);setShowSelected(false);setShowNew(true)};window.addEventListener("alemsi:tour-new-campaign",open);return()=>window.removeEventListener("alemsi:tour-new-campaign",open)},[selectedCampaignId,showNew]);
 async function submitCampaign(event: React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(creatingCampaign)return;
  setCreatingCampaign(true);
  setCampaignMessage("Guardando campaña y verificando instalaciones…");
  try{
   const result=await createRegionalCampaign(new FormData(event.currentTarget));
   setCampaignMessage(result.message);
   if(result.ok){
    setShowNew(false);
    setSelectedInstallationIds([]);
    router.refresh();
   }
  }catch{
   setCampaignMessage("Ocurrió un error de conexión. Comprueba si la campaña se creó antes de volver a intentarlo.");
  }finally{
   setCreatingCampaign(false);
  }
 }
 const occupied=useMemo(()=>{const m=new Map<string,{campaign:string;status:string}>();for(const c of campaigns.filter(x=>x.status==="Abierta")){for(const item of c.campaign_installations||[]){const id=item.installation_id||item.installations?.id;if(id)m.set(id,{campaign:campaignInfo(c.label).name,status:item.status});}}return m},[campaigns]);
 const flat=useMemo<FlatInstallation[]>(()=>clients.flatMap(client=>(client.contracts||[]).flatMap(contract=>(contract.installations||[]).map(installation=>({region:regionName(installation.region),city:clean(installation.city)||clean(installation.commune)||"Sin ciudad",commune:clean(installation.commune)||clean(installation.city)||"Sin comuna",clientId:client.id,client:client.legal_name,contractId:contract.id,contract:contract.name,installation})))),[clients]);
 const siteContext=(x:FlatInstallation):DispatchContextRecord=>{const busy=occupied.get(x.installation.id);const rec=installationSearchContext({...x.installation,region:x.region,city:x.city},{id:x.contractId,name:x.contract},{id:x.clientId,legal_name:x.client});return {...rec,tags:[...rec.tags,...contextTag("status",busy?"occupied":"available",busy?"En campaña activa":"Disponible"),...(busy?contextTag("campaign",busy.campaign,busy.campaign):[])]}};
 const matchingSearch=flat.filter(x=>matchesDispatchContext(siteContext(x),siteTags,search));
 const canSelectSite=(id:string)=>!occupied.has(id)&&!periodRead.pending&&!periodRead.error&&supportsCampaignCoverage(sitePeriods[id],coverageMonths);
 const configuredPeriod=(id:string)=>sitePeriods[id]?.map(siteCampaignPeriodName).join(" + ")||"";
 const visible=matchingSearch;
 const sitePages=Math.max(1,Math.ceil(visible.length/12)),sitePg=Math.min(sitePage,sitePages-1);
 const displayed=visible.slice(sitePg*12,(sitePg+1)*12);
 const visibleGroups=useMemo(()=>{const map=new Map<string,Map<string,{id:string;legal_name:string;contracts:Map<string,{id:string;name:string;installations:any[]}>}>>();for(const row of displayed){if(!map.has(row.region))map.set(row.region,new Map());const cm=map.get(row.region)!;if(!cm.has(row.clientId))cm.set(row.clientId,{id:row.clientId,legal_name:row.client,contracts:new Map()});const c=cm.get(row.clientId)!;if(!c.contracts.has(row.contractId))c.contracts.set(row.contractId,{id:row.contractId,name:row.contract,installations:[]});c.contracts.get(row.contractId)!.installations.push(row.installation)}return[...map.entries()].map(([region,cm])=>({region,clients:[...cm.values()].map(c=>({...c,contracts:[...c.contracts.values()]}))}))},[displayed]);
 const selectedUniverse=useMemo(()=>flat.filter(x=>selectedInstallationIds.includes(x.installation.id)&&canSelectSite(x.installation.id)),[flat,selectedInstallationIds,sitePeriods,coverageMonths,periodRead,occupied]);const selectedClientCount=new Set(selectedUniverse.map(x=>x.client)).size,selectedRegionCount=new Set(selectedUniverse.map(x=>x.region)).size;const visibleAvailableIds=visible.filter(x=>canSelectSite(x.installation.id)).map(x=>x.installation.id);
 const selectVisibleAvailable=()=>setSelectedInstallationIds(current=>[...new Set([...current,...visibleAvailableIds])]);const clearVisibleSelection=()=>setSelectedInstallationIds(current=>current.filter(id=>!visibleAvailableIds.includes(id)));const toggle=(id:string)=>{if(!canSelectSite(id))return;setSelectedInstallationIds(c=>c.includes(id)?c.filter(x=>x!==id):[...c,id])};const toggleGroup=(ids:string[])=>setSelectedInstallationIds(current=>{const available=ids.filter(id=>canSelectSite(id)),all=available.length>0&&available.every(id=>current.includes(id));return all?current.filter(id=>!available.includes(id)):[...new Set([...current,...available])]});const resetFilters=()=>{setSiteTags([]);setSearch("");setSitePage(0)};
 async function removeCampaign(id:string,name:string){if(!window.confirm(`¿Eliminar definitivamente la campaña ${name}? Esta acción elimina sus levantamientos de prueba y no se puede deshacer.`))return;setDeletingCampaign(id);setCampaignMessage("Eliminando campaña...");const fd=new FormData();fd.set("campaign_id",id);fd.set("confirmation","ELIMINAR");try{const r=await deleteCampaignSafe(fd);if(!r?.ok){setCampaignMessage(r?.error||"No fue posible eliminar la campaña");return}setCampaignMessage(r.message||"Campaña eliminada correctamente");window.location.reload()}catch(e:any){setCampaignMessage(e?.message||"No fue posible eliminar la campaña")}finally{setDeletingCampaign(null)}}
 const previousCampaign=campaigns.find(c=>!["Anulada","Cancelada"].includes(c.status)&&campaignPlan(c.label).months===coverageMonths&&Boolean(c.campaign_installations?.length));
 const previousSiteIds=[...new Set((previousCampaign?.campaign_installations||[]).map(i=>i.installation_id||i.installations?.id).filter((id):id is string=>Boolean(id)))];
 const previousEligible=previousSiteIds.filter(id=>flat.some(x=>x.installation.id===id)&&canSelectSite(id));
 const copyPreviousSelection=()=>{setSelectedInstallationIds(current=>[...new Set([...current,...previousEligible])]);setCampaignMessage(`Se recuperaron ${previousEligible.length} instalaciones disponibles de la campaña anterior. Revisa la selección antes de crear.`);};
 const selectedCampaign=campaigns.find(c=>c.id===selectedCampaignId)||null;
 const campaignRecords=(c:CampaignRow):DispatchContextRecord[]=>{const common=[...contextTag("campaign",c.id,campaignInfo(c.label).name),...contextTag("status",c.status,c.status)];return c.campaign_installations?.length?c.campaign_installations.map(x=>{const i=x.installations||{},cl=i.contracts?.clients||{};const r=installationSearchContext({...i,id:x.installation_id||i.id},{name:i.contracts?.name},cl);return {text:campaignInfo(c.label).name+" "+r.text,tags:[...common,...r.tags]}}):[{text:campaignInfo(c.label).name,tags:common}]};
 const listFiltered=campaigns.filter(c=>c.status===listStatus&&campaignRecords(c).some(r=>matchesDispatchContext(r,listTags,listQuery)));
 const listPageCount=Math.max(1,Math.ceil(listFiltered.length/12)),safePage=Math.min(listPage,listPageCount-1);
 if(selectedCampaign){
  const info=campaignInfo(selectedCampaign.label),detailMonths=campaignPlan(selectedCampaign.label).months,u=selectedCampaign.campaign_installations||[];
  const total=u.length,completed=u.filter(x=>statusKey(x.status)==="done").length,justified=u.filter(x=>statusKey(x.status)==="justified"||(!String(x.status).includes("Completada")&&!!x.justification?.trim())).length,pending=u.filter(x=>statusKey(x.status)==="pending"&&!x.justification?.trim()).length,inProgress=Math.max(total-completed-justified-pending,0);
  const filtered=u.filter(x=>viewFilter==="all"||(viewFilter==="pending"?statusKey(x.status)==="pending"&&!x.justification?.trim():statusKey(x.status)===viewFilter));
  const byRegion=[...new Set(filtered.map(x=>regionName(x.installations?.region)))].sort((a,b)=>a.localeCompare(b,"es")).map(region=>({region,items:filtered.filter(x=>regionName(x.installations?.region)===region)}));
  const adminOpen=adminCampaign===selectedCampaign.id;
  return <section className="panel campaignModule campaignDetailPage">
   <div className="campaignDetailHead"><div><OperationalBack depth={2}><Link className="campaignBackLink" href="/?vista=campañas">← Campañas</Link></OperationalBack><h2>{info.name}</h2><p>{info.periodicity} · {total} instalaciones · {isDirectPlan(selectedCampaign.label)?"Requerimiento directo":"Con levantamiento"}</p></div><span className={"campaignStatus "+(selectedCampaign.status==="Abierta"?"open":"closed")}>{selectedCampaign.status==="Cerrada"&&selectedCampaign.operational_closed_at?"Cerrada operativamente":selectedCampaign.status}</span></div>
   {campaignMessage&&<p className="note">{campaignMessage}</p>}
   <div className="campaignFilterActions">{isMonthlyPlan(selectedCampaign.label)&&<><button type="button" disabled={syncing} onClick={()=>setEditingPlan(v=>!v)}>{editingPlan?"Cancelar edición":"Editar campaña"}</button>{selectedCampaign.status==="Cerrada"&&<button type="button" disabled={syncing} onClick={async()=>{if(!window.confirm("¿Reabrir y recalcular los materiales desde la matriz?"))return;setSyncing(true);try{const r=await editCampaignPlan({id:selectedCampaign.id,reopen:true,reason:"Reapertura solicitada por operador"});setCampaignMessage(r.message);if(r.ok)router.refresh()}finally{setSyncing(false)}}}>Reabrir campaña</button>}</>}<button type="button" disabled={syncing||deletingCampaign===selectedCampaign.id} onClick={()=>removeCampaign(selectedCampaign.id,info.name)}>Eliminar si no fue abastecida</button></div>
   {editingPlan&&<form className="campaignFields" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);setSyncing(true);try{const r=await editCampaignPlan({id:selectedCampaign.id,name:String(f.get("name")),months:Number(f.get("months")),reopen:selectedCampaign.status==="Cerrada",reason:String(f.get("reason"))});setCampaignMessage(r.message);if(r.ok){setEditingPlan(false);router.refresh()}}finally{setSyncing(false)}}}><label>Nombre<input name="name" defaultValue={info.name} required/></label><label>Meses<input name="months" type="number" min="1" max="24" defaultValue={info.months||4} required/></label><label>Motivo<input name="reason" required defaultValue="Actualizar programación"/></label><button disabled={syncing}>{syncing?"Actualizando…":selectedCampaign.status==="Cerrada"?"Reabrir y guardar":"Guardar y recalcular"}</button></form>}
   <nav className="campaignCircuitLinks">{selectedCampaign.status==="Abierta"&&!isDirectPlan(selectedCampaign.label)&&<button type="button" onClick={()=>onOpenSurveys?.(selectedCampaign.id)}>Levantamientos →</button>}<Link href={"/?vista=consolidado&campana="+selectedCampaign.id}>Ver necesidades de toda la campaña →</Link><Link href={"/?vista=finanzas&campana="+selectedCampaign.id}>Finanzas →</Link><Link href={"/?vista=entregas&campana="+selectedCampaign.id}>Entregas →</Link></nav>
   <div className="campaignMetricBar"><button className={viewFilter==="all"?"active":""} onClick={()=>setViewFilter("all")}><b>{total}</b><span>Todas</span></button><button className={viewFilter==="pending"?"active":""} onClick={()=>setViewFilter("pending")}><b>{pending}</b><span>Pendientes</span></button><button className={viewFilter==="progress"?"active":""} onClick={()=>setViewFilter("progress")}><b>{inProgress}</b><span>En proceso</span></button><button className={viewFilter==="done"?"active":""} onClick={()=>setViewFilter("done")}><b>{completed}</b><span>Completadas</span></button></div>
   <div className="campaignInstallationRows" role="region" aria-label="Instalaciones de campaña" tabIndex={0} style={{maxHeight:"min(62dvh,660px)",overflowY:"auto",overscrollBehavior:"contain"}}>{byRegion.map(g=><div key={g.region} className="campaignRegionGroup"><h3>{g.region}</h3>{g.items.map(item=>{const id=item.installation_id||item.installations?.id||item.id||"",key=statusKey(item.status);return <div className="campaignInstallationLine" key={id}><div className="campaignInstallationName"><b>{item.installations?.name||"Instalación"}</b><small>{item.installations?.contracts?.clients?.legal_name||"Cliente"} · {item.installations?.contracts?.name||"Contrato"}</small><CoverageBadge months={detailMonths}/></div><small>{[item.installations?.commune,item.installations?.city].filter(Boolean).join(" · ")||g.region}</small><span className={"statePill st-"+(key==="pending"?"available":key)}>{isDirectPlan(selectedCampaign.label)&&key==="done"?"Requerido":statusLabel(item.status)}</span><div className="campaignInstallationLineActions">{selectedCampaign.status==="Abierta"?<button type="button" onClick={()=>onOpenSurveys?.(selectedCampaign.id,id)}>{isDirectPlan(selectedCampaign.label)?"Ver requerimiento":key==="done"?"Ver / editar":"Hacer levantamiento"}</button>:<Link href={"/?vista=finanzas&campana="+selectedCampaign.id}>Consultar histórico →</Link>}{!isDirectPlan(selectedCampaign.label)&&selectedCampaign.status==="Abierta"&&key!=="done"&&<SurveyLinkControl campaignId={selectedCampaign.id} installationId={id} installationName={item.installations?.name||"Instalación"}/>}</div></div>})}</div>)}</div>
   {!filtered.length&&<div className="empty"><b>Sin instalaciones en este filtro</b></div>}
   {selectedCampaign.status==="Abierta"&&<div className="campaignDetailAdminToggle">{isMonthlyPlan(selectedCampaign.label)&&<button type="button" disabled={syncing} onClick={()=>void syncCampaign(selectedCampaign.id)}>{syncing?"Actualizando…":"Actualizar materiales desde matriz"}</button>}<button type="button" onClick={()=>setAdminCampaign(adminOpen?null:selectedCampaign.id)}>{adminOpen?"Cerrar administración":"Administrar campaña"}</button><button type="button" disabled={syncing} onClick={async()=>{if(!window.confirm("¿Verificar necesidades y cerrar campaña?"))return;setSyncing(true);try{const fd=new FormData();fd.set("campaign_id",selectedCampaign.id);const r=await closeCampaign(fd);setCampaignMessage(r.message);if(r.ok)router.refresh()}catch{setCampaignMessage("No se pudo verificar el cierre.")}finally{setSyncing(false)}}}>Cerrar campaña</button></div>}
   {adminOpen&&<div className="campaignAdminCompact">{u.filter(x=>statusKey(x.status)!=="done"&&statusKey(x.status)!=="justified").map(item=>{const id=item.installation_id||item.installations?.id||item.id||"";return <form action={justifyCampaignInstallation} key={id} className="campaignAdminLine"><input type="hidden" name="campaign_id" value={selectedCampaign.id}/><input type="hidden" name="installation_id" value={id}/><span><b>{item.installations?.name||"Instalación"}</b><small>{item.installations?.contracts?.clients?.legal_name||""}</small></span><input name="reason" required minLength={4} placeholder="Motivo de justificación"/><button>Justificar</button></form>})}<form className="campaignAdminLine" onSubmit={async event=>{event.preventDefault();if(syncing||!window.confirm("Solo se pueden justificar tomas sin necesidades pendientes. ¿Verificar y cerrar?"))return;const fd=new FormData(event.currentTarget);setSyncing(true);try{const r=await forceCloseCampaign(fd);setCampaignMessage(r.message);if(r.ok)router.refresh()}catch{setCampaignMessage("No se pudo verificar el cierre.")}finally{setSyncing(false)}}}><input type="hidden" name="campaign_id" value={selectedCampaign.id}/><span><b>Cierre con justificación de tomas</b><small>Requiere ausencia de necesidades pendientes.</small></span><input name="reason" required minLength={5} placeholder="Motivo obligatorio"/><button disabled={syncing}>Verificar cierre</button></form></div>}
  </section>;
 }
 if(!showNew){
  return <section className="panel campaignModule campaignListPage"><div className="campaignListHead"><div><h2>Campañas</h2></div><button data-tour="campaign-new" type="button" onClick={()=>{setSelectedInstallationIds([]);setCampaignMessage("");setCampaignMode("");resetFilters();setShowSelected(false);setShowNew(true)}}>+ Nueva campaña</button></div> <div className="campaignMetricBar" role="group" aria-label="Estado de campaña">{(["Abierta","Cerrada"] as const).map(status=><button key={status} type="button" aria-pressed={listStatus===status} className={listStatus===status?"active":""} onClick={()=>{setListStatus(status);setListTags([]);setListPage(0)}}><b>{campaigns.filter(c=>c.status===status).length}</b><span>{status==="Abierta"?"Abiertas":"Cerradas"}</span></button>)}</div>{campaignMessage&&<p className="note">{campaignMessage}</p>}<DispatchContextSearch records={campaigns.filter(c=>c.status===listStatus).flatMap(campaignRecords)} tags={listTags} query={listQuery} onTags={v=>{setListTags(v);setListPage(0)}} onQuery={v=>{setListQuery(v);setListPage(0)}} placeholder="Campaña, cliente, región o instalación"/><div className="campaignSimpleList" role="region" aria-label="Listado de campañas" tabIndex={0} style={{maxHeight:"min(62dvh,660px)",overflowY:"auto",overscrollBehavior:"contain"}}><div className="campaignSimpleRow head"><span>Campaña</span><span>Estado</span><span>Avance</span><span>Instalaciones</span><span></span></div>{listFiltered.slice(safePage*12,(safePage+1)*12).map(c=>{const info=campaignInfo(c.label),u=c.campaign_installations||[],done=u.filter(x=>statusKey(x.status)==="done").length;return <div className="campaignSimpleRow" data-tour-campaign-state={c.status==="Abierta"?"open":c.status==="Cerrada"?"closed":"other"} key={c.id}><span><b>{info.name}</b><small>{info.periodicity} · {new Date(c.created_at).toLocaleDateString("es-CL")}</small></span><span><em className={"campaignStatus "+(c.status==="Abierta"?"open":"closed")}>{c.status==="Cerrada"&&c.operational_closed_at?"Cerrada operativamente":c.status}</em></span><span><b>{done}/{u.length}</b></span><span>{u.length}</span><span><Link className="campaignOpenLink" href={"/?vista=campañas&campana="+c.id}>Abrir →</Link></span></div>})}{!listFiltered.length&&<div className="empty"><b>Sin campañas coincidentes</b></div>}</div><div className="campaignPagination"><span>{listFiltered.length} resultados · {safePage+1}/{listPageCount}</span><button type="button" disabled={safePage===0} onClick={()=>setListPage(safePage-1)}>Anterior</button><button type="button" disabled={safePage+1>=listPageCount} onClick={()=>setListPage(safePage+1)}>Siguiente</button></div></section>;
 }

 if(showNew&&!campaignMode){return <section className="panel campaignModule campaignCreatePage"><OperationalBack depth={2}><button type="button" className="campaignBackLink" onClick={()=>setShowNew(false)}>← Campañas</button></OperationalBack><h2>¿Preparar campaña con o sin levantamiento?</h2><div className="campaignFilterActions"><button data-tour="campaign-survey" type="button" onClick={()=>setCampaignMode("survey")}>Con levantamiento</button><button data-tour="campaign-direct" type="button" onClick={()=>setCampaignMode("direct")}>Sin levantamiento</button></div></section>}
 if(showNew){
  return <section className="panel campaignModule campaignCreatePage">
   <div className="campaignDetailHead"><div><OperationalBack depth={2}><button type="button" className="campaignBackLink" onClick={()=>{setSelectedInstallationIds([]);setCampaignMessage("");setShowNew(false)}}>← Campañas</button></OperationalBack><h2>Nueva campaña</h2></div></div>
   {campaignMessage&&<p className="note">{campaignMessage}</p>}
   <form onSubmit={submitCampaign} className="adminForm campaignForm">
    <div className="campaignFields"><label>Nombre de campaña<input data-tour="campaign-name" name="name" required placeholder="Ej.: Levantamiento Temuco"/></label><label>Mes de inicio<select required value={coverageMonth} onChange={e=>setCoverageMonth(e.target.value)}><option value="">Elegir mes</option>{coverageMonthsEs.map((label,i)=><option key={label} value={String(i+1).padStart(2,"0")}>{label.charAt(0).toUpperCase()+label.slice(1)}</option>)}</select></label><label>Año de inicio<input type="number" required aria-label="Año de inicio" min={2000} max={2099} step={1} value={coverageYear} onChange={e=>setCoverageYear(e.target.value)}/></label><input type="hidden" name="coverage_start_month" value={selectedCoverage?.startMonth??""}/><label>Meses de cobertura<select data-tour="campaign-months" name="months" required value={coverageMonths} onChange={e=>{const next=Number(e.target.value);setCoverageMonths(next);setSelectedInstallationIds(current=>current.filter(id=>supportsCampaignCoverage(sitePeriods[id],next)));setCampaignMessage("");setSitePage(0)}}>{[1,2,3,4].map(n=><option key={n} value={n}>{siteCampaignPeriodName(n)}</option>)}</select></label><input type="hidden" name="mode" value={campaignMode}/><div className="campaignModeField"><b>{campaignMode==="survey"?"Con levantamiento":"Sin levantamiento"}</b><button type="button" className="secondary" onClick={()=>setCampaignMode("")}>Cambiar modalidad</button></div><label>Anticipación próxima campaña (días)<input name="lead_days" type="number" min="1" max="90" defaultValue="30" required/></label></div>
    {selectedCoverage&&<p role="status"><b>Cobertura: {selectedCoverage.label}</b></p>}
    {selectedUniverse.map(({installation})=><input key={installation.id} type="hidden" name="installation_ids" value={installation.id}/>)}
    <DispatchContextSearch records={flat.map(siteContext)} tags={siteTags} query={search} onTags={v=>{setSiteTags(v);setSitePage(0)}} onQuery={v=>{setSearch(v);setSitePage(0)}} placeholder="Cliente, instalación, ciudad, región o contrato"/>
    {periodRead.pending?<p role="status">Consultando periodicidad por instalación…</p>:periodRead.error?<p role="alert">{periodRead.error}</p>:null}
    {previousCampaign&&<div className="campaignUniversePreview"><div className="campaignUniverseHead"><b>Campaña anterior: {campaignInfo(previousCampaign.label).name}</b><span>{previousSiteIds.length} sedes anteriores · {previousEligible.length} disponibles para seleccionar</span></div><button type="button" className="secondary" disabled={!previousEligible.length} onClick={copyPreviousSelection}>Recuperar selección anterior</button></div>}
    <div className="campaignFilterActions"><button type="button" className="btn primary" disabled={!visibleAvailableIds.length} onClick={selectVisibleAvailable}>Seleccionar disponibles ({visibleAvailableIds.length})</button><button type="button" className="btn" disabled={!visibleAvailableIds.some(id=>selectedInstallationIds.includes(id))} onClick={clearVisibleSelection}>Desmarcar visibles</button></div>
    <div className="campaignSelectionSummary"><b>{visible.length} instalaciones encontradas</b><span>{visibleAvailableIds.length} disponibles · {visible.length-visibleAvailableIds.length} bloqueadas · {selectedUniverse.length} seleccionadas total</span></div>
    <style>{`
      .campaignSiteRegion{min-width:0;width:100%;box-sizing:border-box;margin:0 0 12px;padding:8px 10px 10px;border:1px solid #cbdce6;border-radius:10px}
      .campaignSiteRegion legend{font-size:.84rem;font-weight:700;padding:0 5px}
      .campaignSiteClient+.campaignSiteClient{margin-top:10px;padding-top:10px;border-top:1px solid #dce8ee}
      .campaignSiteClientHeading{display:flex;align-items:center;gap:8px;min-height:34px;margin-bottom:6px}
      .campaignSiteClientHeading small,.campaignSiteCard small{display:block;font-size:.8rem;line-height:1.25}
      .campaignSiteGrid{display:grid;grid-template-columns:minmax(0,1fr);gap:7px}
      .campaignSiteCard{display:flex;align-items:flex-start;gap:7px;min-width:0;min-height:44px;padding:8px;border:1px solid #cbdce6;border-radius:8px;background:#fff;cursor:pointer}
      .campaignSiteCard input,.campaignSiteClientHeading input{flex:0 0 auto;margin:2px 0}
      .campaignSiteCard>span{min-width:0;overflow-wrap:anywhere}
      .campaignSiteCard[data-selected=true]{background:#ebf8fb;border-color:#277d94}
      .campaignSiteCard[data-blocked=true]{background:#f6f8fa;cursor:default}
      .campaignSiteCard[data-blocked=true] small:last-child{color:#415668}
      .campaignSiteCard:focus-within{outline:2px solid #277d94;outline-offset:1px}
      @media (min-width:720px){.campaignSiteGrid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media (min-width:1100px){.campaignSiteGrid{grid-template-columns:repeat(3,minmax(0,1fr))}}
    `}</style>
    <div role="region" aria-label="Seleccionar instalaciones" tabIndex={0}>
     {visibleGroups.length?visibleGroups.map(g=><fieldset key={g.region} className="campaignSiteRegion"><legend>{g.region}</legend>
      {g.clients.map(c=>{const sites=c.contracts.flatMap(k=>k.installations),ids=sites.map(i=>i.id),available=ids.filter(id=>canSelectSite(id)),checked=available.length>0&&available.every(id=>selectedInstallationIds.includes(id));return <div className="campaignSiteClient" key={c.id}>
       <label className="campaignSiteClientHeading"><input type="checkbox" aria-label={`Seleccionar instalaciones disponibles visibles de ${c.legal_name}`} checked={checked} disabled={!available.length} onChange={()=>toggleGroup(ids)}/><span><b>{c.legal_name}</b><small>{available.length} disponibles · {ids.length-available.length} bloqueadas · {ids.length} visibles</small></span></label>
       <div className="campaignSiteGrid">{sites.map(i=>{const busy=occupied.get(i.id),blocked=!canSelectSite(i.id),selected=!blocked&&selectedInstallationIds.includes(i.id),location=canonicalOptions([i.commune,i.city].filter(Boolean)).join(" · ")||g.region;return <label key={i.id} className="campaignSiteCard" data-selected={selected} data-blocked={blocked}>
        <input type="checkbox" checked={selected} disabled={blocked} onChange={()=>toggle(i.id)}/>
        <span><b>{i.name}</b>{normalizeText(location)!==normalizeText(i.name)&&<small>{location}</small>}{configuredPeriod(i.id)&&<small>Matriz: {configuredPeriod(i.id)}</small>}{busy?<small>Bloqueada · {busy.campaign}</small>:blocked&&!periodRead.pending&&!periodRead.error?<small>{configuredPeriod(i.id)?"Sin autorización para esta cobertura":"Sin materiales configurados"}</small>:null}</span>
       </label>})}</div>
      </div>})}
     </fieldset>):<div className="empty"><b>Sin instalaciones para estos filtros</b></div>}
    </div><div className="campaignPagination"><span>{visible.length} instalaciones · {sitePg+1}/{sitePages}</span><button type="button" disabled={sitePg===0} onClick={()=>setSitePage(sitePg-1)}>Anterior</button><button type="button" disabled={sitePg+1>=sitePages} onClick={()=>setSitePage(sitePg+1)}>Siguiente</button></div>
    <div className="campaignUniversePreview"><div className="campaignUniverseHead"><b>Instalaciones seleccionadas</b><span>{selectedUniverse.length} instalaciones · {selectedClientCount} clientes · {selectedRegionCount} regiones</span></div>{selectedUniverse.length>0&&<button type="button" className="secondary" aria-expanded={showSelected} onClick={()=>setShowSelected(v=>!v)}>{showSelected?"Ocultar selección":"Ver selección"}</button>}{selectedUniverse.length&&showSelected?<div className="campaignUniverseList" role="region" aria-label="Instalaciones seleccionadas" tabIndex={0} >{selectedUniverse.map(({region,client,installation})=><article key={installation.id}><span><b>{installation.name}</b><small>{client} · Matriz: {configuredPeriod(installation.id)}</small></span><small>{[installation.commune,installation.city,region].filter(Boolean).join(" · ")}</small></article>)}</div>:null}</div>
    <div className="dedicatedActions"><button type="button" className="secondary" onClick={()=>{setSelectedInstallationIds([]);setCampaignMessage("");setShowNew(false)}}>Cancelar</button><CampaignCreateSubmit disabled={!selectedCoverage||!selectedUniverse.length||periodRead.pending||Boolean(periodRead.error)} pending={creatingCampaign}/></div>
   </form>
  </section>;
 }
 return null;
}
