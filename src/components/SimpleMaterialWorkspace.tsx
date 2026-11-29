"use client";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState,useTransition} from "react";
import {loadSimpleWorkspace,prepareSimpleGuide,saveSimpleMaterialRow} from "@/app/simple/actions";
import {calculateSimpleMatrix} from "@/lib/simple-matrix-calculations";
import SimplePlanningFlow from "@/components/SimplePlanningFlow";
import SearchTags from "@/components/SearchTags";

type Group={id:string;name:string;rut:string|null;contracts:{id:string;name:string;code:string|null;budget:number|null;installations:number}[]};
type Workspace=Awaited<ReturnType<typeof loadSimpleWorkspace>>;
type Tab="matriz"|"planificacion"|"historico";
const clp=(value:number|null)=>value===null?"—":new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(value);
const numeric=(n:unknown)=>Number(n||0);
const unquote=(v:string)=>{try{const j=JSON.parse(v);return String(j.name||j.deliveryPeriod||v)}catch{return v}};
const csvCell=(v:unknown)=>'"'+String(v??"").replace(/"/g,'""')+'"';
function exportMatrix(client:string,contract:string,materials:{id:string;name:string;unit?:string|null;current_net_price?:number|null}[],sites:{id:string;name:string}[],quantities:Record<string,Record<string,string>>,budget:number|null,months:number){
 const header=["Cliente","Contrato","Material","Unidad","Valor neto",...sites.map(s=>s.name),"Total material"];
 const body=materials.map(m=>{
  const price=m.current_net_price===null||m.current_net_price===undefined?null:Number(m.current_net_price);
  const amounts=sites.map(s=>Number(quantities[m.id]?.[s.id]||0));
  const total=price===null&&amounts.some(n=>n>0)?"Sin precio":amounts.reduce((n,v)=>n+v,0)*(price||0);
  return [client,contract,m.name,m.unit||"",price??"Sin precio",...amounts,total];
 });
 const budgetRow=["Presupuesto mensual",budget??"Sin configurar","Proyección",months+" mes(es)"];
 const raw="\uFEFF"+[header,...body,[],budgetRow].map(row=>row.map(csvCell).join(";")).join("\r\n");
 const blob=new Blob([raw],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);
 const a=document.createElement("a");a.href=url;a.download="ALEMSI-Matriz-"+contract.replace(/[^\p{L}\p{N}-]+/gu,"-")+".csv";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
}
export default function SimpleMaterialWorkspace({groups,role,writable}:{groups:Group[];role:string;writable:boolean}){
 const [clientId,setClientId]=useState(groups[0]?.id||"");
 const activeClient=groups.find(c=>c.id===clientId);
 const [contractId,setContractId]=useState(groups[0]?.contracts[0]?.id||"");
 const currentContract=activeClient?.contracts.find(c=>c.id===contractId);
 const [workspace,setWorkspace]=useState<Workspace|null>(null);
 const [loading,setLoading]=useState(false);
 const [notice,setNotice]=useState("");
 const [tab,setTab]=useState<Tab>("matriz");
 const [quantities,setQuantities]=useState<Record<string,Record<string,string>>>({});
 const [baseline,setBaseline]=useState<Record<string,Record<string,string>>>({});
 const [extraMaterials,setExtraMaterials]=useState<string[]>([]);
 const [chosenSites,setChosenSites]=useState<string[]>([]);
 const [materialFilter,setMaterialFilter]=useState<string[]>([]);
 const [search,setSearch]=useState("");
 const [months,setMonths]=useState(1);
 const [period,setPeriod]=useState(()=>new Date().toLocaleDateString("en-CA",{timeZone:"America/Santiago"}).slice(0,7));
 const [selectedSite,setSelectedSite]=useState("");
 const [busyRow,setBusyRow]=useState("");
 const [isPending,startTransition]=useTransition();
 const canConfigure=["Admin Total","Gerencia","Admin"].includes(role);
 const canPrepare=["Admin Total","Admin","Bodega"].includes(role);
 const read=useCallback(async(id:string)=>{
  if(!id){setWorkspace(null);return}
  setLoading(true);setNotice("");setWorkspace(null);
  try{
   const m=await loadSimpleWorkspace(id);
   setWorkspace(m);const values=JSON.parse(JSON.stringify(m.quantitiesByMaterial||{}));
   setQuantities(values);setBaseline(JSON.parse(JSON.stringify(values)));
   setExtraMaterials([]);setMaterialFilter([]);setChosenSites((m.installations||[]).map((x:any)=>String(x.id)));setSelectedSite(m.installations[0]?.id||"");
  }catch(e){setNotice(e instanceof Error?e.message:"No se pudo consultar el contrato")}
  finally{setLoading(false)}
 },[]);
 useEffect(()=>{void read(contractId)},[contractId,read]);
 const allMaterials=useMemo(()=>workspace?(workspace.catalogMaterials||[]).map((m:any)=>({id:String(m.id),name:String(m.name),unit:m.unit?String(m.unit):null,current_net_price:m.current_net_price===null?null:Number(m.current_net_price),family:String(m.family||""),supplier_code:String(m.supplier_code||"")})):[],[workspace]);
 const visibleIds=useMemo(()=>new Set([...(workspace?.materials||[]).map((m:any)=>String(m.id)),...extraMaterials]),[workspace,extraMaterials]);
 const displayMaterials=useMemo(()=>allMaterials.filter(m=>visibleIds.has(m.id)&&(materialFilter.length===0||materialFilter.includes(m.id))&&(!search||[m.name,m.family,m.unit,m.supplier_code].some(v=>String(v||"").toLocaleLowerCase("es").includes(search.toLocaleLowerCase("es"))))),[allMaterials,visibleIds,materialFilter,search]);
 const sites=useMemo(()=>workspace?.installations||[],[workspace]);
 const displayedSites=useMemo(()=>sites.filter(s=>chosenSites.includes(s.id)),[sites,chosenSites]);
 const amounts=useMemo(()=>calculateSimpleMatrix(allMaterials,sites,quantities,workspace?.contract?.net_budget===null||workspace?.contract?.net_budget===undefined?null:Number(workspace.contract.net_budget),months),[allMaterials,sites,quantities,workspace,months]);
 const changedRows=useMemo(()=>allMaterials.filter(m=>sites.some(s=>(quantities[m.id]?.[s.id]??"")!==(baseline[m.id]?.[s.id]??""))),[allMaterials,sites,quantities,baseline]);
 const siteLines=useMemo(()=>allMaterials.filter(m=>Number(quantities[m.id]?.[selectedSite]||0)>0),[allMaterials,quantities,selectedSite]);
 const selectedTotal=displayedSites.reduce((sum,s)=>sum+(amounts.installationTotals[s.id]||0),0);
 const archive=(workspace?.guides||[]).filter((g:any)=>chosenSites.includes(String(g.installation_id)));
 const signed=archive.filter((g:any)=>Boolean(g.delivered_at&&g.recipient_signature));
 const campaigns=workspace?.campaigns||[];
 const campaignGroups=useMemo(()=>{
  const groups=new Map<string,any[]>();
  for(const g of archive){const obs=String(g.observations||"");const id=obs.match(/CAMPAÑA:([a-f0-9-]{36})/i)?.[1]||obs.match(/MATRIZ:[a-f0-9-]+:PERIODO:(\d{4}-\d{2})/i)?.[1]||"manual";if(!groups.has(id))groups.set(id,[]);groups.get(id)!.push(g)}
  return [...groups.entries()].map(([id,rows])=>({id,name:id==="manual"?"Otras guías manuales":/^\d{4}-\d{2}$/.test(id)?"Matriz · "+id:unquote(String(campaigns.find((c:any)=>c.id===id)?.label||"Campaña "+id.slice(0,8))),rows,signed:rows.filter((g:any)=>Boolean(g.delivered_at&&g.recipient_signature))}));
 },[archive,campaigns]);
 const zipUrl=(ids:string[])=>"/api/reports/deliveries-zip?dispatch_ids="+encodeURIComponent(ids.join(","));
 const updateQty=(materialId:string,siteId:string,value:string)=>{
  if(value!==""&&(!Number.isFinite(Number(value))||Number(value)<0))return;
  setQuantities(old=>({...old,[materialId]:{...(old[materialId]||{}),[siteId]:value}}));
 };
 async function saveRow(materialId:string){
  if(!workspace)return;
  const changes=sites.filter(s=>(quantities[materialId]?.[s.id]??"")!==(baseline[materialId]?.[s.id]??"")).map(s=>({installation_id:s.id,quantity:quantities[materialId]?.[s.id]===""||quantities[materialId]?.[s.id]===undefined?null:Number(quantities[materialId][s.id])}));
  if(!changes.length)return;
  setBusyRow(materialId);setNotice("");
  try{
   await saveSimpleMaterialRow({contractId,materialId,changes});
   setNotice("Fila guardada. Se actualizó la configuración del contrato.");
   await read(contractId);
  }catch(e){setNotice(e instanceof Error?e.message:"Error guardando la fila")}
  finally{setBusyRow("")}
 }
 async function prepare(){
  if(!workspace||!selectedSite)return;
  if(changedRows.length){setNotice("Guarda las cantidades antes de crear guías.");return}
  setBusyRow("guide");setNotice("");
  try{
   const result=await prepareSimpleGuide({contractId,installationId:selectedSite,period});
   setNotice("Guía creada como borrador: "+result.id+". Continúa en Entregas para la preparación y emisión.");
   await read(contractId);setTab("historico");
  }catch(e){setNotice(e instanceof Error?e.message:"No se pudo preparar la guía")}
  finally{setBusyRow("")}
 }
 return <main className="simpleWorkspace">
  <section className="simpleHero">
   <div><span className="simpleOverline">MATRIZ DE MATERIALES</span><h1>Control mensual por contrato</h1><p>Configura cantidades, comprueba costos y consulta las guías desde un solo lugar.</p></div>
   <div className="simpleHeroLinks"><Link href="/?vista=entregas">Entregas y guías ↗</Link><Link href="/?vista=inventario">Inventario ↗</Link></div>
  </section>
  {!writable&&<p className="simpleReadOnly" role="status"><strong>Evaluación segura.</strong> Puedes editar cantidades y exportar la matriz para probar los cálculos. Guardar configuraciones y crear guías está deshabilitado hasta conectar un proyecto Supabase de pruebas independiente.</p>}
  <section className="simpleControls" aria-label="Seleccionar contrato">
   <SearchTags label="Cliente" multiple={false} options={groups.map(c=>({id:c.id,label:c.name,details:[c.rut,c.contracts.length+" contratos"].filter(Boolean).join(" · "),search:c.rut||""}))} value={clientId?[clientId]:[]} onChange={ids=>{const id=ids[0]||"";setClientId(id);setContractId(groups.find(c=>c.id===id)?.contracts[0]?.id||"")}} placeholder="Buscar cliente por nombre…"/>
   <SearchTags label="Contrato" multiple={false} options={(activeClient?.contracts||[]).map(c=>({id:c.id,label:c.name,details:c.code||c.installations+" instalaciones"}))} value={contractId?[contractId]:[]} onChange={ids=>setContractId(ids[0]||"")} placeholder="Buscar contrato o código…"/>
   <label>Período de trabajo<input type="month" value={period} onChange={e=>setPeriod(e.target.value)}/></label>
   <label>Proyectar<select value={months} onChange={e=>setMonths(Number(e.target.value))}>{[1,2,3,4].map(n=><option value={n} key={n}>{n} {n===1?"mes":"meses"}</option>)}</select></label>
  </section>
  <nav className="simpleTabs" aria-label="Flujo de trabajo"><button type="button" aria-current={tab==="matriz"?"page":undefined} onClick={()=>setTab("matriz")}>1. Matriz y costos</button><button type="button" aria-current={tab==="planificacion"?"page":undefined} onClick={()=>setTab("planificacion")}>2. Planificación opcional</button><button type="button" aria-current={tab==="historico"?"page":undefined} onClick={()=>setTab("historico")}>3. Histórico y guías</button></nav>
  {notice&&<p className="simpleNotice" role="status">{notice}</p>}
  {loading&&<p className="simpleLoading" role="status">Cargando materiales e instalaciones…</p>}
  {!groups.length&&<p className="simpleEmpty">No se encontraron contratos activos para tu perfil.</p>}
  {workspace&&tab==="matriz"&&<section className="simpleMatrixSection">
   <div className="simpleKpis">
    <div><span>Presupuesto mensual</span><strong>{clp(amounts.monthlyBudget)}</strong></div>
    <div><span>Asignación mensual</span><strong>{clp(amounts.monthly)}</strong></div>
    <div className={amounts.balance!==null&&amounts.balance<0?"simpleNegative":""}><span>Saldo disponible</span><strong>{clp(amounts.balance)}</strong></div>
    <div><span>Proyección · {months} {months===1?"mes":"meses"}</span><strong>{clp(amounts.projected)}</strong></div>
   </div>
   {amounts.missingPrices.length>0&&<p className="simpleNotice" role="alert">Hay {amounts.missingPrices.length} material(es) utilizados sin precio neto. No se presenta un total incompleto como cifra válida.</p>}
   {amounts.balance!==null&&amounts.balance<0&&<p className="simpleNotice simpleOverBudget" role="alert">Asignación sobre presupuesto en {clp(-amounts.balance)}. La emisión requiere autorización de Gerencia.</p>}
   {amounts.monthlyBudget!==null&&amounts.monthly!==null&&<div className="simpleBudgetProgress"><div><span>Uso del presupuesto mensual</span><b>{Math.round(amounts.monthly/Math.max(1,amounts.monthlyBudget)*100)}%</b></div><progress max={Math.max(1,amounts.monthlyBudget)} value={Math.min(amounts.monthly,Math.max(1,amounts.monthlyBudget))}/></div>}
   <div className="simpleContextFilters"><SearchTags label="Instalaciones visibles" options={sites.map(s=>({id:s.id,label:s.name,details:[s.region,s.commune,s.city].filter(Boolean).join(" · ")}))} value={chosenSites} onChange={ids=>{setChosenSites(ids);setSelectedSite(old=>ids.includes(old)?old:(ids[0]||""))}} placeholder="Buscar y agregar instalaciones…"/><SearchTags label="Buscar / añadir materiales" options={allMaterials.map(m=>({id:m.id,label:m.name,details:[m.family,m.unit,m.supplier_code].filter(Boolean).join(" · "),search:m.supplier_code}))} value={materialFilter} onChange={ids=>{setMaterialFilter(ids);setExtraMaterials(old=>[...new Set([...old,...ids])])}} placeholder="Código, familia o producto…"/></div><div className="simpleMatrixTools"><h2>Materiales por instalación</h2><div><input type="search" aria-label="Filtrar filas visibles" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Filtrar filas visibles"/><span className="simpleMatrixFilterCount">{displayedSites.length} de {sites.length} instalaciones</span></div></div>
   <div className="simpleTableScroll" role="region" aria-label="Matriz de cantidades" tabIndex={0}><table className="simpleMatrixTable"><thead><tr><th scope="col">Material</th><th scope="col">Neto unitario</th>{displayedSites.map(s=><th scope="col" key={s.id}>{s.name}</th>)}<th scope="col">Subtotal</th><th scope="col">Acción</th></tr></thead><tbody>
    {displayMaterials.map(m=><tr key={m.id}><th scope="row"><span>{m.name}</span><small>{m.unit||"Unidad"}{m.family?" · "+m.family:""}</small></th><td>{clp(m.current_net_price)}</td>{displayedSites.map(s=><td key={s.id}><input aria-label={m.name+" para "+s.name} type="number" min="0" step="any" value={quantities[m.id]?.[s.id]??""} onChange={e=>updateQty(m.id,s.id,e.target.value)}/></td>)}<td className="simpleSum">{amounts.missingPrices.includes(m.id)?"—":clp(amounts.materialTotals[m.id]||0)}</td><td><button type="button" className="simpleSaveRow" disabled={!writable||!canConfigure||busyRow!==""||!changedRows.some(r=>r.id===m.id)} onClick={()=>void saveRow(m.id)}>{busyRow===m.id?"Guardando…":"Guardar"}</button></td></tr>)}
    <tr className="simpleTotalRow"><th scope="row">Total instalación</th><td>—</td>{displayedSites.map(s=><td key={s.id}>{clp(amounts.missingPrices.length?null:amounts.installationTotals[s.id]||0)}</td>)}<td>{clp(amounts.missingPrices.length?null:selectedTotal)}</td><td/></tr>
   </tbody></table></div>
   {displayMaterials.length===0&&<p className="simpleEmpty">No hay materiales visibles. Agrega un material del catálogo para configurar cantidades.</p>}
   <div className="simpleBottomRow">
    <div><span>{changedRows.length} fila(s) modificadas · {displayedSites.length} instalaciones visibles, {sites.length} totales</span><small>Editar celdas recalcula el costo al instante. Guardar se realiza por material para conservar auditoría.</small></div>
    <button type="button" onClick={()=>exportMatrix(activeClient?.name||"",currentContract?.name||"",displayMaterials,displayedSites,quantities,amounts.monthlyBudget,months)}>Descargar matriz Excel (CSV)</button>
   </div>
   <section className="simpleGuidePanel"><div><h3>Preparar guía desde la matriz</h3><p>Usa las cantidades guardadas de una instalación. La guía se crea como borrador y continúa en Entregas.</p></div><SearchTags label="Instalación para guía" multiple={false} options={displayedSites.map(s=>({id:s.id,label:s.name}))} value={selectedSite?[selectedSite]:[]} onChange={ids=>setSelectedSite(ids[0]||"")} placeholder="Buscar instalación…"/><div className="simpleGuideSummary"><strong>{siteLines.length}</strong><span>productos con cantidad</span></div><button type="button" disabled={!writable||!canPrepare||!selectedSite||siteLines.length===0||busyRow!==""||isPending||changedRows.length>0||amounts.monthly===null||amounts.balance!==null&&amounts.balance<0} onClick={()=>startTransition(()=>{void prepare()})}>Crear guía borrador</button></section>
   <div className="simpleEndLinks"><Link href="/?vista=entregas">Abrir preparación y entregas →</Link><Link href="/?vista=recepcion">Registrar factura →</Link></div>
  </section>}
  {workspace&&<div hidden={tab!=="planificacion"}><SimplePlanningFlow active={tab==="planificacion"} writable={writable} role={role} period={period} contractId={contractId} materials={allMaterials} installations={displayedSites} quantities={quantities} planningCampaigns={workspace.planningCampaigns||[]} confirmedSurveys={workspace.confirmedSurveys||[]} months={months} budget={amounts.monthlyBudget}/></div>}
  {workspace&&tab==="historico"&&<section className="simpleHistory"><div className="simpleHistoryFilters"><SearchTags label="Filtrar por instalaciones" options={sites.map(s=>({id:s.id,label:s.name}))} value={chosenSites} onChange={setChosenSites} placeholder="Buscar instalación del histórico…"/></div><div className="simpleHistoryTop"><div><h2>Histórico documental del contrato</h2><p>{archive.length} guías consultadas · {signed.length} con entrega registrada</p></div>{signed.length>0&&signed.length<=250&&<a href={zipUrl(signed.map((g:any)=>g.id))} download>Descargar paquete ZIP</a>}</div>
   {workspace.truncated&&<p className="simpleNotice">Vista limitada a las 500 guías más recientes. Para el histórico completo utiliza Entregas.</p>}
   {campaignGroups.length===0&&<p className="simpleEmpty">No hay guías registradas para las instalaciones de este contrato.</p>}
   {campaignGroups.map(g=><section className="simpleHistoryGroup" key={g.id}><div className="simpleHistoryGroupHead"><div><h3>{g.name}</h3><small>{g.rows.length} guías · {g.signed.length} entregadas</small></div>{g.signed.length>0&&g.signed.length<=250&&<a href={zipUrl(g.signed.map((d:any)=>d.id))} download>ZIP de campaña</a>}</div><div className="simpleHistoryList">{g.rows.map((d:any)=><div className="simpleHistoryItem" key={d.id}><div><b>{d.internal_number||d.guide_number||"Guía sin número"}</b><small>{sites.find(s=>s.id===d.installation_id)?.name||"Instalación"} · {new Date(d.created_at).toLocaleDateString("es-CL")}</small></div><span>{d.status}</span>{Boolean(d.delivered_at&&d.recipient_signature)?<a href={zipUrl([d.id])+"&format=pdf"} download>PDF</a>:<small>Pendiente firma</small>}</div>)}</div></section>)}
   <div className="simpleEndLinks"><Link href="/?vista=entregas">Gestionar entregas →</Link><Link href="/?vista=clientes">Configuración de clientes →</Link></div>
  </section>}
 </main>;
}
