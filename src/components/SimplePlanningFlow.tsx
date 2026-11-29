"use client";
import Link from "next/link";
import {useEffect,useMemo,useState} from "react";
import {prepareSimplePlanningGuide} from "@/app/simple/actions";
import {useRouter} from "next/navigation";
import {compileCampaignNeeds} from "@/lib/simple-campaign-needs";
import SearchTags from "@/components/SearchTags";

type SimpleCampaign={id:string;label:string;status:string;installationIds:string[]};
type Survey={id:string;campaign_id:string;installation_id:string;confirmed_at:string;survey_lines:{material_id:string;shortage_qty:number|string|null;authorized_qty:number|string|null;physical_remainder:number|string|null}[]};
type Mat={id:string;name:string;current_net_price:number|null};
type Site={id:string;name:string};
const money=(n:number|null)=>n===null?"—":new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(n);
const campaignName=(s:string)=>{try{const j=JSON.parse(s);return String(j.name||j.deliveryPeriod||s)}catch{return s}};
export default function SimplePlanningFlow({active,writable,role,period,materials,installations,quantities,planningCampaigns,confirmedSurveys,months,contractId,budget}:{active:boolean;writable:boolean;role:string;period:string;materials:Mat[];installations:Site[];quantities:Record<string,Record<string,string>>;planningCampaigns:SimpleCampaign[];confirmedSurveys:Survey[];months:number;contractId:string;budget:number|null}){
 const router=useRouter();
 const [useCampaign,setUseCampaign]=useState(false);
 const [withSurvey,setWithSurvey]=useState(false);
 const [selectedCampaign,setSelectedCampaign]=useState("");
 const [selectedMaterialIds,setSelectedMaterialIds]=useState<string[]>([]);
 const [guideInstallation,setGuideInstallation]=useState("");
 const [guideBusy,setGuideBusy]=useState(false);
 const [guideMessage,setGuideMessage]=useState("");
 const [inventory,setInventory]=useState<Record<string,{stock:number;reserved:number}>|null>(null);
 const [warehouseState,setWarehouseState]=useState<"loading"|"ready"|"error">("loading");
 useEffect(()=>{
  if(!active)return;
  let live=true;
  setWarehouseState("loading");
  fetch("/api/inventory/context",{credentials:"same-origin",cache:"no-store"}).then(async r=>{if(!r.ok)throw new Error("Inventario no disponible");return r.json()}).then(data=>{
   if(!live)return;
   const next:Record<string,{stock:number;reserved:number}>={};
   for(const row of data.materials||[])next[String(row.id)]={stock:Number(row.stock||0),reserved:Number(data.reserved?.[row.id]||0)};
   setInventory(next);setWarehouseState("ready");
  }).catch(()=>{if(live){setInventory(null);setWarehouseState("error")}});
  return()=>{live=false};
 },[contractId,active]);
 const selected=planningCampaigns.find(c=>c.id===selectedCampaign);
 const materialSubset=selectedMaterialIds.length?materials.filter(m=>selectedMaterialIds.includes(m.id)):materials;
 const selectedSites=useMemo(()=>useCampaign?(selected?installations.filter(i=>selected.installationIds.includes(i.id)):[]):installations,[useCampaign,selected,installations]);
 useEffect(()=>{if(!selectedSites.some(s=>s.id===guideInstallation))setGuideInstallation(selectedSites[0]?.id||"")},[selectedSites,guideInstallation]);
 const need=useMemo(()=>compileCampaignNeeds({mode:withSurvey?"levantamiento":"configurada",installations:selectedSites,materials:materialSubset.map(m=>({id:m.id,name:m.name,price:m.current_net_price})),quantities,surveys:confirmedSurveys,campaignId:useCampaign?selectedCampaign:null,warehouse:inventory}),[withSurvey,selectedSites,materialSubset,quantities,confirmedSurveys,useCampaign,selectedCampaign,inventory]);
 const missingPrice=need.details.some(d=>d.cost===null);
 const missingStock=need.details.some(d=>d.purchase===null);
 const guideCoverage=useMemo(()=>{const result=new Map<string,number>();for(const survey of confirmedSurveys){if(survey.campaign_id===selectedCampaign)result.set(survey.installation_id,(result.get(survey.installation_id)||0)+1)}return result},[confirmedSurveys,selectedCampaign]);
 const canConsolidate=selectedSites.length>0&&need.complete&&!missingPrice&&!missingStock;
 const requisition=need.details.reduce((sum,line)=>sum+line.required,0);
 const purchase=canConsolidate?need.details.reduce((sum,line)=>sum+(line.purchase||0),0):null;
 const canIssue=writable&&["Admin Total","Admin","Bodega"].includes(role)&&canConsolidate&&(!useCampaign||!!selected)&&guideInstallation!==""&&!(budget!==null&&need.total!==null&&need.total>budget);
 async function issueGuide(){
  if(!canIssue)return;setGuideBusy(true);setGuideMessage("");
  try{const result=await prepareSimplePlanningGuide({contractId,installationId:guideInstallation,period,campaignId:useCampaign?selectedCampaign:null,withSurvey:useCampaign&&withSurvey});setGuideMessage("Guía borrador registrada: "+result.id+(result.partial?" (entrega parcial)":""));router.refresh()}
  catch(e){setGuideMessage(e instanceof Error?e.message:"No fue posible generar la guía")}
  finally{setGuideBusy(false)}
 }
 return <section className="simplePlanning" aria-labelledby="simplePlanningHeading">
  <header className="simplePlanHead"><div><h2 id="simplePlanningHeading">Planificar entrega</h2><p>Elige el proceso. Ambos terminan en un mismo consolidado contra bodega.</p></div><span className="simplePlanMeta">{months} {months===1?"mes":"meses"} de proyección</span></header>
  <div className="simplePlanChoice" role="group" aria-label="¿Asociar a campaña?">
   <span>¿Trabajar por campaña?</span>
   <div><button type="button" className={!useCampaign?"chosen":""} aria-pressed={!useCampaign} onClick={()=>{setUseCampaign(false);setWithSurvey(false);setSelectedCampaign("")}}>No · entrega directa</button><button type="button" className={useCampaign?"chosen":""} aria-pressed={useCampaign} onClick={()=>setUseCampaign(true)}>Sí · campaña</button></div>
  </div>
  {useCampaign&&<div className="simplePlanCampaign"><SearchTags label="Campaña existente" multiple={false} value={selectedCampaign?[selectedCampaign]:[]} onChange={ids=>setSelectedCampaign(ids[0]||"")} options={planningCampaigns.map(c=>({id:c.id,label:campaignName(c.label),details:c.status+" · "+c.installationIds.length+" instalaciones"}))} placeholder="Buscar campaña por nombre o período…"/></div>}
  {useCampaign&&<div className="simplePlanChoice" role="group" aria-label="¿Realizar levantamiento?">
   <span>¿Con levantamiento físico?</span>
   <div><button type="button" aria-pressed={!withSurvey} className={!withSurvey?"chosen":""} onClick={()=>setWithSurvey(false)}>No · usar matriz</button><button type="button" aria-pressed={withSurvey} className={withSurvey?"chosen":""} onClick={()=>setWithSurvey(true)}>Sí · comparar levantamiento</button></div>
  </div>}
  <div className="simplePlanningMaterialFilter"><SearchTags label="Materiales del consolidado" options={materials.map(m=>({id:m.id,label:m.name}))} value={selectedMaterialIds} onChange={setSelectedMaterialIds} placeholder="Filtrar por material (vacío = todos)…"/><p>Selecciona materiales para enfocarte; sin etiquetas se consideran todos los materiales configurados.</p></div><div className="simplePlanRoute" role="status">
   {withSurvey?<><b>Con levantamiento</b><span>Campaña → registro físico → carencia confirmada → consolidado → bodega → guías</span></>:<><b>Sin levantamiento</b><span>{useCampaign?"Campaña →":"Entrega directa →"} cantidades configuradas → consolidado → bodega → guías</span></>}
  </div>
  {useCampaign&&!selected&&<p className="simpleNotice">Selecciona una campaña para calcular únicamente sus instalaciones. <Link href="/?vista=campañas">Crear o gestionar campañas →</Link></p>}
  {useCampaign&&selected&&<div className="simplePlanCoverage"><p className="simplePlanNote">{selectedSites.length} instalaciones asociadas al contrato seleccionado. Solo se calcularán las seleccionadas en la matriz.</p><div>{selectedSites.map(site=><span key={site.id}>{site.name}{withSurvey?" · "+(guideCoverage.has(site.id)?"Levantado":"Pendiente"):""} </span>)}</div></div>}
  {withSurvey&&selected&&need.missingInstallations.length>0&&<div className="simplePlanWarning" role="alert"><b>Faltan levantamientos confirmados</b><span>{need.missingInstallations.join(", ")}</span><Link href={"/?vista=levantamientos&campana="+encodeURIComponent(selected.id)}>Registrar o revisar levantamientos →</Link></div>}
  <div className="simplePlanKpis">
   <div><span>Instalaciones</span><strong>{selectedSites.length}</strong></div>
   <div><span>Necesidad calculada</span><strong>{selectedSites.length?requisition.toLocaleString("es-CL"):"—"}</strong><small>unidades de productos distintos</small></div>
   <div><span>Costo neto</span><strong>{selectedSites.length?money(need.total):"—"}</strong></div>
   <div><span>Unidades por comprar</span><strong>{purchase===null?"—":purchase.toLocaleString("es-CL")}</strong></div>
  </div>
  <div className="simplePlanStatus" role="status">{warehouseState==="loading"?"Consultando existencias de bodega…":warehouseState==="error"?"No fue posible consultar bodega. No se calcula el faltante como si fuera cero.":"Disponibilidad de bodega consultada; se descuentan reservas según inventario actual."}</div>
  {selectedSites.length>0&&<div className="simplePlanScroll" role="region" aria-label="Consolidado de necesidades y bodega" tabIndex={0}>
   <table><thead><tr><th>Material</th><th>Necesidad</th><th>Stock</th><th>Reservado</th><th>Disponible</th><th>Por comprar</th><th>Neto</th></tr></thead><tbody>
    {need.details.map(d=><tr key={d.materialId}><th scope="row">{d.name}</th><td>{d.required}</td><td>{d.stock??"—"}</td><td>{d.reserved??"—"}</td><td>{d.usable??"—"}</td><td>{d.purchase??"—"}</td><td>{money(d.cost)}</td></tr>)}
    {need.details.length===0&&<tr><td colSpan={7}>Sin materiales para consolidar en esta selección.</td></tr>}
   </tbody></table>
  </div>}
  <div className="simplePlanGuide"><div><strong>Convertir necesidad en guía</strong><small>Una guía por instalación. Reutiliza el motor de guía desde matriz o desde levantamiento, según la opción elegida.</small></div><SearchTags label="Instalación a preparar" multiple={false} options={selectedSites.map(s=>({id:s.id,label:s.name}))} value={guideInstallation?[guideInstallation]:[]} onChange={ids=>setGuideInstallation(ids[0]||"")} placeholder="Buscar instalación…"/><button type="button" disabled={!canIssue||guideBusy} onClick={()=>void issueGuide()}>{guideBusy?"Creando borrador…":"Crear guía borrador"}</button></div>
  {guideMessage&&<p className="simpleNotice" role="status">{guideMessage}</p>}
  {!writable&&<p className="simplePlanStatus">La creación de guías se habilitará únicamente en un Supabase de pruebas aislado. El consolidado y las proyecciones están disponibles para evaluar.</p>}
  <div className="simplePlanFoot"><div><strong>{canConsolidate?"Consolidado calculado":"Consolidado en evaluación"}</strong><small>Proyección económica de {months} meses: {need.total===null?"—":money(need.total*months)}. Este cálculo no crea guías ni descuenta stock.</small>{budget!==null&&need.total!==null&&<small>Presupuesto mensual del contrato: {money(budget)} · Diferencia teórica mensual: {money(budget-need.total)}</small>}</div><Link href={withSurvey&&selected?"/?vista=levantamientos&campana="+encodeURIComponent(selected.id):"/?vista=entregas"}>{withSurvey?"Abrir levantamientos":"Ver guías y entregas"} →</Link></div>
 </section>;
}
