"use client";
import DispatchContextSearch from "./DispatchContextSearch";
import {installationSearchContext,materialSearchContext,matchesDispatchContext,type DispatchTag} from "@/lib/dispatch-search";
import {useMemo,useState} from "react";
import {renameContract} from "@/app/actions";
import {createClientContract,createContractInstallation,updateContractBudget} from "@/app/client-structure-actions";
import {saveInstallationDetails} from "@/app/installation-actions";
import {loadContractMaterialMatrix,loadMaterialProfile,saveContractMatrixQuantities,saveMaterialProfileConfig,syncOpenCampaignMaterials} from "@/app/material-profile-actions";
import SuppliersModule from "@/components/modules/SuppliersModule";
import AcContractConfig from "@/components/AcContractConfig";
import GuideConfigurationSimulation from "@/components/modules/GuideConfigurationSimulation";

type Installation={id:string;name:string;address?:string|null;region?:string|null;city?:string|null;commune?:string|null;surface_m2?:number|null;collaborator_count?:number|null;delivery_contact_name?:string|null;delivery_email?:string|null;general_email?:string|null;delivery_phone?:string|null;phone?:string|null;active?:boolean};
type Contract={id:string;name:string;code?:string|null;net_budget?:number|null;installations:Installation[]};
export type ClientInstallationGroup={id:string;legal_name:string;rut?:string|null;business_center?:string|null;contracts:Contract[]};
type Assignment={id?:string;material_id:string;installation_id?:string|null;authorized:boolean;authorized_qty:number;source_quantity?:number|null;source_reference?:string|null;notes?:string|null;manually_overridden?:boolean};
type ProfileMaterial={id:string;family?:string|null;name:string;presentation?:string|null;unit?:string|null;supplier_code?:string|null;current_net_price?:number|null};
type HistorySummary={count:number;total_qty:number;average_qty:number;max_qty:number;total_net:number;periods:any[]};
type ProfileRow={assigned:boolean;authorized_qty:number;historical_reference_qty:number|null;period_type:string;notes:string;source:"general"|"exception"|"none";manual:boolean;original_qty:number;original_historical_reference_qty:number|null;original_assigned:boolean;original_notes:string};
type ProfileTarget={client:string;contract:Contract;installation:Installation|null;mode:"contract"|"exception"};
const clean=(v:unknown)=>String(v??"").trim();
const normalized=(v:unknown)=>clean(v).toLocaleLowerCase("es-CL");
const money=(value:number|null|undefined)=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(Number(value||0));
const number=(value:number|null|undefined)=>new Intl.NumberFormat("es-CL",{maximumFractionDigits:2}).format(Number(value||0));
const sameIds=(a:string[]|undefined,b:string[]|undefined)=>[...(a||[])].sort().join("|")===[...(b||[])].sort().join("|");

