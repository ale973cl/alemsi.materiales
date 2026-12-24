"use client";
import {operationalModuleReentry,operationalTitles,operationalView} from "@/lib/operational-view";
import OperationalBoundary from "@/components/OperationalBoundary";
import {resolveEffectiveMaterials} from "@/lib/material-profile-effective";
import {isMonthlyPlan,isDirectPlan,campaignPlan} from "@/lib/campaign-plan";

import Image from "next/image";
import OperationsHome from "@/components/OperationsHome";
import InstallationContacts,{type ContactRow} from "@/components/modules/InstallationContacts";
import {OperationalBack,OperationalBackContext} from "@/components/OperationalBack";
import OperationalInduction from "@/components/OperationalInduction";
import type {HomeInsights} from "@/lib/home-insights";
import type {BudgetReport} from "@/lib/material-budget-report";
import FinancePurchaseRegister from "@/components/modules/FinancePurchaseRegister";
import CampaignFinanceModule from "@/components/modules/CampaignFinanceModule";
import AcSupplierCredits from "@/components/AcSupplierCredits";
import Link from "next/link";
import {Fragment, useEffect, useMemo, useState, useTransition, useRef } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "@/app/actions";
import { saveSurveyWithTrace } from "@/app/survey-actions";
import MastersModule from "@/components/modules/MastersModule";
import {type MaterialCatalogRow} from "@/components/modules/MaterialsCatalogModule";
import ClientInstallationsModule,{type ClientInstallationGroup} from "@/components/modules/ClientInstallationsModule";
import {type UserProfileRow} from "@/components/modules/UsersModule";
import DispatchDeliveryModule from "@/components/modules/DispatchDeliveryModule";
import CampaignsModule from "@/components/modules/CampaignsModule";
import SiteSupplyNeeds from "@/components/modules/SiteSupplyNeeds";
import {supplyNeedsHref,type SupplyScope} from "@/lib/supply-scope";
import ConsolidatedSupplyModule from "@/components/modules/ConsolidatedSupplyModule";
import type {GuideKpi} from "@/lib/home-insights";
import ConnectedReceiptModule from "@/components/modules/ConnectedReceiptModule";
import SurveyLinkControl from "@/components/modules/SurveyLinkControl";
import InventoryCountTasks from "@/components/modules/InventoryCountTasks";
import InventoryModule from "@/components/modules/InventoryModule";
import DispatchContextSearch from "@/components/modules/DispatchContextSearch";
import {contextTag,installationSearchContext,matchesDispatchContext,type DispatchTag,type DispatchContextRecord} from "@/lib/dispatch-search";
import MaterialsCatalogModule from "@/components/modules/MaterialsCatalogModule";
type MasterMaterialRow=MaterialCatalogRow&{active?:boolean};type MasterClientGroup=ClientInstallationGroup&{active?:boolean};
import type {BusinessCenter} from "@/lib/business-centers";

