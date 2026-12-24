"use client";
import ActionFeedbackForm from "@/components/ActionFeedbackForm";
import {OperationalBack} from "@/components/OperationalBack";
import DispatchContextSearch from "./DispatchContextSearch";
import {installationSearchContext,materialSearchContext,matchesDispatchContext,type DispatchTag} from "@/lib/dispatch-search";
import {useEffect,useMemo,useRef,useState,type KeyboardEvent} from "react";
import {nextMatrixPosition,matrixMaterialVisible} from "@/lib/material-profile-effective";
import {LocationFields,ContactFields,ContractDetailsFields,type ContactSettings,type ResponsibleContact} from "./ClientContactFields";
import {configuredMonthlyBudget} from "@/lib/client-budget-record";
import {directoryHref,missingResponsibleFields} from "@/lib/installation-contact-status";
import {createContractInstallation,updateContractDetails} from "@/app/client-structure-actions";
import {saveInstallationDetails} from "@/app/installation-actions";
import {loadContractMaterialMatrix,loadMaterialProfile,loadMaterialMaximumChanges,saveContractMatrixQuantities,saveMaterialProfileConfig,syncOpenCampaignMaterials} from "@/app/material-profile-actions";
import SuppliersModule from "@/components/modules/SuppliersModule";
import AcContractConfig from "@/components/AcContractConfig";
import InstallationDeliveryReconciliation from "@/components/InstallationDeliveryReconciliation";

type Installation={id:string;name:string;address?:string|null;region?:string|null;city?:string|null;commune?:string|null;surface_m2?:number|null;collaborator_count?:number|null;delivery_contact_name?:string|null;delivery_email?:string|null;general_email?:string|null;delivery_phone?:string|null;phone?:string|null;base_data?:{responsible_contact?:ResponsibleContact}|null;active?:boolean};
type Contract={id:string;name:string;code?:string|null;net_budget?:number|null;start_date?:string|null;end_date?:string|null;rules?:ContactSettings|null;installations:Installation[]};
export type ClientInstallationGroup={id:string;legal_name:string;rut?:string|null;business_center?:string|null;business_center_id?:string|null;address?:string|null;central_phone?:string|null;central_email?:string|null;tender_data?:{headquarters?:{region?:string|null;city?:string|null;commune?:string|null}}|null;contracts:Contract[]};
type Assignment={campaign_quantity_span_months?:number|null;id?:string;material_id:string;installation_id?:string|null;authorized:boolean;authorized_qty:number;source_quantity?:number|null;source_reference?:string|null;notes?:string|null;manually_overridden?:boolean};
type ProfileMaterial={id:string;family?:string|null;name:string;presentation?:string|null;unit?:string|null;supplier_code?:string|null;current_net_price?:number|null};
type HistorySummary={count:number;total_qty:number;average_qty:number;max_qty:number;total_net:number;periods:any[]};
type ProfileRow={adjustment_reason?:string;assigned:boolean;authorized_qty:number;authorized_input?:string;historical_input?:string;historical_reference_qty:number|null;period_type:string;original_period_type?:string;notes:string;source:"general"|"exception"|"none";manual:boolean;original_qty:number;original_historical_reference_qty:number|null;original_assigned:boolean;original_notes:string};
type MaxChange={id:string;at:string|null;actor:string;oldQty:number|null;newQty:number|null;oldPeriod:number|null;newPeriod:number|null;reason:string;scope:string};
const requiresMaximumReason=(r:ProfileRow|undefined)=>Boolean(r&&r.original_assigned&&(r.authorized_qty!==r.original_qty||r.assigned!==r.original_assigned||r.period_type!==(r.original_period_type||"")));
type ProfileTarget={client:string;contract:Contract;installation:Installation|null;mode:"contract"|"exception"};
const periodLabels:Record<number,string>={1:"Mensual",2:"Bimensual",3:"Trimestral",4:"Cuatrimestral",6:"Semestral"};
const clean=(v:unknown)=>String(v??"").trim();
const normalized=(v:unknown)=>clean(v).toLocaleLowerCase("es-CL");
const money=(value:number|null|undefined)=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(Number(value||0));
const number=(value:number|null|undefined)=>new Intl.NumberFormat("es-CL",{maximumFractionDigits:2}).format(Number(value||0));
function monthlyMaterialNet(qty:number, months:number, price:number|null|undefined):number|null{
 if(!Number.isFinite(qty)||qty<0)return null;
 if(qty===0)return 0;
 if(!Number.isFinite(months)||months<=0||price==null||!Number.isFinite(Number(price))||Number(price)<0)return null;
 return qty*Number(price)/months;
}
function matrixMonthlyNet(materials:ProfileMaterial[], quantities:Record<string,Record<string,string>>, periods:Record<string,Record<string,string>>, includeSite:(id:string)=>boolean):number|null{
 let sum=0;
 for(const m of materials)for(const [id,raw] of Object.entries(quantities[m.id]||{})){
  if(!includeSite(id))continue;
  const line=monthlyMaterialNet(Number(raw||0),Number(periods[m.id]?.[id]),m.current_net_price);
  if(line===null)return null;
  sum+=line;
 }
 return sum;
}
function projectedMonthlyBudget(site:number|null,others:number|null,budget:number|null|undefined){
 const total=site===null||others===null?null:site+others;
 const remaining=total===null||budget==null||!Number.isFinite(Number(budget))?null:Number(budget)-total;
 return{total,remaining};
}
const sameIds=(a:string[]|undefined,b:string[]|undefined)=>[...(a||[])].sort().join("|")===[...(b||[])].sort().join("|");