export default function ClientInstallationsModule({clients,forceExpanded=false,role="",planningOnly=false}:{clients:ClientInstallationGroup[];forceExpanded?:boolean;role?:string;planningOnly?:boolean}){
 const [masterView,setMasterView]=useState<"clients"|"suppliers">("clients"),[search,setSearch]=useState(""),[clientTags,setClientTags]=useState<DispatchTag[]>([]),[materialTags,setMaterialTags]=useState<DispatchTag[]>([]),[siteTags,setSiteTags]=useState<DispatchTag[]>([]),[showNewClient,setShowNewClient]=useState(false),[selectedContractId,setSelectedContractId]=useState<string|null>(null),[newInstallation,setNewInstallation]=useState<string|null>(null),[editingContract,setEditingContract]=useState<string|null>(null),[editingInstallation,setEditingInstallation]=useState<string|null>(null);
 const [profileTarget,setProfileTarget]=useState<ProfileTarget|null>(null),[profileMaterials,setProfileMaterials]=useState<ProfileMaterial[]>([]),[catalogMaterials,setCatalogMaterials]=useState<ProfileMaterial[]>([]),[profileRows,setProfileRows]=useState<Record<string,ProfileRow>>({}),[history,setHistory]=useState<Record<string,HistorySummary>>({}),[historyMaterialId,setHistoryMaterialId]=useState<string|null>(null),[canEditHistory,setCanEditHistory]=useState(false),[profileSearch,setProfileSearch]=useState(""),[profileLoading,setProfileLoading]=useState(false),[profileMessage,setProfileMessage]=useState(""),[addMode,setAddMode]=useState(false),[removeMode,setRemoveMode]=useState(false);
 const [installationNavigating,setInstallationNavigating]=useState(false);
 const [matrixSiteId,setMatrixSiteId]=useState(""),[matrixPage,setMatrixPage]=useState(0);
 const [matrixQuantities,setMatrixQuantities]=useState<Record<string,Record<string,string>>>({}),[matrixOriginal,setMatrixOriginal]=useState<Record<string,Record<string,string>>>({}),[matrixInstallationSearch,setMatrixInstallationSearch]=useState(""),[matrixSaving,setMatrixSaving]=useState<string|null>(null);
 const clientRecords=clients.flatMap(c=>c.contracts.flatMap(k=>k.installations.length?k.installations.map(i=>installationSearchContext(i,k,c)):[installationSearchContext({},k,c)]));
 const rows=clients.map(c=>({...c,contracts:c.contracts.map(k=>({...k,installations:k.installations.filter(i=>matchesDispatchContext(installationSearchContext(i,k,c),clientTags,search))})).filter(k=>k.installations.length||matchesDispatchContext(installationSearchContext({},k,c),clientTags,search))})).filter(c=>c.contracts.length);
 const editContext=useMemo(()=>{if(!editingInstallation)return null;for(const client of clients){for(const contract of client.contracts||[]){const installation=(contract.installations||[]).find(item=>item.id===editingInstallation);if(installation)return{client,contract,installation};}}return null;},[clients,editingInstallation]);
 const total=clients.reduce((sum,c)=>sum+c.contracts.reduce((n,k)=>n+k.installations.length,0),0);
 const filteredMaterials=useMemo(()=>profileMaterials.filter(m=>matchesDispatchContext(materialSearchContext(m),materialTags,profileSearch)),[profileMaterials,profileSearch,materialTags]);
 const candidateMaterials=useMemo(()=>{if(!addMode||(!profileSearch.trim()&&!materialTags.length))return[];return catalogMaterials.filter(m=>matchesDispatchContext(materialSearchContext(m),materialTags,profileSearch))},[catalogMaterials,profileSearch,addMode,materialTags]);
 const assignedMaterialIds=useMemo(()=>new Set(profileMaterials.map(m=>m.id)),[profileMaterials]);
 const [catalogPage,setCatalogPage]=useState(0);
 const catalogPages=Math.max(1,Math.ceil(candidateMaterials.length/8)),activeCatalogPage=Math.min(catalogPage,catalogPages-1);
 const dirtyCount=useMemo(()=>Object.values(profileRows).filter(r=>r&&(r.assigned!==r.original_assigned||r.authorized_qty!==r.original_qty||r.historical_reference_qty!==r.original_historical_reference_qty||r.notes!==r.original_notes||Boolean(r.period_type))).length,[profileRows]);

 function hydrateProfile(data:any,target:ProfileTarget){
  const materials=(data.materials||[]) as ProfileMaterial[];
  setProfileTarget(target);setProfileMaterials(materials);setCatalogMaterials((data.catalogMaterials||data.materials||[]) as ProfileMaterial[]);setHistory((data.historyByMaterial||{}) as Record<string,HistorySummary>);setCanEditHistory(Boolean(data.canEditHistoricalReference));
  const assignments=(data.assignments||[]) as Assignment[],general=new Map(assignments.filter(x=>!x.installation_id).map(x=>[x.material_id,x])),specific=new Map(assignments.filter(x=>target.installation&&x.installation_id===target.installation.id).map(x=>[x.material_id,x])),next:Record<string,ProfileRow>={};
  for(const m of materials){const s=target.installation?specific.get(m.id):undefined,g=general.get(m.id),a=s||g,h=(data.historyByMaterial||{})[m.id],initial=Number(a?.authorized_qty??0),assigned=Boolean(a?.authorized),notes=String(a?.notes||""),historicalReference=Number(a?.source_quantity??h?.max_qty??0);next[m.id]={assigned,authorized_qty:initial,historical_reference_qty:historicalReference,period_type:"",notes,source:s?"exception":g?"general":"none",manual:Boolean(a?.manually_overridden),original_qty:initial,original_historical_reference_qty:historicalReference,original_assigned:assigned,original_notes:notes};}
  setProfileRows(next);setMatrixQuantities({});setMatrixOriginal({});setMatrixInstallationSearch("");setSiteTags([]);setAddMode(false);setRemoveMode(false);setProfileSearch("");setMaterialTags([]);
 }
 function hydrateMatrix(data:any,target:ProfileTarget){
  const materials=(data.materials||[]) as ProfileMaterial[];
  const quantities=(data.quantitiesByMaterial||{}) as Record<string,Record<string,string>>;
  setProfileTarget(target);setProfileMaterials(materials);setCatalogMaterials((data.catalogMaterials||[]) as ProfileMaterial[]);setProfileRows({});setHistory({});setCanEditHistory(false);setMatrixSiteId(target.contract.installations[0]?.id||"");setMatrixPage(0);setMatrixQuantities(quantities);setMatrixOriginal(quantities);setMatrixInstallationSearch("");setSiteTags([]);setAddMode(false);setRemoveMode(false);setProfileSearch("");setMaterialTags([]);
 }
 function beginProfile(target:ProfileTarget){
  setMasterView("clients");setShowNewClient(false);setNewInstallation(null);setEditingContract(null);setEditingInstallation(null);setProfileTarget(target);setProfileMaterials([]);setCatalogMaterials([]);setProfileRows({});setHistory({});setMatrixQuantities({});setMatrixOriginal({});setMatrixInstallationSearch("");setSiteTags([]);setProfileSearch("");setMaterialTags([]);setAddMode(false);setRemoveMode(false);setProfileMessage("");setProfileLoading(true);setMatrixNeedsReload(false);
 }
 async function openContractProfile(client:string,contract:Contract){
  const target:ProfileTarget={client,contract,installation:null,mode:"contract"};beginProfile(target);
  try{if(planningOnly||(contract.installations||[]).length>1){const data=await loadContractMaterialMatrix(contract.id);hydrateMatrix(data,target);}else{const data=await loadMaterialProfile(contract.id,null);hydrateProfile(data,target);}}
  catch(e:any){setProfileMessage(e?.message||"No fue posible cargar la configuración");}finally{setProfileLoading(false)}
 }
 async function openProfile(client:string,contract:Contract,installation:Installation){const target:ProfileTarget={client,contract,installation,mode:"exception"};beginProfile(target);try{const data=await loadMaterialProfile(contract.id,installation.id);hydrateProfile(data,target);}catch(e:any){setProfileMessage(e?.message||"No fue posible cargar la configuración");}finally{setProfileLoading(false)}}
 async function reloadProfile(){if(!profileTarget)return;if(profileTarget.installation)await openProfile(profileTarget.client,profileTarget.contract,profileTarget.installation);else await openContractProfile(profileTarget.client,profileTarget.contract)}
 async function saveEditedInstallation(formData:FormData){await saveInstallationDetails(formData);setEditingInstallation(null)}
 const patch=(id:string,values:Partial<ProfileRow>)=>setProfileRows(c=>({...c,[id]:{...c[id],...values}}));
 const setDirectMax=(id:string,value:number)=>setProfileRows(c=>({...c,[id]:{...c[id],authorized_qty:value,assigned:value>0?true:c[id].assigned}}));
 function addMaterial(m:ProfileMaterial){
  if(profileLoading||matrixSaving!==null||matrixNeedsReload||assignedMaterialIds.has(m.id))return;
  setProfileMaterials(c=>c.some(x=>x.id===m.id)?c:[...c,m]);
  if(profileTarget&&!profileTarget.installation&&(planningOnly||(profileTarget.contract.installations||[]).length>1)){setMatrixQuantities(c=>({...c,[m.id]:{}}));setMatrixOriginal(c=>({...c,[m.id]:{}}));setProfileMessage(`${m.name} agregado. Digita el máximo por instalación.`);}
  else{setProfileRows(c=>({...c,[m.id]:{assigned:true,authorized_qty:0,historical_reference_qty:0,period_type:"",notes:"",source:profileTarget?.installation?"exception":"general",manual:true,original_qty:0,original_historical_reference_qty:0,original_assigned:false,original_notes:""}}));setProfileMessage(`${m.name} agregado. Define cantidad y guarda los cambios.`);}
  // Preserve the search and open catalog for consecutive selections.
 }
 const [matrixNeedsReload,setMatrixNeedsReload]=useState(false);
 const matrixChanges=(id:string)=>Object.entries(matrixQuantities[id]||{}).filter(([installation,value])=>value!==(matrixOriginal[id]?.[installation]??""));
 function updateMatrixCell(materialId:string,installationId:string,value:string){setMatrixQuantities(current=>({...current,[materialId]:{...current[materialId],[installationId]:value}}))}
 async function saveMatrixRows(materials:ProfileMaterial[]){
  if(!profileTarget||matrixSaving||matrixNeedsReload)return;
  const pending=materials.map(material=>({material,changes:matrixChanges(material.id)})).filter(row=>row.changes.length);
  if(!pending.length)return;
  if(pending.some(row=>row.changes.some(([,value])=>value!==""&&(!Number.isFinite(Number(value))||Number(value)<0)))){setProfileMessage("Corrige las cantidades inválidas antes de guardar.");return;}
  const reason=window.prompt("Motivo del ajuste de máximos ("+pending.length+" materiales):")?.trim();
  if(!reason){setProfileMessage("Guardado cancelado. Indica el motivo del ajuste.");return;}
  setMatrixSaving(pending.length===1?pending[0].material.id:"batch");setProfileMessage("Guardando cambios de matriz...");
  let completed=0;
  try{
   for(const {material,changes} of pending){
    await saveContractMatrixQuantities({contract_id:profileTarget.contract.id,material_id:material.id,changes:changes.map(([installation_id,value])=>({installation_id,quantity:value===""?null:Number(value)})),reason});
    setMatrixOriginal(current=>({...current,[material.id]:{...matrixQuantities[material.id]}}));
    completed++;
   }
   const sync=await syncOpenCampaignMaterials({contractId:profileTarget.contract.id});
   setProfileMessage(completed+" materiales guardados correctamente. "+sync.message);
  }catch(e:any){setMatrixNeedsReload(true);setProfileMessage(completed+" de "+pending.length+" materiales confirmados. El último guardado puede ser parcial. Recarga la matriz y verifica antes de repetir. "+(e?.message||"Error de guardado"));}finally{setMatrixSaving(null)}
 }
 async function saveMatrixRow(material:ProfileMaterial){await saveMatrixRows([material]);}
 async function saveAll():Promise<boolean>{
  if(!profileTarget)return false;
  const changed=profileMaterials.filter(m=>{const r=profileRows[m.id];return r&&(r.assigned!==r.original_assigned||r.authorized_qty!==r.original_qty||r.historical_reference_qty!==r.original_historical_reference_qty||r.notes!==r.original_notes||Boolean(r.period_type));});
  if(!changed.length){setProfileMessage("Sin cambios pendientes: configuración conservada.");return true;}
  setProfileMessage(`Guardando ${changed.length} cambios...`);
  try{
   for(const m of changed){
    const r=profileRows[m.id],qtyChanged=r.authorized_qty!==r.original_qty,historicalChanged=r.historical_reference_qty!==r.original_historical_reference_qty;
    let reason:string|null=null;
    if(qtyChanged||historicalChanged){
     reason=window.prompt(`Motivo del ajuste para ${m.name}:`)?.trim()||null;
     if(!reason){setProfileMessage("Guardado cancelado: los cambios de máximos o referencia histórica requieren motivo.");return false;}
    }
    await saveMaterialProfileConfig({contract_id:profileTarget.contract.id,installation_id:profileTarget.installation?.id||null,material_id:m.id,assigned:r.assigned,authorized_qty:r.assigned?Number(r.authorized_qty||0):0,historical_reference_qty:r.historical_reference_qty,period_type:r.period_type||null,notes:r.notes||null,override_reason:reason});
   }
   const sync=await syncOpenCampaignMaterials({contractId:profileTarget.contract.id});
   await reloadProfile();
   setProfileMessage("Cambios guardados y auditados. "+sync.message);
   return true;
  }catch(e:any){setProfileMessage(e?.message||"Error al guardar");return false;}
 }
 async function navigateInstallation(delta:number){
  if(!profileTarget?.installation||installationNavigating||profileLoading)return;
  const current=profileTarget;
  const installations=current.contract.installations||[];
  const index=installations.findIndex(item=>item.id===current.installation?.id);
  const next=installations[index+delta];
  if(!next)return;
  setInstallationNavigating(true);
  try{
   const ok=await saveAll();
   if(ok)await openProfile(current.client,current.contract,next);
  }finally{setInstallationNavigating(false);}
 }


 if(planningOnly&&!profileTarget){
  return <section className="panel clientCore"><div className="catalogIntro"><div><h2>Matriz de materiales</h2><p>Máximos por instalación.</p></div></div><div className="coreToolbar"><DispatchContextSearch records={clientRecords} tags={clientTags} query={search} onTags={setClientTags} onQuery={setSearch} placeholder="Cliente, contrato o instalación"/></div><div className="contractIndexList">{rows.flatMap(client=>client.contracts.map(contract=><div className="contractIndexRow" key={contract.id}><span><b>{client.legal_name}</b><small>{contract.name}</small></span><span>{contract.net_budget==null?"Sin presupuesto":money(contract.net_budget)}</span><span>{contract.installations.length} instalaciones</span><button type="button" onClick={()=>{const original=clients.find(c=>c.id===client.id)?.contracts.find(c=>c.id===contract.id);if(original)void openContractProfile(client.legal_name,original)}}>Abrir matriz →</button></div>))}</div>{!rows.some(c=>c.contracts.length)&&<div className="empty"><b>Sin contratos disponibles</b></div>}</section>
 }
 if(showNewClient&&!profileTarget){
  return <section className="panel clientCore materialProfilePage"><div className="materialProfilePageHead"><div><p className="eyebrow">CLIENTES</p><h2>Nuevo cliente</h2></div><button type="button" className="backButton" onClick={()=>setShowNewClient(false)}>← Volver</button></div><form action={createClientContract} className="adminForm"><input name="legal_name" required placeholder="Razón social / cliente"/><input name="rut" placeholder="RUT"/><input name="contract_name" required placeholder="Nombre contrato / región"/><input name="business_center" placeholder="Centro de negocio"/><input name="net_budget" type="number" min="0" placeholder="Flujo económico mensual autorizado"/><button>Guardar cliente</button></form></section>;
 }
 if(editContext&&!profileTarget){
  return <section className="panel clientCore materialProfilePage"><div className="materialProfilePageHead"><div><p className="eyebrow">CLIENTES · INSTALACIONES</p><h2>Editar instalación</h2><p>{editContext.client.legal_name} · {editContext.contract.name}</p></div><button type="button" className="backButton" onClick={()=>setEditingInstallation(null)}>← Volver al contrato</button></div><form action={saveEditedInstallation} className="adminForm installationForm"><input type="hidden" name="installation_id" value={editContext.installation.id}/><label>Nombre instalación<input name="name" required defaultValue={editContext.installation.name}/></label><label>Dirección<input name="address" defaultValue={editContext.installation.address||""}/></label><label>Región<input name="region" defaultValue={editContext.installation.region||""}/></label><label>Ciudad<input name="city" defaultValue={editContext.installation.city||""}/></label><label>Comuna<input name="commune" defaultValue={editContext.installation.commune||""}/></label><label>Superficie (m²)<input name="surface_m2" type="number" min="0" step="0.01" defaultValue={editContext.installation.surface_m2??""}/></label><label>N.º colaboradoras<input name="collaborator_count" type="number" min="0" step="1" defaultValue={editContext.installation.collaborator_count??""}/></label><div className="dedicatedActions"><button type="button" className="secondary" onClick={()=>setEditingInstallation(null)}>Cancelar</button><button type="submit">Guardar instalación</button></div></form></section>;
 }
 if(editingContract&&!profileTarget){
  const contract=clients.flatMap(client=>client.contracts||[]).find(item=>item.id===editingContract);
  if(contract)return <section className="panel clientCore materialProfilePage">
   <div className="materialProfilePageHead"><div><p className="eyebrow">CLIENTES · CONTRATOS</p><h2>Editar contrato</h2><p>{contract.name}</p></div><button type="button" className="backButton" onClick={()=>setEditingContract(null)}>← Volver al contrato</button></div>
   <div className="adminForm"><form action={renameContract} className="inlineAdminForm"><input type="hidden" name="contract_id" value={contract.id}/><input name="name" required defaultValue={contract.name}/><button>Guardar nombre</button></form><form action={updateContractBudget} className="inlineAdminForm"><input type="hidden" name="contract_id" value={contract.id}/><label style={{display:"grid",gap:4}}>Flujo económico mensual autorizado<input name="net_budget" type="number" min="0" step="1" required defaultValue={Number(contract.net_budget||0)}/></label><button>Guardar monto</button></form><small>CLP neto mensual · independiente de los máximos.</small></div>
  </section>;
 }
 if(newInstallation&&!profileTarget){
  const contract=clients.flatMap(client=>client.contracts||[]).find(item=>item.id===newInstallation);
  if(contract)return <section className="panel clientCore materialProfilePage">
   <div className="materialProfilePageHead"><div><p className="eyebrow">CLIENTES · INSTALACIONES</p><h2>Agregar instalación</h2><p>Contrato: <b>{contract.name}</b></p></div><button type="button" className="backButton" onClick={()=>setNewInstallation(null)}>← Volver al contrato</button></div>
   <form action={createContractInstallation} className="adminForm installationForm"><input type="hidden" name="contract_id" value={contract.id}/><input name="name" required placeholder="Nombre instalación"/><input name="region" placeholder="Región"/><input name="city" placeholder="Ciudad"/><input name="commune" placeholder="Comuna"/><input name="address" placeholder="Dirección"/><input name="collaborator_count" type="number" min="0" placeholder="N.º colaboradoras"/><button>Agregar</button></form>
  </section>;
 }

 if(selectedContractId&&!profileTarget&&!editingContract&&!newInstallation&&!editingInstallation){
  let owner:ClientInstallationGroup|null=null,contract:Contract|null=null;
  for(const c of clients){const found=(c.contracts||[]).find(k=>k.id===selectedContractId);if(found){owner=c;contract=found;break}}
  if(owner&&contract)return <section className="panel clientCore contractDedicatedPage"><div className="materialProfilePageHead"><div><button type="button" className="backButton" onClick={()=>setSelectedContractId(null)}>← Contratos</button><p className="eyebrow">CLIENTE · CONTRATO</p><h2>{contract.name}</h2><p>{owner.legal_name}{contract.code?" · "+contract.code:""}</p></div><span className="catalogCount">{contract.installations.length} instalaciones</span></div><div className="contractDedicatedActions"><button type="button" onClick={()=>void openContractProfile(owner!.legal_name,contract!)}>Materiales contrato →</button><button type="button" onClick={()=>setEditingContract(contract!.id)}>Editar contrato →</button><button type="button" onClick={()=>setNewInstallation(contract!.id)}>+ Instalación</button></div>{["Admin Total","Gerencia","Admin"].includes(role)&&<details className="acContractDetails"><summary>Control económico de materiales (opcional)</summary><AcContractConfig contractId={contract.id}/></details>}<div className="contractInstallationList">{contract.installations.map(item=><div key={item.id} className="contractInstallationRow"><span><b>{item.name}</b><small>{[item.address,item.commune,item.city,item.region].filter(Boolean).join(" · ")||"Ubicación pendiente"}</small></span><span>{item.surface_m2!=null?number(item.surface_m2)+" m²":"Sin superficie"}</span><div><button type="button" onClick={()=>setEditingInstallation(item.id)}>Editar →</button><button type="button" onClick={()=>void openProfile(owner!.legal_name,contract!,item)}>Materiales →</button></div></div>)}</div></section>;
 }
 if(masterView==="suppliers")return <><div className="panel" style={{marginBottom:12}}><div className="consolidatedViewSwitch"><button type="button" onClick={()=>setMasterView("clients")}>Clientes e instalaciones</button><button type="button" className="active">Proveedores</button></div></div><SuppliersModule/></>;
 if(profileTarget&&historyMaterialId){
  const material=profileMaterials.find(m=>m.id===historyMaterialId);
  const h=history[historyMaterialId];
  return <section className="panel clientCore materialProfilePage"><div className="materialProfilePageHead"><div><button type="button" className="backButton" onClick={()=>setHistoryMaterialId(null)}>← Volver a materiales</button><p className="eyebrow">HISTORIAL DE MATERIAL</p><h2>{material?.name||"Material"}</h2><p>{profileTarget.installation?.name||profileTarget.contract.name} · {profileTarget.client}</p></div><span className="catalogCount">{h?.count||0} períodos</span></div>{h?.periods?.length?<div className="materialHistoryList">{h.periods.map((p:any,i:number)=><div className="materialHistoryRow" key={i}><span><b>{p.period_label||p.delivered_at||"Período"}</b><small>{p.source_reference||"Histórico"}</small></span><strong>{p.quantity}</strong></div>)}</div>:<div className="empty"><b>Sin historial disponible</b></div>}</section>;
 }
 if(profileTarget){
  const isInstallation=Boolean(profileTarget.installation),isMatrix=!isInstallation&&(planningOnly||(profileTarget.contract.installations||[]).length>1);
  const assignedCount=isMatrix?profileMaterials.length:Object.values(profileRows).filter(r=>r.assigned).length;
  const visibleInstallations=(profileTarget.contract.installations||[]).filter(item=>matchesDispatchContext(installationSearchContext(item,profileTarget.contract,{legal_name:profileTarget.client}),siteTags,matrixInstallationSearch));
  const matrixSite=visibleInstallations.find(i=>i.id===matrixSiteId)||visibleInstallations[0];
  const pageCount=Math.max(1,Math.ceil(filteredMaterials.length/12)),activePage=Math.min(matrixPage,pageCount-1);
  const valueFor=(installationId?:string)=>{let total=0,missing=false;for(const m of profileMaterials){const qty=installationId?Number(matrixQuantities[m.id]?.[installationId]||0):Object.values(matrixQuantities[m.id]||{}).reduce((s,v)=>s+Number(v||0),0);if(!Number.isFinite(qty)||qty<0){missing=true;continue}if(qty>0){if(m.current_net_price==null||!Number.isFinite(Number(m.current_net_price))){missing=true;continue}total+=qty*Number(m.current_net_price)}}return missing?null:total};
  const siteNet=matrixSite?valueFor(matrixSite.id):null,contractNet=valueFor();
  return <section className="panel clientCore materialProfilePage">
   <div className="materialProfilePageHead"><div><button type="button" className="backButton" onClick={()=>setProfileTarget(null)}>← Volver</button><p className="eyebrow">{isInstallation?"MATERIALES DE INSTALACIÓN":isMatrix?"MATRIZ MATERIAL × INSTALACIÓN":"PERFIL GLOBAL DEL CONTRATO"}</p><h2>{profileTarget.installation?.name||profileTarget.contract.name}</h2><p><b>{profileTarget.client}</b>{isInstallation?` · ${profileTarget.contract.name}`:""}</p></div><span className="catalogCount">{assignedCount} materiales activos</span></div>
   {isInstallation&&<div className="materialProfileToolbar" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
    <button type="button" disabled={installationNavigating||profileLoading||(profileTarget.contract.installations||[]).findIndex(item=>item.id===profileTarget.installation?.id)===0} onClick={()=>void navigateInstallation(-1)}>← Guardar y anterior</button>
    <strong>Instalación {(profileTarget.contract.installations||[]).findIndex(item=>item.id===profileTarget.installation?.id)+1} de {(profileTarget.contract.installations||[]).length}</strong>
    <button type="button" disabled={installationNavigating||profileLoading||(profileTarget.contract.installations||[]).findIndex(item=>item.id===profileTarget.installation?.id)>=(profileTarget.contract.installations||[]).length-1} onClick={()=>void navigateInstallation(1)}>{installationNavigating?"Guardando…":"Guardar y siguiente →"}</button>
   </div>}
   {isMatrix&&<small className="materialProfileHelp">Vacío: no asignado · 0: sin cantidad autorizada.</small>}
   {isMatrix?<>
    <div className="materialProfileToolbar profileToolbarStandard"><DispatchContextSearch records={(addMode?catalogMaterials:profileMaterials).map(materialSearchContext)} tags={materialTags} query={profileSearch} onTags={v=>{setMaterialTags(v);setMatrixPage(0);setCatalogPage(0)}} onQuery={v=>{setProfileSearch(v);setMatrixPage(0);setCatalogPage(0)}} placeholder="Código, producto o familia"/><div className="profileToolbarActions"><button type="button" className={addMode?"active":""} onClick={()=>{setAddMode(v=>!v);setCatalogPage(0)}} aria-pressed={addMode}>{addMode?"Terminar selección":"+ Agregar material"}</button></div></div>
    {addMode&&<div className="profileAddResults multiMaterialResults">{(profileSearch.trim()||materialTags.length)?candidateMaterials.length?<><p className="materialSelectionSummary" role="status">{candidateMaterials.filter(m=>assignedMaterialIds.has(m.id)).length} de {candidateMaterials.length} agregados a la configuración</p>{candidateMaterials.slice(activeCatalogPage*8,(activeCatalogPage+1)*8).map(m=>{const added=assignedMaterialIds.has(m.id);return <button type="button" key={m.id} className={added?"materialAlreadyAdded":""} disabled={added||profileLoading||matrixSaving!==null||matrixNeedsReload} onClick={()=>addMaterial(m)} aria-label={(added?"Agregado: ":"Agregar: ")+m.name}><span><b>{m.name}</b><small>{[m.family,m.supplier_code,m.presentation,m.unit].filter(Boolean).join(" · ")}</small></span><strong>{added?"✓ Agregado":"Agregar"}</strong></button>})}{catalogPages>1&&<div className="campaignPagination"><span>{activeCatalogPage+1}/{catalogPages}</span><button type="button" disabled={activeCatalogPage===0} onClick={()=>setCatalogPage(activeCatalogPage-1)}>Anterior</button><button type="button" disabled={activeCatalogPage+1>=catalogPages} onClick={()=>setCatalogPage(activeCatalogPage+1)}>Siguiente</button></div>}</>:<p className="muted">Sin coincidencias.</p>:<p className="muted">Sin búsqueda.</p>}</div>}
    <div className="matrixEconomics"><div><small>Presupuesto mensual contrato</small><b>{profileTarget.contract.net_budget==null?"No configurado":money(profileTarget.contract.net_budget)}</b></div><div><small>Máximos mensuales · contrato</small><b>{contractNet===null?"Sin valor completo":money(contractNet)}</b></div><div><small>Instalación seleccionada</small><b>{siteNet===null?"Sin valor completo":money(siteNet)}</b></div></div>
    {profileTarget.contract.net_budget!=null&&contractNet!==null&&<p className="matrixVariance" role="status">Saldo mensual proyectado del contrato: <b>{money(Number(profileTarget.contract.net_budget)-contractNet)}</b>{contractNet>Number(profileTarget.contract.net_budget)?" · Revisar configuración":""}</p>}
    <div className="matrixSiteNav"><details className="matrixSiteSearch"><summary>Buscar instalación</summary><DispatchContextSearch records={profileTarget.contract.installations.map(i=>installationSearchContext(i,profileTarget.contract,{legal_name:profileTarget.client}))} tags={siteTags} query={matrixInstallationSearch} onTags={v=>{setSiteTags(v);setMatrixPage(0)}} onQuery={v=>{setMatrixInstallationSearch(v);setMatrixPage(0)}} placeholder="Instalación, comuna o ciudad"/></details><label>Instalación<select value={matrixSite?.id||""} onChange={e=>{setMatrixSiteId(e.target.value);setMatrixPage(0)}}><option value="" disabled>Selecciona instalación</option>{visibleInstallations.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label><button type="button" disabled={!matrixSite||visibleInstallations.indexOf(matrixSite)<=0} onClick={()=>{if(matrixSite){setMatrixSiteId(visibleInstallations[visibleInstallations.indexOf(matrixSite)-1].id);setMatrixPage(0)}}}>Anterior</button><button type="button" disabled={!matrixSite||visibleInstallations.indexOf(matrixSite)>=visibleInstallations.length-1} onClick={()=>{if(matrixSite){setMatrixSiteId(visibleInstallations[visibleInstallations.indexOf(matrixSite)+1].id);setMatrixPage(0)}}}>Siguiente</button></div>
    {!profileLoading&&matrixSite&&<GuideConfigurationSimulation key={profileTarget.contract.id} contractId={profileTarget.contract.id} installation={matrixSite.name} catalog={catalogMaterials} sites={profileTarget.contract.installations}/>}
    {profileMessage&&<p className="note" role="status">{profileMessage}</p>}
    {matrixNeedsReload?<button type="button" disabled={matrixSaving!==null} onClick={()=>void reloadProfile()}>Recargar y verificar matriz</button>:<button type="button" disabled={profileLoading||matrixSaving!==null||!profileMaterials.some(m=>matrixChanges(m.id).length)} onClick={()=>void saveMatrixRows(profileMaterials)}>{matrixSaving?"Guardando…":"Guardar cambios de matriz"}</button>}
    {profileLoading?<div className="empty"><b>Cargando matriz...</b></div>:!matrixSite?<div className="empty"><b>No hay instalaciones coincidentes</b></div>:profileMaterials.length?<div className="matrixCompactList" role="region" aria-label="Máximos mensuales de la instalación"><div className="matrixCompactHeader"><span>Material · valor unitario</span><span>Máx. mensual</span><span>Neto mensual</span></div>{filteredMaterials.slice(activePage*12,(activePage+1)*12).map(m=>{const value=matrixQuantities[m.id]?.[matrixSite.id]??"",dirty=value!==(matrixOriginal[m.id]?.[matrixSite.id]??""),line=m.current_net_price==null?null:Number(value||0)*Number(m.current_net_price);return <article className="matrixCompactRow" key={m.id}><span><b>{m.name}</b><small>{[m.presentation,m.unit,m.current_net_price==null?"Sin precio":money(m.current_net_price)].filter(Boolean).join(" · ")}</small>{dirty&&<small>Cambio pendiente</small>}</span><input type="number" min="0" step="any" placeholder="—" aria-label={"Máximo mensual de "+m.name+" en "+matrixSite.name} value={value} disabled={matrixSaving!==null||matrixNeedsReload} onChange={e=>updateMatrixCell(m.id,matrixSite.id,e.target.value)}/><strong>{line===null?"Sin precio":money(line)}</strong></article>})}{!filteredMaterials.length&&<p>Sin materiales coincidentes.</p>}<div className="campaignPagination"><span>{filteredMaterials.length} materiales · {activePage+1}/{pageCount}</span><button type="button" disabled={activePage===0} onClick={()=>setMatrixPage(activePage-1)}>Anterior</button><button type="button" disabled={activePage+1>=pageCount} onClick={()=>setMatrixPage(activePage+1)}>Siguiente</button></div></div>:<div className="empty"><b>Sin materiales configurados</b></div>}
    
   </>:<>
    <div className="materialProfileToolbar profileToolbarStandard"><DispatchContextSearch records={(addMode?catalogMaterials:profileMaterials).map(materialSearchContext)} tags={materialTags} query={profileSearch} onTags={v=>{setMaterialTags(v);setMatrixPage(0);setCatalogPage(0)}} onQuery={v=>{setProfileSearch(v);setMatrixPage(0);setCatalogPage(0)}} placeholder="Código, producto o familia"/><div className="profileToolbarActions"><button type="button" className={addMode?"active":""} onClick={()=>{setAddMode(v=>!v);setRemoveMode(false);setCatalogPage(0)}} aria-pressed={addMode}>{addMode?"Terminar selección":"+ Agregar material"}</button><button type="button" className={removeMode?"active dangerAction":""} onClick={()=>{setRemoveMode(v=>!v);setAddMode(false);setProfileSearch("")}}>Quitar material</button></div></div>
    {addMode&&<div className="profileAddResults multiMaterialResults">{(profileSearch.trim()||materialTags.length)?candidateMaterials.length?<><p className="materialSelectionSummary" role="status">{candidateMaterials.filter(m=>assignedMaterialIds.has(m.id)).length} de {candidateMaterials.length} agregados a la configuración</p>{candidateMaterials.slice(activeCatalogPage*8,(activeCatalogPage+1)*8).map(m=>{const added=assignedMaterialIds.has(m.id);return <button type="button" key={m.id} className={added?"materialAlreadyAdded":""} disabled={added||profileLoading||matrixSaving!==null||matrixNeedsReload} onClick={()=>addMaterial(m)} aria-label={(added?"Agregado: ":"Agregar: ")+m.name}><span><b>{m.name}</b><small>{[m.family,m.supplier_code,m.presentation,m.unit].filter(Boolean).join(" · ")}</small></span><strong>{added?"✓ Agregado":"Agregar"}</strong></button>})}{catalogPages>1&&<div className="campaignPagination"><span>{activeCatalogPage+1}/{catalogPages}</span><button type="button" disabled={activeCatalogPage===0} onClick={()=>setCatalogPage(activeCatalogPage-1)}>Anterior</button><button type="button" disabled={activeCatalogPage+1>=catalogPages} onClick={()=>setCatalogPage(activeCatalogPage+1)}>Siguiente</button></div>}</>:<p className="muted">Sin coincidencias.</p>:<p className="muted">Sin búsqueda.</p>}</div>}
    {profileMessage&&<p className="note">{profileMessage}</p>}
    {profileLoading?<div className="empty"><b>Cargando...</b></div>:profileMaterials.length?<div className="materialProfileList materialProfileDedicated">{filteredMaterials.map(m=>{const r=profileRows[m.id],h=history[m.id],hasHistory=Boolean(h?.count);return <article key={m.id} className={`${r?.assigned?"assigned":""} ${!r?.assigned?"pendingRemoval":""}`}><div className="materialProfileIdentity"><div className="materialProfileToggle">{removeMode&&<input aria-label={`Quitar ${m.name}`} type="checkbox" checked={!Boolean(r?.assigned)} onChange={e=>patch(m.id,{assigned:!e.target.checked})}/>}<span><b>{m.name}</b><small>{[m.family,m.supplier_code,m.name,m.presentation,m.unit].filter(Boolean).join(" · ")}</small>{r?.source==="exception"&&isInstallation?<small className="linkedState">Excepción local</small>:null}</span></div></div><div className="profileMetric"><small>Hist. acum.</small><b>{hasHistory?h.total_qty:"ND"}</b></div><div className="profileMetric"><small>Prom. hist.</small><b>{hasHistory?h.average_qty.toFixed(2):"ND"}</b></div><div className="profileMetric"><small>Máx. hist.</small><b>{hasHistory?h.max_qty:"ND"}</b></div><label className="profileField">Base hist.<input type="number" min="0" step="any" disabled={!canEditHistory||!r?.assigned} value={r?.historical_reference_qty??0} onChange={e=>patch(m.id,{historical_reference_qty:Number(e.target.value)})}/><small>{canEditHistory?"Gerencia / Admin":"Solo lectura"}</small></label><label className="profileField">Máx. mensual<input type="number" min="0" step="any" disabled={!r?.assigned} value={r?.authorized_qty??0} onChange={e=>setDirectMax(m.id,Number(e.target.value))}/><small>Regla vigente</small></label><label className="profileField">Periodo<select disabled={!r?.assigned} value={r?.period_type||""} onChange={e=>patch(m.id,{period_type:e.target.value})}><option value="">Sin cambio</option><option>Mensual</option><option>Bimensual</option><option>Trimestral</option><option>Cuatrimestral</option><option>Semestral</option></select></label><label className="materialProfileNotes profileField">Obs.<input disabled={!r?.assigned} value={r?.notes||""} onChange={e=>patch(m.id,{notes:e.target.value})}/></label>{h?.periods?.length?<button type="button" className="historyOpenButton" onClick={()=>setHistoryMaterialId(m.id)}>Historial ({h.periods.length}) →</button>:null}</article>})}</div>:<div className="empty"><b>Sin materiales configurados</b></div>}
    <p className="catalogNote materialProfileFoot">Base hist. = referencia · Máx. mensual = autorización · ND = no disponible.</p>{dirtyCount>0&&<div className="profileSaveBar"><span><b>{dirtyCount}</b> cambio{dirtyCount===1?"":"s"} pendiente{dirtyCount===1?"":"s"}</span><button type="button" onClick={reloadProfile}>Descartar</button><button type="button" onClick={()=>void saveAll()}>Guardar cambios</button></div>}
   </>}
  </section>
 }
 return <section className="panel clientCore"><div className="catalogIntro"><div><h2>Clientes y contratos</h2></div><span className="catalogCount">{clients.length} clientes · {total} instalaciones</span></div><div className="consolidatedViewSwitch" style={{marginBottom:12}}><button type="button" className="active">Clientes e instalaciones</button><button type="button" onClick={()=>setMasterView("suppliers")}>Proveedores</button></div><div className="coreToolbar"><DispatchContextSearch records={clientRecords} tags={clientTags} query={search} onTags={setClientTags} onQuery={setSearch} placeholder="Cliente, contrato o instalación"/><button type="button" onClick={()=>setShowNewClient(true)}>+ Nuevo cliente</button></div><div className="contractIndexList"><div className="contractIndexRow head"><span>Cliente / contrato</span><span>Presupuesto</span><span>Instalaciones</span><span></span></div>{rows.flatMap(client=>client.contracts.map(contract=><div className="contractIndexRow" key={contract.id}><span><b>{client.legal_name}</b><small>{contract.name}{contract.code?" · "+contract.code:""}</small></span><span>{money(contract.net_budget)}</span><span>{contract.installations.length}</span><button type="button" onClick={()=>setSelectedContractId(contract.id)}>Abrir →</button></div>))}</div>{!rows.some(c=>c.contracts.length)&&<div className="empty"><b>Sin contratos</b></div>}</section>
}