type Props={guideFilter?:GuideKpi|null;directoryContacts?:ContactRow[];directoryError?:boolean;directoryInitialId?:string;directoryInitialClient?:string;directoryEditMode?:boolean;businessCenters?:BusinessCenter[]|null;initialTab?:string;supplyScope?:SupplyScope;profile:any;homeInsights:HomeInsights;budgetReport:BudgetReport|null;summary:Record<"clients"|"installations"|"materials"|"openCampaigns"|"pendingSurveys"|"openPOs"|"partialReceipts"|"openDispatches"|"inTransitDispatches"|"financePending",number|null>;campaigns:any[];activeCampaigns:any[];consolidatedSurveys:any[];orders:any[];dispatches:any[];audit:any[];materialCatalog:MaterialCatalogRow[];materialCatalogSourceCount:number;materialCatalogError?:string|null;masterMaterialCatalog:MasterMaterialRow[];clientInstallations:ClientInstallationGroup[];masterClientInstallations:MasterClientGroup[];users:UserProfileRow[]};
const titles=operationalTitles;
const mainNav=[["campañas","Planificación"],["consolidado","Abastecimiento"],["inventario","Bodega"],["entregas","Entregas"],["finanzas","Finanzas"],["clientes","Administración"]] as const;
const quickLinks:Record<string,[string,string][]>={
 campañas:[["campañas","Campañas"],["matriz","Matriz de materiales"]],
 consolidado:[["consolidado","Consolidado por campaña"],["compraDirecta","Compra directa"],["compras","Cotizaciones y OC"],["recepcion","Recepción"]],
 finanzas:[["finanzas","Consumo por campaña"],["presupuesto","Facturas de compra"],["vencimientos","Vencimientos"]],
 inventario:[["inventario","Existencias"],["maestro","Maestro de materiales"],["preparacion","Preparación"]],
 entregas:[["entregas","Guías y entregas"]]
};
const parentOf=(tab:string)=>tab==="levantamientos"||tab==="matriz"?"campañas":tab==="compras"||tab==="recepcion"||tab==="compraDirecta"?"consolidado":tab==="presupuesto"||tab==="vencimientos"?"finanzas":tab==="preparacion"||tab==="maestro"?"inventario":tab;
export default function OperationalApp({guideFilter=null,directoryContacts=[],directoryError=false,directoryInitialId,directoryInitialClient,directoryEditMode=false,businessCenters=null,initialTab,supplyScope,profile,summary,homeInsights,budgetReport,campaigns,activeCampaigns,consolidatedSurveys,orders,dispatches,materialCatalog,materialCatalogSourceCount,materialCatalogError,masterMaterialCatalog,clientInstallations,masterClientInstallations,users}:Props){
 const router=useRouter();
 const [isNavigating,startTransition]=useTransition();
 const allowed=Object.keys(titles);
 const tab=operationalView(initialTab);
 const [backSlot,setBackSlot]=useState<HTMLSpanElement|null>(null);
 const [mobileMenuOpen,setMobileMenuOpen]=useState(false);
 const [selectedCampaignId,setSelectedCampaignId]=useState("");
 const [selectedSurveyInstallationId,setSelectedSurveyInstallationId]=useState("");
 useEffect(()=>{const sync=()=>{const params=new URLSearchParams(window.location.search);setSelectedCampaignId(params.get("campana")||"");setSelectedSurveyInstallationId(params.get("instalacion")||"")};sync();window.addEventListener("popstate",sync);return()=>window.removeEventListener("popstate",sync)},[initialTab]);
 const [receiptReset,setReceiptReset]=useState(0);
 const [moduleReset,setModuleReset]=useState(0);
 const navigate=(next:string)=>{setMobileMenuOpen(false);if(!allowed.includes(next))return;if(next===tab){const root=operationalModuleReentry(tab,next,window.location.href);if(root){setModuleReset(value=>value+1);if(root.href!==window.location.href){startTransition(()=>router.replace(root.pathname+root.search+root.hash,{scroll:true}));}else window.scrollTo({top:0,behavior:"instant"});return;}if(next==="recepcion"){const url=new URL(window.location.href);if(url.searchParams.has("oc")){url.searchParams.delete("oc");window.history.replaceState(window.history.state,"",url);}setReceiptReset(value=>value+1);}return;}const url=next==="inicio"?"/":`/?vista=${encodeURIComponent(next)}`;startTransition(()=>router.push(url,{scroll:true}))};
 const openSurveyScreen=(campaignId:string,installationId="")=>{const q=new URLSearchParams({vista:"levantamientos"});if(campaignId)q.set("campana",campaignId);if(installationId)q.set("instalacion",installationId);if(tab==="levantamientos"){setSelectedCampaignId(campaignId);setSelectedSurveyInstallationId(installationId);window.history.pushState({view:"levantamientos",campaignId,installationId},"",`/?${q.toString()}`);window.scrollTo({top:0,behavior:"instant"});return}startTransition(()=>router.push(`/?${q.toString()}`,{scroll:true}))};
 const parent=parentOf(tab);
 const canManageMaterials=["Admin Total","Gerencia","Admin"].includes(profile.role);
 const canViewFinance=canManageMaterials||profile.role==="Finanzas";
 const currentLinks=(quickLinks[parent]||[]).filter(([id])=>["finanzas","presupuesto","vencimientos"].includes(id)?canViewFinance:(id!=="maestro"&&id!=="matriz")||canManageMaterials);
 const selectedSurveyCampaign=tab==="levantamientos"?activeCampaigns.find(c=>c.id===selectedCampaignId):null;
 const navTitle=supplyScope?.kind==="site"?"Necesidades por instalación":selectedSurveyCampaign&&isDirectPlan(selectedSurveyCampaign.label)?"Requerimiento directo":titles[tab]||"Inicio";
 return <OperationalBackContext.Provider value={backSlot}><div className="portal simpleApp">
  <header className="portalTop simpleTop"><button type="button" className="mobileMenuToggle" aria-label={mobileMenuOpen?"Cerrar menú de navegación":"Abrir menú de navegación"} aria-expanded={mobileMenuOpen} aria-controls="alemsi-primary-nav" onClick={()=>setMobileMenuOpen(open=>!open)}>{mobileMenuOpen?"✕":"☰"}<span>Menú</span></button><button type="button" className="simpleLogoButton" onClick={()=>navigate("inicio")} aria-label="Ir al inicio"><Image src="/alemsi-logo.png" width={268} height={140} alt="ALEMSI" priority/></button><div className="simpleTopRight"><Link href="/terreno">Despacho en Terreno</Link><span>Control de materiales</span><form action={signOut}><button className="linkBtn">Salir</button></form></div></header>
  <div className="portalBody simpleBody"><aside id="alemsi-primary-nav" className={`simpleSidebar ${mobileMenuOpen?"mobileMenuOpen":""}`} aria-label="Navegación principal"><button type="button" data-tour-nav="inicio" className={tab==="inicio"?"nav active":"nav"} onClick={()=>navigate("inicio")}>Inicio</button>{mainNav.map(([id,name],i)=>id==="finanzas"&&!canViewFinance?null:<button type="button" key={id} data-tour-nav={id} className={parent===id?"nav active":"nav"} onClick={()=>navigate(id)}><span className="simpleNavNumber">0{i+1}</span>{name}</button>)}<div style={{borderTop:"1px solid rgba(255,255,255,.18)",margin:"14px 8px 5px",paddingTop:8}}><small style={{display:"block",color:"#b9cbd5",padding:"0 8px 4px",fontSize:11,fontWeight:700}}>CONSULTAS</small><button type="button" className={tab==="directorio"?"nav active":"nav"} style={{fontSize:12,fontWeight:600}} onClick={()=>navigate("directorio")}>Directorio de instalaciones</button></div></aside>
  <main id="alemsi-workspace" className="workspace simpleWorkspace"><style>{".operationalBackSlot{display:inline-flex}.operationalBackSlot:empty,.operationalPageActions:has(.operationalBackSlot > *) .operationalHomeBack,.operationalBackSlot:has(> [data-back-depth='3']) > :not([data-back-depth='3']),.operationalBackSlot:has(> [data-back-depth='2']) > [data-back-depth='1']{display:none}"}</style>

   {isNavigating&&<div className="navigationProgress" role="status" aria-live="polite"><span className="navigationProgressDot"/>Cargando vista…</div>}
   <div className="simplePageHead"><div><p className="eyebrow">OPERACIÓN</p><h1>{navTitle}</h1></div><div className="operationalPageActions"><OperationalInduction key={profile.id+":"+tab} account={profile.id} view={tab} onNavigate={navigate}/><span ref={setBackSlot} className="operationalBackSlot"/>{tab!=="inicio"&&<button type="button" className="simpleBack operationalHomeBack" onClick={()=>navigate("inicio")}>← Inicio</button>}</div></div>
   {currentLinks.length>0&&<nav className="simpleSubnav" aria-label="Vistas de trabajo">{currentLinks.map(([id,name])=><button key={id} type="button" className={tab===id?"active":""} onClick={()=>navigate(id)}>{name}</button>)}</nav>}
   <OperationalBoundary key={tab} view={navTitle}><Fragment key={moduleReset}>
   {tab==="inicio"&&<><InventoryCountTasks role={profile.role} userId={profile.id} home onOpen={()=>startTransition(()=>router.push("/?vista=inventario&toma=1"))}/><OperationsHome summary={summary} insights={homeInsights} navigate={navigate} openSurveyCampaign={openSurveyScreen}/></>}
   {tab==="directorio"&&(directoryError?<p role="alert">No se pudo cargar el directorio de instalaciones.</p>:<InstallationContacts directory={!directoryEditMode} canEdit rows={directoryContacts} initialId={directoryInitialId} initialClient={directoryInitialClient} canOpenClient={canManageMaterials}/>)}
   {tab==="clientes"&&<MastersModule businessCenters={businessCenters} role={profile.role} materials={masterMaterialCatalog} materialSourceCount={materialCatalogSourceCount} materialError={materialCatalogError} clients={masterClientInstallations} campaigns={campaigns} users={users} currentUserId={profile.id}/>}
   {tab==="campañas"&&<CampaignsModule campaigns={campaigns} clients={clientInstallations} onOpenSurveys={(campaignId,installationId)=>openSurveyScreen(campaignId,installationId||"")}/>}
   {tab==="matriz"&&(canManageMaterials?<ClientInstallationsModule clients={clientInstallations} role={profile.role} planningOnly/>:<section className="panel"><h2>Acceso restringido</h2><p>La configuración de máximos requiere un perfil autorizado.</p></section>)}
   {tab==="levantamientos"&&<SurveyCampaignSelector campaigns={activeCampaigns} surveys={consolidatedSurveys} selectedCampaignId={selectedCampaignId} selectedInstallationId={selectedSurveyInstallationId} onOpen={(campaignId,installationId)=>openSurveyScreen(campaignId,installationId||"")} onBack={()=>openSurveyScreen(selectedCampaignId)} onNextNeed={()=>{if(selectedCampaignId&&selectedSurveyInstallationId)startTransition(()=>router.push(supplyNeedsHref(selectedCampaignId,selectedSurveyInstallationId),{scroll:true}))}}/>}
   {tab==="consolidado"&&(supplyScope?.kind==="site"||supplyScope?.kind==="invalid"?<SiteSupplyNeeds scope={supplyScope} surveys={consolidatedSurveys}/>:<ConsolidatedSupplyModule key={supplyScope?.kind==="campaign"?supplyScope.campaignId:"need"} surveys={consolidatedSurveys} initialView="need" initialCampaignId={supplyScope?.kind==="campaign"?supplyScope.campaignId:undefined} dedicated/>)}
   {tab==="inventario"&&<InventoryModule role={profile.role} userId={profile.id} onOpenMaterials={canManageMaterials?()=>navigate("maestro"):undefined}/>} 
   {tab==="maestro"&&(canManageMaterials?<MaterialsCatalogModule rows={masterMaterialCatalog.filter(m=>m.active!==false)} sourceCount={materialCatalogSourceCount} error={materialCatalogError}/>:<section className="panel"><h2>Acceso restringido</h2><p>La administración del maestro de materiales requiere un perfil autorizado.</p></section>)}
   {tab==="compras"&&<ConsolidatedSupplyModule key="documents" surveys={consolidatedSurveys} initialView="documents" dedicated/>}
   {tab==="compraDirecta"&&<ConsolidatedSupplyModule key="direct" surveys={[]} initialView="new" dedicated/>}
   {tab==="recepcion"&&<ConnectedReceiptModule role={profile.role} resetRequest={receiptReset}/>}
   {tab==="finanzas"&&(canViewFinance?<CampaignFinanceModule campaigns={campaigns} clients={clientInstallations}/>:<section className="panel"><h2>Acceso restringido</h2></section>)}
   {tab==="vencimientos"&&(canViewFinance?<AcSupplierCredits/>:<section className="panel"><h2>Acceso restringido</h2></section>)}
   {tab==="presupuesto"&&(canViewFinance?<FinancePurchaseRegister role={profile.role} readOnly/>:<section className="panel"><h2>Acceso restringido</h2><p>El control presupuestario requiere un perfil autorizado.</p></section>)}
   {tab==="preparacion"&&<DispatchDeliveryModule preparationOnly dispatches={dispatches} campaigns={campaigns} clients={clientInstallations} materials={[]} role={profile.role} users={[]} currentUser={{id:profile.id,full_name:profile.full_name}}/>}
   {tab==="entregas"&&<DispatchDeliveryModule key={guideFilter||"normal"} guideFilter={guideFilter} dispatches={dispatches} campaigns={campaigns} clients={clientInstallations} materials={materialCatalog} role={profile.role} users={users} currentUser={{id:profile.id,full_name:profile.full_name}}/>}
   </Fragment></OperationalBoundary>
  </main></div>
<nav className="operationsMobileDock" aria-label="Accesos rápidos móviles">
{([["inicio","Inicio","⌂"],["consolidado","Necesidades","▤"],["recepcion","Recepción","✓"],["entregas","Entregas","⇢"]] as const).map(([id,label,symbol])=><button key={id} type="button" className={tab===id?"active":""} onClick={()=>navigate(id)} aria-current={tab===id?"page":undefined} aria-label={label}><span aria-hidden="true" className="mobileDockSymbol">{symbol}</span><span>{label}</span></button>)}
</nav></div></OperationalBackContext.Provider>
}
function Empty(){return <div className="empty"><b>Sin registros disponibles</b></div>}
function SurveyCampaignSelector({campaigns,surveys,selectedCampaignId,selectedInstallationId,onOpen,onBack,onNextNeed}:{campaigns:any[];surveys:any[];selectedCampaignId:string;selectedInstallationId:string;onOpen:(campaignId:string,installationId?:string)=>void;onBack:()=>void;onNextNeed:()=>void}){
 const [tags,setTags]=useState<DispatchTag[]>([]),[query,setQuery]=useState("");
 const context=(c:any,item?:any):DispatchContextRecord=>{const i=item?.installations||{},k=i.contracts||{},cl=k.clients||{},r=installationSearchContext({...i,id:item?.installation_id||i.id},k,cl);return{text:parseCampaignLabel(c.label).name+" "+r.text,tags:[...contextTag("campaign",c.id,parseCampaignLabel(c.label).name),...r.tags]}};
 const records=(c:any):DispatchContextRecord[]=>(c.campaign_installations||[]).length?c.campaign_installations.map((i:any)=>context(c,i)):[context(c)];
 const selected=campaigns.find(c=>c.id===selectedCampaignId)||null;
 if(!selected||(isDirectPlan(selected.label)&&!selectedInstallationId)){
  return <section className="panel surveyCampaignSelector"><h2>Abre primero una campaña</h2><p>El levantamiento se abre desde el detalle de la campaña que lo requiere.</p><Link href="/?vista=campañas">Ver campañas →</Link></section>;
 }
 const installations=selected.campaign_installations||[];
 const selectedRow=installations.find((x:any)=>x.installation_id===selectedInstallationId)||null;
 if(selectedRow){
  const saved=surveys.find((s:any)=>s.campaign_id===selected.id&&s.installation_id===selectedRow.installation_id);
  const completed=selectedRow.status==="Completada"||Boolean(saved);
  return <section className="panel surveySinglePage">
   <div className="surveySingleHead"><div><OperationalBack depth={2}>{isDirectPlan(selected.label)?<Link className="simpleBack" href={"/?vista=campañas&campana="+selected.id}>← Campaña</Link>:<button type="button" className="simpleBack" onClick={onBack}>← Instalaciones</button>}</OperationalBack><h2>{selectedRow.installations?.name||"Instalación"}</h2><p>{selectedRow.installations?.contracts?.clients?.legal_name||"Cliente"} · {selectedRow.installations?.contracts?.name||"Contrato"} · {parseCampaignLabel(selected.label).name}</p></div><span className={"statePill "+(completed?"st-done":"st-available")}>{completed?"Completada":"Pendiente"}</span></div>
   {!completed&&!isDirectPlan(selected.label)&&<div className="surveyRemoteAccess"><h3>Acceso remoto</h3><SurveyLinkControl campaignId={selected.id} installationId={selectedRow.installation_id} installationName={selectedRow.installations?.name||"Instalación"}/></div>}
   <SurveyInstallationForm key={selected.id+":"+selectedRow.installation_id} campaignId={selected.id} campaignLabel={selected.label} row={selectedRow} savedSurvey={saved} onClose={onBack} onNextNeed={onNextNeed}/>
  </section>;
 }
 const regions=[...new Set(installations.map((x:any)=>x.installations?.region).filter(Boolean))].sort() as string[];
 const visible=installations.filter((x:any)=>matchesDispatchContext(context(selected,x),tags,query));
 return <section className="panel surveyCampaignSelector">
  <div className="catalogIntro"><div><Link className="simpleBack" href={"/?vista=campañas&campana="+selected.id}>← Campaña</Link><h2>{parseCampaignLabel(selected.label).name}</h2></div></div>
  <DispatchContextSearch records={records(selected)} tags={tags} query={query} onTags={setTags} onQuery={setQuery} placeholder="Cliente, instalación, ciudad o región"/>
  <div className="surveyInstallationCompactList" role="region" aria-label="Instalaciones de la campaña" tabIndex={0} style={{maxHeight:"min(60dvh,620px)",overflowY:"auto",overscrollBehavior:"contain"}}>{visible.map((item:any)=>{const saved=surveys.find((s:any)=>s.campaign_id===selected.id&&s.installation_id===item.installation_id),completed=item.status==="Completada"||Boolean(saved);return <div className="surveyInstallationCompactRow" key={item.installation_id}><span><b>{item.installations?.name||"Instalación"}</b><small>{item.installations?.contracts?.clients?.legal_name||"Cliente"} · {item.installations?.contracts?.name||"Contrato"}</small></span><span><small>{[item.installations?.commune,item.installations?.city,item.installations?.region].filter(Boolean).join(" · ")}</small></span><span className={"statePill "+(completed?"st-done":"st-available")}>{completed?"Completada":"Pendiente"}</span><button type="button" onClick={()=>onOpen(selected.id,item.installation_id)}>{completed?"Ver / editar →":"Abrir levantamiento →"}</button></div>})}{!visible.length&&<Empty/>}</div>
 </section>;
}
function SurveyInstallationForm({campaignId,campaignLabel,row,savedSurvey,onClose,onNextNeed}:{campaignId:string;campaignLabel:string;row:any;savedSurvey?:any;onClose:()=>void;onNextNeed:()=>void}){
 const raw=row.installations?.contracts?.contract_materials||[];
 const materials=useMemo(()=>isMonthlyPlan(campaignLabel)?(row.planned_lines||[]):resolveEffectiveMaterials(raw,row.installation_id),[raw,row.installation_id,row.planned_lines,campaignLabel]);
 const initial=useMemo(()=>{const v:Record<string,number>={};for(const l of savedSurvey?.survey_lines||[])v[l.material_id]=Number(l.physical_remainder||0);return v},[savedSurvey]);
 const [remainders,setRemainders]=useState<Record<string,number>>(initial),[justification,setJustification]=useState(""),[saving,setSaving]=useState(false),[message,setMessage]=useState(""),[saved,setSaved]=useState(false);
 const direct=isDirectPlan(campaignLabel),correction=Boolean(savedSurvey),lines=materials.map((x:any)=>({material_id:x.material_id,physical_remainder:Number(remainders[x.material_id]||0)}));
 const inFlight=useRef(false);
 const submit=async(fd:FormData)=>{if(inFlight.current||saved)return;inFlight.current=true;setSaving(true);setMessage("");try{const r=await saveSurveyWithTrace(fd);setMessage(r.corrected?"Conteo corregido. Carencia y consolidado actualizados.":"Levantamiento confirmado y enviado al consolidado.");setSaved(true);window.scrollTo({top:0,behavior:"smooth"})}catch(e:any){setMessage("No se pudo confirmar el guardado. Vuelve a instalaciones y verifica el estado antes de reintentar.");}finally{inFlight.current=false;setSaving(false)}};
 if(direct)return <section className="surveyEditor"><h3>Requerimiento directo · {campaignPlan(campaignLabel).months} meses</h3><div className="surveyMaterialList">{materials.map((x:any)=><article key={x.material_id}><span><b>{x.materials?.name||"Material"}</b><small>{x.materials?.presentation||x.materials?.unit||""}</small></span><b>{x.authorized_qty}</b></article>)}</div><button type="button" onClick={onNextNeed}>Ver necesidades de esta instalación →</button></section>;
 if(saved)return <div className="surveySavedNext"><span><small>Levantamiento guardado</small><b>{message}</b></span><button type="button" onClick={onNextNeed}>Ver necesidades de esta instalación →</button></div>;
 return <div className="surveyEditor surveyEditorStandalone"><div className="surveyEditorTitle"><h3>{correction?"Editar conteo":"Registrar conteo"}</h3></div>{materials.length?<form action={submit}><input type="hidden" name="campaign_id" value={campaignId}/><input type="hidden" name="installation_id" value={row.installation_id}/><input type="hidden" name="lines" value={JSON.stringify(lines)}/><div className="surveyMaterialList">{materials.map((x:any)=>{const rem=Number(remainders[x.material_id]||0);return <article key={x.material_id}><span><b>{x.materials?.name||"Material"}</b><small>{x.materials?.presentation||x.materials?.unit||""} · Máximo del período: {x.authorized_qty}</small></span><label>Remanente físico<input type="number" min="0" step="any" value={rem} onChange={e=>setRemainders(c=>({...c,[x.material_id]:Number(e.target.value)}))}/></label></article>})}</div>{correction&&<label className="surveyCorrectionReason"><b>Justificación de la corrección</b><textarea name="justification" required value={justification} onChange={e=>setJustification(e.target.value)} rows={3}/></label>}{message&&<p className="note"><b>{message}</b></p>}<div className="surveyEditorActions"><button type="button" className="secondary" onClick={onClose} disabled={saving}>Cancelar</button><button disabled={saving}>{saving?"Guardando…":correction?"Guardar corrección":"Confirmar levantamiento"}</button></div></form>:<Empty/>}</div>;
}
function parseCampaignLabel(label:string){try{const v=JSON.parse(label);return typeof v?.name==="string"?v:{name:label}}catch{return{name:label}}}