export default function ClientInstallationsModule({clients,forceExpanded=false,role="",planningOnly=false}:{clients:ClientInstallationGroup[];forceExpanded?:boolean;role?:string;planningOnly?:boolean}){
 const [masterView,setMasterView]=useState<"clients"|"suppliers">("clients"),[search,setSearch]=useState(""),[clientTags,setClientTags]=useState<DispatchTag[]>([]),[materialTags,setMaterialTags]=useState<DispatchTag[]>([]),[siteTags,setSiteTags]=useState<DispatchTag[]>([]),[selectedContractId,setSelectedContractId]=useState<string|null>(null),[newInstallation,setNewInstallation]=useState<string|null>(null),[editingContract,setEditingContract]=useState<string|null>(null),[editingInstallation,setEditingInstallation]=useState<string|null>(null);
 const [deliveryHistoryContractId,setDeliveryHistoryContractId]=useState<string|null>(null);
 const [profileTarget,setProfileTarget]=useState<ProfileTarget|null>(null),[profileMaterials,setProfileMaterials]=useState<ProfileMaterial[]>([]),[catalogMaterials,setCatalogMaterials]=useState<ProfileMaterial[]>([]),[profileRows,setProfileRows]=useState<Record<string,ProfileRow>>({}),[history,setHistory]=useState<Record<string,HistorySummary>>({}),[historyMaterialId,setHistoryMaterialId]=useState<string|null>(null),[canEditHistory,setCanEditHistory]=useState(false),[profileSearch,setProfileSearch]=useState(""),[profileLoading,setProfileLoading]=useState(false),[profileMessage,setProfileMessage]=useState(""),[addMode,setAddMode]=useState(false),[removeMode,setRemoveMode]=useState(false);
 const [installationNavigating,setInstallationNavigating]=useState(false);
 const [otherSitesMonthly,setOtherSitesMonthly]=useState<number|null>(null);
 const [outerBudget,setOuterBudget]=useState<{contractId:string;loading:boolean;error:string;configured:number|null;sites:Record<string,number|null>}|null>(null);
 const [officeTab,setOfficeTab]=useState<string|null>(null);
 const [matrixSiteId,setMatrixSiteId]=useState(""),[matrixPage,setMatrixPage]=useState(0),[sitePicker,setSitePicker]=useState(false);
 const [matrixGeneral,setMatrixGeneral]=useState<string[]>([]),[matrixGeneralOriginal,setMatrixGeneralOriginal]=useState<string[]>([]),[focusRequest,setFocusRequest]=useState(0);
 const saveLock=useRef(false),quantityScope=useRef<HTMLElement>(null),focusPending=useRef(false);
 function focusFirst(){focusPending.current=true;setFocusRequest(n=>n+1)}

 const [maximumAudit,setMaximumAudit]=useState<{name:string;rows:MaxChange[];loading:boolean;error:string}|null>(null),[matrixAdjustmentReason,setMatrixAdjustmentReason]=useState("");
 const [matrixQuantities,setMatrixQuantities]=useState<Record<string,Record<string,string>>>({}),[matrixOriginal,setMatrixOriginal]=useState<Record<string,Record<string,string>>>({}),[matrixInstallationSearch,setMatrixInstallationSearch]=useState(""),[matrixSaving,setMatrixSaving]=useState<string|null>(null);
 const [matrixPeriods,setMatrixPeriods]=useState<Record<string,Record<string,string>>>({}),[matrixPeriodsOriginal,setMatrixPeriodsOriginal]=useState<Record<string,Record<string,string>>>({}),[periodsAvailable,setPeriodsAvailable]=useState(false);
  useEffect(()=>{if(!focusPending.current||profileLoading||installationNavigating||matrixSaving!==null)return;const node=quantityScope.current?.querySelector<HTMLInputElement>("input[data-max-cell]:not(:disabled)");if(node){focusPending.current=false;node.focus();node.select();}},[focusRequest,profileLoading,installationNavigating,matrixSaving,matrixSiteId,matrixPage,profileTarget]);
 const clientRecords=clients.flatMap(c=>c.contracts.flatMap(k=>k.installations.length?k.installations.map(i=>installationSearchContext(i,k,c)):[installationSearchContext({},k,c)]));
 const rows=clients.map(c=>({...c,contracts:c.contracts.map(k=>({...k,installations:k.installations.filter(i=>matchesDispatchContext(installationSearchContext(i,k,c),clientTags,search))})).filter(k=>k.installations.length||matchesDispatchContext(installationSearchContext({},k,c),clientTags,search))})).filter(c=>c.contracts.length);
 const editContext=useMemo(()=>{if(!editingInstallation)return null;for(const client of clients){for(const contract of client.contracts||[]){const installation=(contract.installations||[]).find(item=>item.id===editingInstallation);if(installation)return{client,contract,installation};}}return null;},[clients,editingInstallation]);
 const total=clients.reduce((sum,c)=>sum+c.contracts.reduce((n,k)=>n+k.installations.length,0),0);
 const filteredMaterials=useMemo(()=>profileMaterials.filter(m=>matchesDispatchContext(materialSearchContext(m),materialTags,profileSearch)),[profileMaterials,profileSearch,materialTags]);
 const candidateMaterials=useMemo(()=>{if(!addMode)return[];return catalogMaterials.filter(m=>matchesDispatchContext(materialSearchContext(m),materialTags,profileSearch))},[catalogMaterials,profileSearch,addMode,materialTags]);
 const matrixMode=Boolean(profileTarget&&!profileTarget.installation);
 const assignedMaterialIds=useMemo(()=>new Set(matrixMode?matrixGeneral:profileMaterials.map(m=>m.id)),[matrixMode,matrixGeneral,profileMaterials]);
 const [catalogPage,setCatalogPage]=useState(0);
 const catalogPages=Math.max(1,Math.ceil(candidateMaterials.length/8)),activeCatalogPage=Math.min(catalogPage,catalogPages-1);
 const [showProfileValidation,setShowProfileValidation]=useState(false);
 const missingMax=(r:ProfileRow|undefined)=>Boolean(r?.assigned&&((!r.original_assigned&&r.authorized_input===undefined)||r.authorized_input===""||!Number.isFinite(r.authorized_qty)||r.authorized_qty<0));
 const missingPeriod=(r:ProfileRow|undefined)=>Boolean(r?.assigned&&r.authorized_qty>0&&!r.period_type);
 const revealProfileField=(id:string,field:"max"|"period"|"reason",message:string)=>{
  setShowProfileValidation(true);setAddMode(false);setProfileSearch("");setMaterialTags([]);setProfileMessage(message);
  window.requestAnimationFrame(()=>document.getElementById(`profile-${field}-${id}`)?.focus());
 };
 const dirtyCount=useMemo(()=>Object.values(profileRows).filter(r=>r&&(r.assigned!==r.original_assigned||r.authorized_qty!==r.original_qty||r.historical_reference_qty!==r.original_historical_reference_qty||r.notes!==r.original_notes||r.period_type!==(r.original_period_type||""))).length,[profileRows]);

 useEffect(()=>{
  if(!selectedContractId||profileTarget||editingInstallation||editingContract||newInstallation||officeTab||deliveryHistoryContractId)return;
  const contractId=selectedContractId;let active=true;
  setOuterBudget({contractId,loading:true,error:"",configured:null,sites:{}});
  loadContractMaterialMatrix(contractId).then(data=>{
   if(!active)return;
   const configured=matrixMonthlyNet(data.materials,data.quantitiesByMaterial,data.periodsByMaterial,()=>true);
   const sites=Object.fromEntries(data.installations.map(site=>[site.id,matrixMonthlyNet(data.materials,data.quantitiesByMaterial,data.periodsByMaterial,id=>id===site.id)]));
   setOuterBudget({contractId,loading:false,error:"",configured,sites});
  }).catch(e=>{if(active)setOuterBudget({contractId,loading:false,error:e?.message||"No fue posible consultar la configuración mensual",configured:null,sites:{}})});
  return()=>{active=false};
 },[selectedContractId,profileTarget,editingInstallation,editingContract,newInstallation,officeTab,deliveryHistoryContractId]);

 function hydrateProfile(data:any,target:ProfileTarget){
  const materials=(data.materials||[]) as ProfileMaterial[];
  setProfileTarget(target);setProfileMaterials(materials);setCatalogMaterials((data.catalogMaterials||data.materials||[]) as ProfileMaterial[]);setHistory((data.historyByMaterial||{}) as Record<string,HistorySummary>);setCanEditHistory(Boolean(data.canEditHistoricalReference));
  const assignments=(data.assignments||[]) as Assignment[],general=new Map(assignments.filter(x=>!x.installation_id).map(x=>[x.material_id,x])),specific=new Map(assignments.filter(x=>target.installation&&x.installation_id===target.installation.id).map(x=>[x.material_id,x])),next:Record<string,ProfileRow>={};
  for(const m of materials){const s=target.installation?specific.get(m.id):undefined,g=general.get(m.id),a=s||g,h=(data.historyByMaterial||{})[m.id],initial=Number(a?.authorized_qty??0),assigned=Boolean(a?.authorized),notes=String(a?.notes||""),historicalReference=a?.source_quantity!=null||h?.max_qty!=null?Number(a?.source_quantity??h?.max_qty):null;next[m.id]={assigned,authorized_qty:initial,historical_reference_qty:historicalReference,period_type:periodLabels[Number(a?.campaign_quantity_span_months)]||(initial>0?"Mensual":""),original_period_type:periodLabels[Number(a?.campaign_quantity_span_months)]||(initial>0?"Mensual":""),notes,source:s?"exception":g?"general":"none",manual:Boolean(a?.manually_overridden),original_qty:initial,original_historical_reference_qty:historicalReference,original_assigned:assigned,original_notes:notes};}
  setProfileRows(next);setMatrixQuantities({});setMatrixOriginal({});setMatrixInstallationSearch("");setSiteTags([]);setAddMode(false);setRemoveMode(false);setProfileSearch("");setMaterialTags([]);
 }
 function hydrateMatrix(data:any,target:ProfileTarget){
  const materials=(data.materials||[]) as ProfileMaterial[];
  const quantities=(data.quantitiesByMaterial||{}) as Record<string,Record<string,string>>;
  setProfileTarget(target);setProfileMaterials(materials);setCatalogMaterials((data.catalogMaterials||[]) as ProfileMaterial[]);setProfileRows({});setHistory({});setMaximumAudit(null);setMatrixAdjustmentReason("");setCanEditHistory(false);setMatrixSiteId((data.installations||[])[0]?.id||"");setMatrixGeneral(data.generalMaterialIds||[]);setMatrixGeneralOriginal(data.generalMaterialIds||[]);setMatrixPage(0);setMatrixQuantities(quantities);setMatrixOriginal(quantities);setMatrixPeriods(data.periodsByMaterial||{});setMatrixPeriodsOriginal(data.periodsByMaterial||{});setPeriodsAvailable(Boolean(data.periodsAvailable));setMatrixInstallationSearch("");setSiteTags([]);setAddMode(false);setRemoveMode(false);setProfileSearch("");setMaterialTags([]);
 }
 function beginProfile(target:ProfileTarget){
  setShowProfileValidation(false);setOtherSitesMonthly(null);
  setMasterView("clients");setNewInstallation(null);setEditingContract(null);setEditingInstallation(null);setProfileTarget(target);setProfileMaterials([]);setCatalogMaterials([]);setProfileRows({});setHistory({});setMaximumAudit(null);setMatrixAdjustmentReason("");setMatrixQuantities({});setMatrixOriginal({});setMatrixInstallationSearch("");setSiteTags([]);setProfileSearch("");setMaterialTags([]);setAddMode(false);setRemoveMode(false);setProfileMessage("");setProfileLoading(true);setMatrixNeedsReload(false);setSitePicker(false);setMatrixGeneral([]);setMatrixGeneralOriginal([]);
 }
 async function openContractProfile(client:string,contract:Contract){
  const target:ProfileTarget={client,contract,installation:null,mode:"contract"};beginProfile(target);
  try{const data=await loadContractMaterialMatrix(contract.id);hydrateMatrix(data,{...target,contract:{...target.contract,installations:data.installations||[]}});}
  catch(e:any){setProfileMessage(e?.message||"No fue posible cargar la configuración");}finally{setProfileLoading(false)}
 }
 async function openProfile(client:string,contract:Contract,installation:Installation){const target:ProfileTarget={client,contract,installation,mode:"exception"};beginProfile(target);try{
  const [data,matrix]=await Promise.all([loadMaterialProfile(contract.id,installation.id),loadContractMaterialMatrix(contract.id).catch(()=>null)]);
  hydrateProfile(data,target);
  if(matrix)setOtherSitesMonthly(matrixMonthlyNet(matrix.materials,matrix.quantitiesByMaterial,matrix.periodsByMaterial,id=>id!==installation.id));
 }catch(e:any){setProfileMessage(e?.message||"No fue posible cargar la configuración");}finally{setProfileLoading(false)}}
 async function reloadProfile(){if(!profileTarget)return;if(profileTarget.installation)await openProfile(profileTarget.client,profileTarget.contract,profileTarget.installation);else await openContractProfile(profileTarget.client,profileTarget.contract)}
 async function saveEditedInstallation(formData:FormData){await saveInstallationDetails(formData);setEditingInstallation(null)}
 const patch=(id:string,values:Partial<ProfileRow>)=>setProfileRows(c=>({...c,[id]:{...c[id],...values}}));
 const setDirectMax=(id:string,value:string)=>setProfileRows(c=>({...c,[id]:{...c[id],authorized_input:value,authorized_qty:value===""?c[id].original_qty:Number(value),period_type:"Mensual",assigned:value!==""&&Number(value)>0?true:c[id].assigned}}));
 function addMaterial(m:ProfileMaterial){
  if(profileLoading||matrixSaving!==null||matrixNeedsReload||assignedMaterialIds.has(m.id))return;
  setProfileMaterials(c=>c.some(x=>x.id===m.id)?c:[...c,m]);
  if(profileTarget&&!profileTarget.installation){setMatrixGeneral(c=>c.includes(m.id)?c:[...c,m.id]);setMatrixQuantities(c=>c[m.id]?c:({...c,[m.id]:{}}));setMatrixOriginal(c=>c[m.id]?c:({...c,[m.id]:{}}));setProfileMessage(`${m.name} · material general sin máximo asignado.`);}
  else{setProfileRows(c=>({...c,[m.id]:{assigned:true,authorized_qty:0,historical_reference_qty:null,period_type:"Mensual",notes:"",source:profileTarget?.installation?"exception":"general",manual:true,original_qty:0,original_historical_reference_qty:null,original_assigned:false,original_notes:""}}));setProfileMessage(`${m.name} agregado. Define cantidad y guarda los cambios.`);}
  // Preserve the search and open catalog for consecutive selections.
 }
 const [matrixNeedsReload,setMatrixNeedsReload]=useState(false);
 const matrixChanges=(id:string)=>Object.entries(matrixQuantities[id]||{}).filter(([installation,value])=>value!==(matrixOriginal[id]?.[installation]??"")||(Number(value)>0&&(matrixPeriods[id]?.[installation]??"")!==(matrixPeriodsOriginal[id]?.[installation]??"")));
 function updateMatrixCell(materialId:string,installationId:string,value:string){setMatrixQuantities(current=>({...current,[materialId]:{...current[materialId],[installationId]:value}}));if(value!==""&&Number(value)>0)setMatrixPeriods(current=>({...current,[materialId]:{...current[materialId],[installationId]:"1"}}));}
 async function saveMatrixRows(materials:ProfileMaterial[]){
  if(!profileTarget||matrixSaving||matrixNeedsReload||saveLock.current)return false;
  const pending=materials.map(material=>({material,changes:matrixChanges(material.id),registerGeneral:matrixGeneral.includes(material.id)&&!matrixGeneralOriginal.includes(material.id)})).filter(row=>row.changes.length||row.registerGeneral);
  if(!pending.length)return true;
  if(pending.some(row=>row.changes.some(([,value])=>value!==""&&(!Number.isFinite(Number(value))||Number(value)<0)))){setProfileMessage("Corrige las cantidades inválidas antes de guardar.");return false;}
  if(pending.some(row=>row.changes.some(([id,value])=>Number(value)>0&&!Number(matrixPeriods[row.material.id]?.[id])))){setProfileMessage("Confirma el máximo mensual autorizado.");return false;}
  if(!periodsAvailable&&pending.some(row=>row.changes.some(([,value])=>Number(value)>0))){setProfileMessage("Puedes revisar la vigencia en este Preview. Guardarla requiere habilitarla en la base.");return false;}
  const adjustment=pending.some(row=>row.changes.some(([id])=>Number(matrixOriginal[row.material.id]?.[id]||0)>0));
  const reason=adjustment?matrixAdjustmentReason.trim():"Configuración inicial de máximos por instalación";
  if(!reason){setProfileMessage("Indica el motivo del ajuste antes de guardar.");window.requestAnimationFrame(()=>document.getElementById("matrix-adjust-reason")?.focus());return false;}
  saveLock.current=true;setMatrixSaving(pending.length===1?pending[0].material.id:"batch");setProfileMessage("Guardando cambios de matriz...");
  let completed=0;
  try{
   for(const {material,changes,registerGeneral} of pending){
    await saveContractMatrixQuantities({contract_id:profileTarget.contract.id,material_id:material.id,changes:changes.map(([installation_id,value])=>({installation_id,quantity:value===""?null:Number(value),periodMonths:Number(value)>0?Number(matrixPeriods[material.id]?.[installation_id]):null})),reason,registerGeneral});
    setMatrixOriginal(current=>({...current,[material.id]:{...matrixQuantities[material.id]}}));setMatrixPeriodsOriginal(current=>({...current,[material.id]:{...matrixPeriods[material.id]}}));if(registerGeneral)setMatrixGeneralOriginal(current=>current.includes(material.id)?current:[...current,material.id]);
    completed++;
   }
   const sync=await syncOpenCampaignMaterials({contractId:profileTarget.contract.id});
   setProfileMessage(completed+" materiales guardados correctamente. "+sync.message);return true;
  }catch(e:any){setMatrixNeedsReload(true);setProfileMessage(completed+" de "+pending.length+" materiales confirmados. El último guardado puede ser parcial. Recarga la matriz y verifica antes de repetir. "+(e?.message||"Error de guardado"));return false;}finally{saveLock.current=false;setMatrixSaving(null)}
 }
 async function saveMatrixRow(material:ProfileMaterial){await saveMatrixRows([material]);}
 async function saveAll(reload=true):Promise<boolean>{
  if(!profileTarget||saveLock.current)return false;
  const changed=profileMaterials.filter(m=>{const r=profileRows[m.id];return r&&(r.assigned!==r.original_assigned||r.authorized_qty!==r.original_qty||r.historical_reference_qty!==r.original_historical_reference_qty||r.notes!==r.original_notes||r.period_type!==(r.original_period_type||""));});
  const incompleteMax=profileMaterials.find(m=>missingMax(profileRows[m.id]));
  if(incompleteMax){revealProfileField(incompleteMax.id,"max",`${incompleteMax.name}: ingresa el máximo mensual autorizado.`);return false;}
  const incompletePeriod=changed.find(m=>missingPeriod(profileRows[m.id]));
  if(incompletePeriod){revealProfileField(incompletePeriod.id,"period",`${incompletePeriod.name}: indica el máximo mensual autorizado.`);return false;}
  if(!changed.length){setProfileMessage("Sin cambios pendientes: configuración conservada.");return true;}
  const missingReason=changed.find(m=>requiresMaximumReason(profileRows[m.id])&&!profileRows[m.id]?.adjustment_reason?.trim());
  if(missingReason){revealProfileField(missingReason.id,"reason",`${missingReason.name}: indica el motivo del cambio de máximo.`);return false;}
  saveLock.current=true;setMatrixSaving("profile");setProfileMessage(`Guardando ${changed.length} cambios...`);
  try{
   for(const m of changed){
    const r=profileRows[m.id],historicalChanged=r.historical_reference_qty!==r.original_historical_reference_qty;
    await saveMaterialProfileConfig({contract_id:profileTarget.contract.id,installation_id:profileTarget.installation?.id||null,material_id:m.id,assigned:r.assigned,authorized_qty:r.assigned?Number(r.authorized_qty||0):0,historical_reference_qty:historicalChanged?r.historical_reference_qty:undefined,period_type:(r.authorized_qty!==r.original_qty||r.period_type!==(r.original_period_type||""))?r.period_type||null:null,notes:r.notes||null,override_reason:requiresMaximumReason(r)?r.adjustment_reason?.trim():"Configuración inicial de máximos por instalación"});
   }
   const sync=await syncOpenCampaignMaterials({contractId:profileTarget.contract.id});
   if(reload)await reloadProfile();
   setProfileMessage("Cambios guardados y auditados. "+sync.message);
   return true;
  }catch(e:any){setProfileMessage(e?.message||"Error al guardar");return false;}finally{saveLock.current=false;setMatrixSaving(null)}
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
   const ok=await saveAll(false);
   if(ok){await openProfile(current.client,current.contract,next);focusFirst();}
  }finally{setInstallationNavigating(false);}
 }


 if(planningOnly&&!profileTarget){
  return <section className="panel clientCore"><div className="catalogIntro"><div><h2>Matriz de materiales</h2><p>Máximos por instalación.</p></div></div><div className="coreToolbar"><DispatchContextSearch records={clientRecords} tags={clientTags} query={search} onTags={setClientTags} onQuery={setSearch} placeholder="Cliente, contrato o instalación"/></div><div className="contractIndexList">{rows.flatMap(client=>client.contracts.map(contract=><div className="contractIndexRow" key={contract.id}><span><b>{client.legal_name}</b><small>{contract.name}</small></span><span>{configuredMonthlyBudget(contract)==null?"Sin presupuesto":money(configuredMonthlyBudget(contract))}</span><span>{contract.installations.length} instalaciones</span><button type="button" onClick={()=>{const original=clients.find(c=>c.id===client.id)?.contracts.find(c=>c.id===contract.id);if(original)void openContractProfile(client.legal_name,original)}}>Abrir matriz →</button></div>))}</div>{!rows.some(c=>c.contracts.length)&&<div className="empty"><b>Sin contratos disponibles</b></div>}</section>
 }
 if(editContext&&!profileTarget){
  return <section className="panel clientCore materialProfilePage"><div className="materialProfilePageHead"><div><p className="eyebrow">CLIENTES · INSTALACIONES</p><h2>Editar instalación</h2><p>{editContext.client.legal_name} · {editContext.contract.name}</p></div><OperationalBack depth={3}><button type="button" className="backButton" onClick={()=>setEditingInstallation(null)}>← Volver al contrato</button></OperationalBack></div><form action={saveEditedInstallation} className="adminForm installationForm"><input type="hidden" name="installation_id" value={editContext.installation.id}/><label>Nombre instalación<input name="name" required defaultValue={editContext.installation.name}/></label><LocationFields initialRegion={editContext.installation.region} initialCity={editContext.installation.city} initialCommune={editContext.installation.commune}/><label>Dirección<input name="address" defaultValue={editContext.installation.address||""}/></label><label>Superficie (m²)<input name="surface_m2" type="number" min="0" step="0.01" defaultValue={editContext.installation.surface_m2??""}/></label><label>N.º colaboradoras<input name="collaborator_count" type="number" min="0" step="1" defaultValue={editContext.installation.collaborator_count??""}/></label><div className="supplierSection"><span className="supplierSectionTitle">Responsable de instalación</span><div className="supplierGrid"><ContactFields prefix="responsible" contact={editContext.installation.base_data?.responsible_contact}/></div></div><div className="dedicatedActions"><button type="button" className="secondary" onClick={()=>setEditingInstallation(null)}>Cancelar</button><button type="submit">Guardar instalación</button></div></form></section>;
 }
 if(editingContract&&!profileTarget){
  const contract=clients.flatMap(client=>client.contracts||[]).find(item=>item.id===editingContract);
  if(contract)return <section className="panel clientCore materialProfilePage">
   <div className="materialProfilePageHead"><div><p className="eyebrow">CLIENTES · CONTRATOS</p><h2>Editar contrato</h2><p>{contract.name}</p></div><OperationalBack depth={3}><button type="button" className="backButton" onClick={()=>setEditingContract(null)}>← Volver al contrato</button></OperationalBack></div>
   <div className="contractEditActions">
    <ActionFeedbackForm action={updateContractDetails} variant="editor" submitLabel="Guardar contrato" successMessage="Datos del contrato guardados." errorMessage="No se pudo guardar el contrato. Revisa los datos." onCancel={()=>setEditingContract(null)}>
     <input type="hidden" name="contract_id" value={contract.id}/>
     <ContractDetailsFields contract={contract} includeCode/>
    </ActionFeedbackForm>
   </div>
  </section>;
 }
 if(newInstallation&&!profileTarget){
  const contract=clients.flatMap(client=>client.contracts||[]).find(item=>item.id===newInstallation);
  if(contract)return <section className="panel clientCore materialProfilePage">
   <div className="materialProfilePageHead"><div><p className="eyebrow">CLIENTES · INSTALACIONES</p><h2>Agregar instalación</h2><p>Contrato: <b>{contract.name}</b></p></div><OperationalBack depth={3}><button type="button" className="backButton" onClick={()=>setNewInstallation(null)}>← Volver al contrato</button></OperationalBack></div>
   <form action={createContractInstallation} className="adminForm installationForm"><input type="hidden" name="contract_id" value={contract.id}/><input name="name" required placeholder="Nombre instalación"/><LocationFields initialRegion={contract.rules?.region}/><input name="address" placeholder="Dirección"/><input name="collaborator_count" type="number" min="0" placeholder="N.º colaboradoras"/><div className="supplierSection"><span className="supplierSectionTitle">Responsable de instalación</span><div className="supplierGrid"><ContactFields prefix="responsible"/></div></div><button>Agregar</button></form>
  </section>;
 }

 if(selectedContractId&&!profileTarget&&!editingContract&&!newInstallation&&!editingInstallation){
  let owner:ClientInstallationGroup|null=null,contract:Contract|null=null;
  for(const c of clients){const found=(c.contracts||[]).find(k=>k.id===selectedContractId);if(found){owner=c;contract=found;break}}
  if(owner&&contract){
   const goContract=()=>{setOfficeTab(null);setDeliveryHistoryContractId(null);};
   const goClient=()=>{goContract();setSelectedContractId(null);};
   const contractPath=(task?:string)=><nav className="materialEditorBreadcrumb" aria-label="Ubicación actual"><span>Clientes</span><span aria-hidden="true">›</span><button type="button" onClick={goClient}>{owner!.legal_name}</button><span aria-hidden="true">›</span>{task?<><button type="button" onClick={goContract}>{contract!.name}</button><span aria-hidden="true">›</span><strong aria-current="page">{task}</strong></>:<strong aria-current="page">{contract!.name}</strong>}</nav>;
   if(deliveryHistoryContractId===contract.id)return <section className="panel clientCore contractTaskPage"><OperationalBack depth={3}><button type="button" className="backButton" onClick={goContract}>← Contrato</button></OperationalBack>{contractPath("Consultar entregas")}<h2>Consultar entregas</h2><section className="supplierSection" aria-label="Consultar entregas"><InstallationDeliveryReconciliation key={contract.id} contractId={contract.id} contractCode={contract.code} monthlyBudget={configuredMonthlyBudget(contract)} expanded/></section></section>;
   if(officeTab===contract.id)return <section className="panel clientCore contractTaskPage"><OperationalBack depth={3}><button type="button" className="backButton" onClick={goContract}>← Contrato</button></OperationalBack>{contractPath("Responsables y oficinas")}<h2>Responsables y oficinas</h2><section className="supplierSection"><span className="supplierSectionTitle">Responsables del contrato</span><div className="supplierGrid">{[0,1].map(index=>{const c=contract!.rules?.contract_contacts?.[index];return <div key={index} className="note" style={{display:"grid",gap:4}}><b>{index===0?"ITO titular":"Segundo ITO (opcional)"}</b><span>{c?.name||"Por completar"}</span><small>RUT: {c?.rut||"—"}</small><small>Teléfono: {c?.phone||"—"}</small><small>Correo: {c?.email||"—"}</small></div>})}</div><h3>Responsables por oficina</h3><div className="contractInstallationList">{contract.installations.filter(item=>item.active!==false).map(item=>{const c=item.base_data?.responsible_contact,missing=missingResponsibleFields(c);return <div key={item.id} className="contractInstallationRow contractContactRow"><span><b>{item.name}</b><small>{[item.region,item.city,item.commune,item.address].filter(Boolean).join(" · ")||"Ubicación pendiente"}</small></span><span><b>{c?.name||"Sin responsable"}</b><small>{[c?.phone,c?.email].filter(Boolean).join(" · ")||"Sin teléfono / correo"}</small>{missing.length>0&&<small>Falta: {missing.join(", ")}</small>}</span><a href={directoryHref(owner!.id,item.id)}>Abrir contacto →</a></div>})}</div><p className="note">Datos del directorio de instalaciones y del contrato, en la misma base.</p></section></section>;
   const configuredBudget=outerBudget?.contractId===contract.id?outerBudget:null;
   const monthlyCup=configuredMonthlyBudget(contract);
   const configuredNet=configuredBudget?.configured??null;
   const availableMonthly=monthlyCup===null||configuredNet===null?null:monthlyCup-configuredNet;
   return <section className="panel clientCore contractDedicatedPage"><div className="materialProfilePageHead"><div><OperationalBack depth={3}><button type="button" className="backButton" onClick={goClient}>← Cliente</button></OperationalBack>{contractPath()}<h2>{contract.name}</h2></div><span className="catalogCount">{contract.installations.length} instalaciones</span></div><section className="supplierSection" aria-label="Datos del contrato"><span className="supplierSectionTitle">Datos del contrato</span><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:"8px 14px"}}>{([["Código / número de licitación",contract.code],["Región del contrato",contract.rules?.region],["Inicio",contract.start_date],["Término",contract.end_date]] as const).map(([label,value])=><div key={label}><small style={{display:"block",color:"#506b7b",fontWeight:600}}>{label}</small><b>{value||"Por completar"}</b></div>)}</div></section><section className="supplierSection contractMonthlyOverview" aria-label="Valorización mensual configurada"><h3>Valorización mensual de materiales</h3><div className="matrixEconomics" role="status" aria-live="polite"><div data-budget-tone="authorized"><small>Cupo mensual del contrato</small><b>{monthlyCup===null?"Sin configurar":money(monthlyCup)}</b></div><div data-budget-tone="saved"><small>Acumulado mensual configurado</small><b>{!configuredBudget||configuredBudget.loading?"Consultando…":configuredNet===null?"Por calcular":money(configuredNet)}</b></div><div data-budget-tone={availableMonthly===null?"unknown":availableMonthly<0?"exceeded":"remaining"}><small>Saldo mensual disponible para configurar</small><b>{!configuredBudget||configuredBudget.loading?"Consultando…":availableMonthly===null?"Por calcular":money(availableMonthly)}</b></div></div>{configuredBudget?.error?<p role="status">{configuredBudget.error}</p>:configuredBudget&&!configuredBudget.loading&&configuredNet===null?<p className="note">Configuración incompleta: revisa cantidades, vigencias y precios.</p>:null}{availableMonthly!==null&&availableMonthly<0&&<p className="matrixVariance" role="alert" data-budget-tone="exceeded">Presupuesto excedido en {money(-availableMonthly)}</p>}</section><div className="contractDedicatedActions contractMainActions" aria-label="Acciones del contrato"><button type="button" onClick={()=>setOfficeTab(contract!.id)}>Responsables y oficinas</button><button type="button" onClick={()=>void openContractProfile(owner!.legal_name,contract!)}>Materiales del contrato</button>{["Admin Total","Gerencia","Admin"].includes(role)&&<button type="button" onClick={()=>setDeliveryHistoryContractId(contract!.id)}>Consultar entregas</button>}<button type="button" className="secondary" onClick={()=>setEditingContract(contract!.id)}>Editar contrato</button></div>{["Admin Total","Gerencia","Admin"].includes(role)&&<><AcContractConfig contractId={contract.id}/></>}<div className="contractInstallationsHead"><h3>Instalaciones</h3><button type="button" onClick={()=>setNewInstallation(contract!.id)}>+ Agregar instalación</button></div><div className="contractInstallationList">{contract.installations.map(item=><div key={item.id} className="contractInstallationRow"><span><b>{item.name}</b><small>{[item.address,item.commune,item.city,item.region].filter(Boolean).join(" · ")||"Ubicación pendiente"}</small>{item.active!==false&&<small><a href={directoryHref(owner!.id,item.id)}>{missingResponsibleFields(item.base_data?.responsible_contact).length?"Contacto por completar":"Ver contacto"}</a></small>}</span><span className="contractInstallationValuation"><small>{item.surface_m2!=null?number(item.surface_m2)+" m²":"Sin superficie"}</small><small>Costo mensual configurado</small><b>{item.active===false?"Inactiva":!configuredBudget||configuredBudget.loading?"Consultando…":configuredBudget.sites[item.id]==null?"Por calcular":money(configuredBudget.sites[item.id])}</b></span><div><button type="button" onClick={()=>setEditingInstallation(item.id)}>Editar →</button><button type="button" onClick={()=>void openProfile(owner!.legal_name,contract!,item)}>Materiales →</button></div></div>)}</div></section>;
  }
 }
 if(masterView==="suppliers")return <><div className="panel" style={{marginBottom:12}}><div className="consolidatedViewSwitch"><button type="button" onClick={()=>setMasterView("clients")}>Clientes e instalaciones</button><button type="button" className="active">Proveedores</button></div></div><SuppliersModule/></>;
 async function openMaximumChanges(material:ProfileMaterial,siteId?:string|null){if(!profileTarget)return;const target=profileTarget;setMaximumAudit({name:material.name,rows:[],loading:true,error:""});try{const rows=await loadMaterialMaximumChanges(target.contract.id,siteId??target.installation?.id??null,material.id);setMaximumAudit(current=>current?{...current,rows,loading:false,error:""}:null);}catch(e:any){setMaximumAudit(current=>current?{...current,loading:false,error:e?.message||"No se pudieron consultar los cambios."}:null);}}
 if(profileTarget&&maximumAudit)return <section className="panel clientCore materialProfilePage materialProfileEditor"><div className="materialProfilePageHead"><div><OperationalBack depth={3}><button type="button" className="backButton" onClick={()=>setMaximumAudit(null)}>← Volver a materiales</button></OperationalBack><p className="eyebrow">CAMBIOS DEL MÁXIMO AUTORIZADO</p><h2>{maximumAudit.name}</h2><p>{profileTarget.client} · {profileTarget.installation?.name||profileTarget.contract.name}</p></div></div><button type="button" className="secondary" onClick={()=>setMaximumAudit(null)}>← Volver a materiales</button>{maximumAudit.loading?<p role="status">Consultando cambios…</p>:maximumAudit.error?<p role="alert">{maximumAudit.error}</p>:!maximumAudit.rows.length?<p>No se encontraron cambios registrados para este material.</p>:<div className="materialHistoryList">{maximumAudit.rows.map(r=><article className="materialHistoryRow" key={r.id}><span><b>{r.at?new Date(r.at).toLocaleString("es-CL",{timeZone:"America/Santiago"}):"Fecha no registrada"} · {r.actor}</b><small>{r.scope} · Anterior: {r.oldQty??"Sin configurar"}{r.oldPeriod&&r.oldPeriod>1?` / ${r.oldPeriod} meses`:""} · Nuevo: {r.newQty??"Sin configurar"}{r.newPeriod&&r.newPeriod>1?` / ${r.newPeriod} meses`:""}</small><p>{r.reason||"Motivo no registrado"}</p></span></article>)}</div>}</section>;
 if(profileTarget&&historyMaterialId){
  const material=profileMaterials.find(m=>m.id===historyMaterialId);
  const h=history[historyMaterialId];
  return <section className="panel clientCore materialProfilePage"><div className="materialProfilePageHead"><div><OperationalBack depth={3}><button type="button" className="backButton" onClick={()=>setHistoryMaterialId(null)}>← Volver a materiales</button></OperationalBack><p className="eyebrow">HISTORIAL DE MATERIAL</p><h2>{material?.name||"Material"}</h2><p>{profileTarget.installation?.name||profileTarget.contract.name} · {profileTarget.client}</p></div><span className="catalogCount">{h?.count||0} períodos</span></div>{h?.periods?.length?<div className="materialHistoryList">{h.periods.map((p:any,i:number)=><div className="materialHistoryRow" key={i}><span><b>{p.period_label||p.delivered_at||"Período"}</b><small>{p.source_reference||"Histórico"}</small></span><strong>{p.quantity}</strong></div>)}</div>:<div className="empty"><b>Sin historial disponible</b></div>}</section>;
 }
 if(profileTarget){
  const isInstallation=Boolean(profileTarget.installation),isMatrix=!isInstallation;
  const assignedCount=isMatrix?profileMaterials.filter(m=>matrixMaterialVisible(m.id,matrixSiteId,matrixGeneral,matrixQuantities)).length:Object.values(profileRows).filter(r=>r.assigned).length;
  const visibleInstallations=(profileTarget.contract.installations||[]).filter(item=>matchesDispatchContext(installationSearchContext(item,profileTarget.contract,{legal_name:profileTarget.client}),siteTags,matrixInstallationSearch));
  const sites=profileTarget.contract.installations||[];
  const matrixSite=sites.find(i=>i.id===matrixSiteId);
  const siteMaterials=isMatrix?filteredMaterials.filter(m=>matrixMaterialVisible(m.id,matrixSiteId,matrixGeneral,matrixQuantities)):filteredMaterials;
  const pageCount=Math.max(1,Math.ceil(siteMaterials.length/12)),activePage=Math.min(matrixPage,pageCount-1);
  const matrixDirty=profileMaterials.some(m=>matrixChanges(m.id).length)||matrixGeneral.some(id=>!matrixGeneralOriginal.includes(id));
  const matrixNeedsReason=profileMaterials.some(m=>matrixChanges(m.id).some(([id])=>Number(matrixOriginal[m.id]?.[id]||0)>0));
  async function moveMatrixSite(nextId?:string){if(profileLoading||matrixSaving!==null||matrixNeedsReload||saveLock.current)return;const ok=await saveMatrixRows(profileMaterials);if(ok&&nextId){setMatrixSiteId(nextId);setMatrixPage(0);setSitePicker(false);setSiteTags([]);setMatrixInstallationSearch("");focusFirst();}}
  function handleQuantityEnter(e:KeyboardEvent<HTMLInputElement>,index:number,matrix:boolean){if(e.key!=="Enter"||e.nativeEvent.isComposing)return;e.preventDefault();if(e.repeat||saveLock.current||profileLoading||matrixSaving!==null)return;if(!e.currentTarget.validity.valid){e.currentTarget.reportValidity();return;}const nodes=Array.from(quantityScope.current?.querySelectorAll<HTMLInputElement>("input[data-max-cell]:not(:disabled)")||[]),i=nodes.indexOf(e.currentTarget);if(i>=0&&i+1<nodes.length){nodes[i+1].focus();nodes[i+1].select();return;}if(matrix){if(nextMatrixPosition(index,siteMaterials.length,activePage,12)==="page"){setMatrixPage(activePage+1);focusFirst();return;}const next=matrixSite&&sites[sites.indexOf(matrixSite)+1];void moveMatrixSite(next?.id);}else{const sites=profileTarget?.contract.installations||[],next=profileTarget?.installation&&sites[sites.findIndex(x=>x.id===profileTarget.installation?.id)+1];if(next)void navigateInstallation(1);else void saveAll();}}
  const valueFor=(installationId?:string)=>matrixMonthlyNet(profileMaterials,matrixQuantities,matrixPeriods,id=>!installationId||id===installationId);
  const editorSiteNet=(!isInstallation||profileLoading)?null:profileMaterials.reduce<number|null>((sum,m)=>{
   const row=profileRows[m.id];
   if(sum===null||!row?.assigned)return sum;
   if(missingMax(row))return null;
   const span=Number(Object.keys(periodLabels).find(key=>periodLabels[Number(key)]===row.period_type));
   const line=monthlyMaterialNet(row.authorized_qty,span,m.current_net_price);
   return line===null?null:sum+line;
  },0);
  const savedSiteNet=(!isInstallation||profileLoading)?null:profileMaterials.reduce<number|null>((sum,m)=>{const row=profileRows[m.id];if(sum===null||!row?.original_assigned)return sum;const span=Number(Object.keys(periodLabels).find(key=>periodLabels[Number(key)]===row.original_period_type));const line=monthlyMaterialNet(row.original_qty,span,m.current_net_price);return line===null?null:sum+line;},0);
  const savedContractNet=isInstallation?(savedSiteNet===null||otherSitesMonthly===null?null:savedSiteNet+otherSitesMonthly):matrixMonthlyNet(profileMaterials,matrixOriginal,matrixPeriodsOriginal,()=>true);
  const editorBudget=configuredMonthlyBudget(profileTarget.contract);
  const editorProjection=projectedMonthlyBudget(editorSiteNet,otherSitesMonthly,editorBudget);
  const projectedBalance=editorProjection.remaining;
  const overBudget=projectedBalance!==null&&projectedBalance<0;
  const siteNet=matrixSite?valueFor(matrixSite.id):null,contractNet=valueFor();
  const editorContractChanged=savedContractNet!==null&&editorProjection.total!==null&&Math.round(savedContractNet)!==Math.round(editorProjection.total);
  const matrixContractChanged=savedContractNet!==null&&contractNet!==null&&Math.round(savedContractNet)!==Math.round(contractNet);
  const sitePeriod=(id:string)=>{const keys=profileMaterials.map(m=>m.id).filter(k=>Number(matrixQuantities[k]?.[id])>0);const spans=keys.map(k=>matrixPeriods[k]?.[id]||"");return !keys.length?"Sin máximos":spans.some(v=>!v)?"Vigencia pendiente":new Set(spans).size>1?"Mixta":periodLabels[Number(spans[0])]||spans[0]+" meses";};


  const currentContractId=profileTarget.contract.id;
  async function leaveMaterialEditor(toClient:boolean){if(profileLoading||installationNavigating||matrixSaving!==null||saveLock.current)return;const changed=isMatrix?matrixDirty:dirtyCount>0;if(changed){const ok=isMatrix?await saveMatrixRows(profileMaterials):await saveAll(false);if(!ok)return;}setProfileTarget(null);if(!planningOnly)setSelectedContractId(toClient?null:currentContractId);}
  return <section ref={quantityScope} className="panel clientCore materialProfilePage materialProfileEditor">
   <div className="materialProfilePageHead"><div><OperationalBack depth={3}><button type="button" className="backButton" onClick={()=>void leaveMaterialEditor(false)}>← Volver</button></OperationalBack><nav className="materialEditorBreadcrumb" aria-label="Ubicación actual"><span>Clientes</span><span aria-hidden="true">›</span><button type="button" onClick={()=>void leaveMaterialEditor(true)}>{profileTarget.client}</button><span aria-hidden="true">›</span><button type="button" onClick={()=>void leaveMaterialEditor(false)}>{profileTarget.contract.name}</button>{isInstallation&&<><span aria-hidden="true">›</span><span>{profileTarget.installation?.name}</span></>}<span aria-hidden="true">›</span><strong aria-current="page">Materiales</strong></nav><h2>{isInstallation?profileTarget.installation?.name:"Matriz de materiales"}</h2></div><span className="catalogCount">{assignedCount} materiales de la instalación</span></div>
   {isInstallation&&<div className="materialProfileToolbar" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
    <button type="button" disabled={installationNavigating||profileLoading||(profileTarget.contract.installations||[]).findIndex(item=>item.id===profileTarget.installation?.id)===0} onClick={()=>void navigateInstallation(-1)}>← Guardar y anterior</button>
    <strong>Instalación {(profileTarget.contract.installations||[]).findIndex(item=>item.id===profileTarget.installation?.id)+1} de {(profileTarget.contract.installations||[]).length}</strong>
    <button type="button" disabled={installationNavigating||profileLoading||(profileTarget.contract.installations||[]).findIndex(item=>item.id===profileTarget.installation?.id)>=(profileTarget.contract.installations||[]).length-1} onClick={()=>void navigateInstallation(1)}>{installationNavigating?"Guardando…":"Guardar y siguiente →"}</button>
   </div>}
   {isInstallation&&<div className="installationBudgetLive">
    <div className="matrixEconomics" role="status" aria-live="polite">
     <div data-budget-tone="authorized"><small>Cupo mensual del contrato</small><b>{editorBudget===null?"Sin configurar":money(editorBudget)}</b></div>
     <div data-budget-tone={editorContractChanged?"projected":"saved"}><small>{editorContractChanged?"Acumulado mensual al guardar":"Acumulado mensual configurado"}</small><b>{editorProjection.total===null?"Por calcular":money(editorProjection.total)}</b>{(editorContractChanged||editorProjection.total===null)&&savedContractNet!==null&&<small>Actualmente configurado: {money(savedContractNet)}</small>}</div>
     <div data-budget-tone="site"><small>Costo mensual de esta instalación</small><b>{editorSiteNet===null?"Por calcular":money(editorSiteNet)}</b>{editorSiteNet!==null&&editorProjection.total!==null&&<small>Incluido en el acumulado del contrato</small>}</div>
     <div data-budget-tone={overBudget?"exceeded":projectedBalance===null?"unknown":"remaining"}><small>{editorContractChanged?"Saldo disponible al guardar":"Saldo mensual disponible"}</small><b style={overBudget?{color:"#9d2016"}:undefined}>{editorBudget==null?"Sin presupuesto":projectedBalance===null?"Por calcular":money(projectedBalance)}</b></div>
    </div>
    {projectedBalance!==null&&overBudget?<p className="matrixVariance" role="alert" data-budget-tone="exceeded" style={{color:"#9d2016",background:"#fff4f2",border:"1px solid #b42318",borderRadius:8,padding:"8px 12px"}}><strong>Presupuesto excedido en {money(-projectedBalance)}</strong></p>:null}
    {!profileLoading&&editorProjection.total===null&&<p className="note">Proyección incompleta. Revisa cantidades, vigencias y precios del Maestro.</p>}
   </div>}
   {isMatrix?<>
    <div className="materialProfileToolbar profileToolbarStandard"><DispatchContextSearch records={(addMode?catalogMaterials:profileMaterials.filter(m=>matrixMaterialVisible(m.id,matrixSiteId,matrixGeneral,matrixQuantities))).map(materialSearchContext)} tags={materialTags} query={profileSearch} onTags={v=>{setMaterialTags(v);setMatrixPage(0);setCatalogPage(0)}} onQuery={v=>{setProfileSearch(v);setMatrixPage(0);setCatalogPage(0)}} placeholder="Código, producto o familia"/><div className="profileToolbarActions"><button type="button" className={addMode?"active":""} onClick={()=>{if(addMode){setProfileSearch("");setMaterialTags([]);setMatrixPage(0);focusFirst()}setAddMode(v=>!v);setCatalogPage(0)}} aria-pressed={addMode}>{addMode?"Terminar selección":"+ Material general"}</button></div></div>
    {addMode&&<div className="profileAddResults multiMaterialResults">{candidateMaterials.length?<><p className="materialSelectionSummary" role="status">{candidateMaterials.filter(m=>assignedMaterialIds.has(m.id)).length} de {candidateMaterials.length} agregados a la configuración</p>{candidateMaterials.slice(activeCatalogPage*8,(activeCatalogPage+1)*8).map(m=>{const added=assignedMaterialIds.has(m.id);return <button type="button" key={m.id} className={added?"materialAlreadyAdded":""} disabled={added||profileLoading||matrixSaving!==null||matrixNeedsReload} onClick={()=>addMaterial(m)} aria-label={(added?"Agregado: ":"Agregar: ")+m.name}><span><b>{m.name}</b><small>{[m.family,m.supplier_code,m.presentation,m.unit].filter(Boolean).join(" · ")}</small></span><strong>{added?"✓ Agregado":"Agregar"}</strong></button>})}{catalogPages>1&&<div className="campaignPagination"><span>{activeCatalogPage+1}/{catalogPages}</span><button type="button" disabled={activeCatalogPage===0} onClick={()=>setCatalogPage(activeCatalogPage-1)}>Anterior</button><button type="button" disabled={activeCatalogPage+1>=catalogPages} onClick={()=>setCatalogPage(activeCatalogPage+1)}>Siguiente</button></div>}</>:<p className="muted">Sin coincidencias.</p>}</div>}
    <div className="matrixEconomics" role="status" aria-live="polite"><div data-budget-tone="authorized"><small>Cupo mensual del contrato</small><b>{editorBudget==null?"No configurado":money(editorBudget)}</b></div><div data-budget-tone={matrixContractChanged?"projected":"saved"}><small>{matrixContractChanged?"Acumulado mensual al guardar":"Acumulado mensual configurado"}</small><b>{contractNet===null?"Por calcular":money(contractNet)}</b>{(matrixContractChanged||contractNet===null)&&savedContractNet!==null&&<small>Actualmente configurado: {money(savedContractNet)}</small>}</div><div data-budget-tone="site"><small>Costo mensual de esta instalación</small><b>{siteNet===null?"Por calcular":money(siteNet)}</b>{siteNet!==null&&contractNet!==null&&<small>Incluido en el acumulado del contrato</small>}</div><div data-budget-tone={editorBudget===null||contractNet===null?"unknown":contractNet>editorBudget?"exceeded":"remaining"}><small>{matrixContractChanged?"Saldo disponible al guardar":"Saldo mensual disponible"}</small><b>{editorBudget===null||contractNet===null?"Por calcular":money(editorBudget-contractNet)}</b></div></div>
    {editorBudget!==null&&contractNet!==null&&contractNet>editorBudget&&<p className="matrixVariance" role="alert" data-budget-tone="exceeded">Presupuesto excedido en <b>{money(contractNet-editorBudget)}</b></p>}
    {matrixNeedsReason&&<label className="maximumChangeReason">Motivo del cambio de máximo autorizado<input id="matrix-adjust-reason" value={matrixAdjustmentReason} required onChange={e=>setMatrixAdjustmentReason(e.target.value)} placeholder="Indica por qué se modifica el máximo"/></label>}
    <div className="matrixSiteNav"><div className="matrixCurrentSite"><span><small>Instalación {matrixSite?sites.indexOf(matrixSite)+1:0}/{sites.length}</small><b>{matrixSite?.name||"Sin instalaciones"}</b>{matrixSite&&<small>{sitePeriod(matrixSite.id)}</small>}</span><button type="button" className="secondary" onClick={()=>setSitePicker(v=>!v)}>{sitePicker?"Cerrar":"Buscar instalación"}</button></div>{sitePicker&&<div className="matrixSitePicker"><DispatchContextSearch records={sites.map(i=>installationSearchContext(i,profileTarget.contract,{legal_name:profileTarget.client}))} tags={siteTags} query={matrixInstallationSearch} onTags={setSiteTags} onQuery={setMatrixInstallationSearch} placeholder="Instalación, comuna o ciudad"/>{visibleInstallations.map(i=><button type="button" className={i.id===matrixSiteId?"active":""} key={i.id} disabled={matrixSaving!==null||matrixNeedsReload} onClick={()=>void moveMatrixSite(i.id)}>{i.name} · {sitePeriod(i.id)}</button>)}{!visibleInstallations.length&&<small>Sin coincidencias.</small>}</div>}<button type="button" disabled={matrixSaving!==null||matrixNeedsReload||!matrixSite||sites.indexOf(matrixSite)<=0} onClick={()=>{if(matrixSite)void moveMatrixSite(sites[sites.indexOf(matrixSite)-1]?.id)}}>Guardar y anterior</button><button type="button" disabled={matrixSaving!==null||matrixNeedsReload||!matrixSite||sites.indexOf(matrixSite)>=sites.length-1} onClick={()=>{if(matrixSite)void moveMatrixSite(sites[sites.indexOf(matrixSite)+1]?.id)}}>Guardar y siguiente</button></div>
    {!profileLoading&&matrixSite&&<p className="note">Base mensual autorizada. La cantidad de meses se elige al crear la campaña; no al configurar cada material.</p>}
    {!profileLoading&&!periodsAvailable&&<p className="note" role="status">Para guardar la base mensual se necesita habilitar la configuración de períodos en la base.</p>}
    {profileMessage&&<p className="note" role="status">{profileMessage}</p>}
    {matrixNeedsReload?<button type="button" disabled={matrixSaving!==null} onClick={()=>void reloadProfile()}>Recargar y verificar matriz</button>:<button type="button" disabled={profileLoading||matrixSaving!==null||!matrixDirty} onClick={()=>void saveMatrixRows(profileMaterials)}>{matrixSaving?"Guardando…":"Guardar cambios de matriz"}</button>}
    {profileLoading?<div className="empty"><b>Cargando matriz...</b></div>:!matrixSite?<div className="empty"><b>No hay instalaciones coincidentes</b></div>:profileMaterials.length?<div className="matrixCompactList" role="region" aria-label="Máximos mensuales autorizados de la instalación"><div className="matrixCompactHeader"><span>Material · valor unitario</span><span>Máximo mensual autorizado</span><span>Neto mensual</span></div>{siteMaterials.slice(activePage*12,(activePage+1)*12).map((m,idx)=>{const value=matrixQuantities[m.id]?.[matrixSite.id]??"",period=matrixPeriods[m.id]?.[matrixSite.id]??"",dirty=matrixChanges(m.id).some(([id])=>id===matrixSite.id),legacy=Number(period)>1,line=monthlyMaterialNet(Number(value||0),Number(period||"1"),m.current_net_price);return <article className="matrixCompactRow" key={m.id}><span><b>{m.name}</b><small>{matrixGeneral.includes(m.id)?"General":"Por instalación"} · {[m.presentation,m.unit,m.current_net_price==null?"Sin precio":money(m.current_net_price)].filter(Boolean).join(" · ")}</small>{dirty&&<small>Cambio pendiente</small>}<button type="button" className="historyOpenButton" onClick={()=>void openMaximumChanges(m,matrixSite.id)}>Consultar cambios</button></span><span style={{minWidth:0,display:"grid",gap:4}}><input data-max-cell inputMode="decimal" enterKeyHint="next" onKeyDown={e=>handleQuantityEnter(e,activePage*12+idx,true)} type="number" min="0" step="any" placeholder="—" aria-label={(legacy?"Máximo vigente de ":"Máximo mensual autorizado de ")+m.name+" en "+matrixSite.name} value={value} disabled={matrixSaving!==null||matrixNeedsReload||legacy} onChange={e=>updateMatrixCell(m.id,matrixSite.id,e.target.value)}/>{legacy?<><small>Máximo vigente por {period} meses · equivalente mensual {number(Number(value||0)/Number(period))}</small><button type="button" className="secondary" disabled={matrixSaving!==null||matrixNeedsReload} onClick={()=>updateMatrixCell(m.id,matrixSite.id,String(Number(value||0)/Number(period)))}>Definir base mensual</button></>:Number(value)>0&&!period?<small>Verifica el máximo mensual antes de guardar.</small>:null}</span><strong>{line===null?"Sin precio":money(line)}</strong></article>})}{!siteMaterials.length&&<p>Sin materiales configurados en esta instalación.</p>}<div className="campaignPagination"><span>{siteMaterials.length} materiales · {activePage+1}/{pageCount}</span><button type="button" disabled={activePage===0} onClick={()=>setMatrixPage(activePage-1)}>Anterior</button><button type="button" disabled={activePage+1>=pageCount} onClick={()=>setMatrixPage(activePage+1)}>Siguiente</button></div></div>:<div className="empty"><b>Sin materiales configurados</b></div>}
    
   </>:<>
    <div className="materialProfileToolbar profileToolbarStandard"><DispatchContextSearch records={(addMode?catalogMaterials:profileMaterials).map(materialSearchContext)} tags={materialTags} query={profileSearch} onTags={v=>{setMaterialTags(v);setMatrixPage(0);setCatalogPage(0)}} onQuery={v=>{setProfileSearch(v);setMatrixPage(0);setCatalogPage(0)}} placeholder="Código, producto o familia"/><div className="profileToolbarActions"><button type="button" className={addMode?"active":""} onClick={()=>{if(addMode){setProfileSearch("");setMaterialTags([]);focusFirst()}setAddMode(v=>!v);setRemoveMode(false);setCatalogPage(0)}} aria-pressed={addMode}>{addMode?"Terminar selección":"+ Agregar material"}</button><button type="button" className={removeMode?"active dangerAction":""} onClick={()=>{setRemoveMode(v=>!v);setAddMode(false);setProfileSearch("")}}>Quitar material</button></div></div>
    {addMode&&<div className="profileAddResults multiMaterialResults">{candidateMaterials.length?<><p className="materialSelectionSummary" role="status">{candidateMaterials.filter(m=>assignedMaterialIds.has(m.id)).length} de {candidateMaterials.length} agregados a la configuración</p>{candidateMaterials.slice(activeCatalogPage*8,(activeCatalogPage+1)*8).map(m=>{const added=assignedMaterialIds.has(m.id);return <button type="button" key={m.id} className={added?"materialAlreadyAdded":""} disabled={added||profileLoading||matrixSaving!==null||matrixNeedsReload} onClick={()=>addMaterial(m)} aria-label={(added?"Agregado: ":"Agregar: ")+m.name}><span><b>{m.name}</b><small>{[m.family,m.supplier_code,m.presentation,m.unit].filter(Boolean).join(" · ")}</small></span><strong>{added?"✓ Agregado":"Agregar"}</strong></button>})}{catalogPages>1&&<div className="campaignPagination"><span>{activeCatalogPage+1}/{catalogPages}</span><button type="button" disabled={activeCatalogPage===0} onClick={()=>setCatalogPage(activeCatalogPage-1)}>Anterior</button><button type="button" disabled={activeCatalogPage+1>=catalogPages} onClick={()=>setCatalogPage(activeCatalogPage+1)}>Siguiente</button></div>}</>:<p className="muted">Sin coincidencias.</p>}</div>}
    {profileMessage&&<p className="note">{profileMessage}</p>}
    {addMode?null:profileLoading?<div className="empty"><b>Cargando...</b></div>:profileMaterials.length?<div className="materialProfileList materialProfileDedicated">{filteredMaterials.map(m=>{const r=profileRows[m.id],maxError=showProfileValidation&&missingMax(r);return <article key={m.id} className={`${r?.assigned?"assigned":""} ${!r?.assigned?"pendingRemoval":""}`}><div className="materialProfileIdentity"><div className="materialProfileToggle">{removeMode&&<input aria-label={`Quitar ${m.name}`} type="checkbox" checked={!Boolean(r?.assigned)} onChange={e=>patch(m.id,{assigned:!e.target.checked})}/>}<span><b>{m.name}</b><small>{[...new Set([m.family,m.supplier_code,m.presentation===m.name?null:m.presentation,m.unit].filter(Boolean))].join(" · ")}</small>{r?.source==="exception"&&isInstallation?<small className="linkedState">Excepción local</small>:null}</span></div></div><label className="profileField">{r?.period_type&&r.period_type!=="Mensual"?"Máximo vigente · "+r.period_type:"Máximo mensual autorizado"}<input id={`profile-max-${m.id}`} aria-invalid={maxError||undefined} aria-describedby={maxError?`profile-max-error-${m.id}`:undefined} style={maxError?{border:"2px solid #b42318",background:"#fff4f2"}:undefined} data-max-cell inputMode="decimal" enterKeyHint="next" onKeyDown={e=>handleQuantityEnter(e,0,false)} type="number" min="0" step="any" disabled={!r?.assigned||matrixSaving!==null||installationNavigating||Boolean(r?.period_type&&r.period_type!=="Mensual")} value={r?.authorized_input??(r?.authorized_qty||"")} onChange={e=>setDirectMax(m.id,e.target.value)}/>{maxError&&<small id={`profile-max-error-${m.id}`} style={{color:"#9d2016",fontWeight:700}}>Ingresa el máximo mensual autorizado.</small>}{r?.period_type&&r.period_type!=="Mensual"&&<small><button type="button" className="secondary" disabled={matrixSaving!==null||installationNavigating} onClick={()=>{const span=Number(Object.keys(periodLabels).find(key=>periodLabels[Number(key)]===r.period_type));if(span>1)setDirectMax(m.id,String(r.authorized_qty/span))}}>Definir base mensual</button></small>}</label><div className="profileAdvanced maximumChangeActions"><button type="button" className="historyOpenButton" onClick={()=>void openMaximumChanges(m)}>Consultar cambios</button>{requiresMaximumReason(r)&&<label className="maximumChangeReason">Motivo del cambio<input id={`profile-reason-${m.id}`} value={r.adjustment_reason||""} required placeholder="Ej.: ajuste por cambio de dotación" onChange={e=>patch(m.id,{adjustment_reason:e.target.value})}/></label>}</div></article>})}</div>:<div className="empty"><b>Sin materiales configurados</b></div>}
    {dirtyCount>0&&<div className="profileSaveBar"><span><b>{dirtyCount}</b> cambio{dirtyCount===1?"":"s"} pendiente{dirtyCount===1?"":"s"}</span><button type="button" onClick={reloadProfile}>Descartar</button><button type="button" disabled={matrixSaving!==null||installationNavigating} onClick={()=>void saveAll()}>Guardar cambios</button></div>}
   </>}
  </section>
 }
 return <section className="panel clientCore"><div className="catalogIntro"><div><h2>Clientes y contratos</h2></div><span className="catalogCount">{clients.length} clientes · {total} instalaciones</span></div><div className="consolidatedViewSwitch" style={{marginBottom:12}}><button type="button" className="active">Clientes e instalaciones</button><button type="button" onClick={()=>setMasterView("suppliers")}>Proveedores</button></div><div className="coreToolbar"><DispatchContextSearch records={clientRecords} tags={clientTags} query={search} onTags={setClientTags} onQuery={setSearch} placeholder="Cliente, contrato o instalación"/>{["Admin Total","Gerencia"].includes(role)&&<button type="button" onClick={()=>window.location.assign("/?vista=clientes&accion=nuevo")}>+ Nuevo cliente</button>}</div><div className="contractIndexList"><div className="contractIndexRow head"><span>Cliente / contrato</span><span>Presupuesto</span><span>Instalaciones</span><span></span></div>{rows.flatMap(client=>client.contracts.map(contract=><div className="contractIndexRow" key={contract.id}><span><b>{client.legal_name}</b><small>{contract.name}{contract.code?" · "+contract.code:""}</small></span><span>{configuredMonthlyBudget(contract)==null?"Sin presupuesto":money(configuredMonthlyBudget(contract))}</span><span>{contract.installations.length}</span><button type="button" onClick={()=>setSelectedContractId(contract.id)}>Abrir →</button></div>))}</div>{!rows.some(c=>c.contracts.length)&&<div className="empty"><b>Sin contratos</b></div>}</section>
}
