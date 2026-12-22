"use client";
import {useRouter} from "next/navigation";

import {useEffect,useState} from "react";
import {sumMaterialBudgets,type GroupKey,type HomeInsights} from "@/lib/home-insights";
type SummaryKey="clients"|"installations"|"materials"|"openCampaigns"|"pendingSurveys"|"openPOs"|"partialReceipts"|"openDispatches"|"inTransitDispatches"|"financePending";
type Summary=Record<SummaryKey,number|null>;
type Metric={key:SummaryKey;title:string;hint:string;destination:string};
const workload:Metric[]=[
 {key:"openCampaigns",title:"Campañas abiertas",hint:"Planificación activa",destination:"campañas"},
 {key:"pendingSurveys",title:"Levantamientos pendientes",hint:"Instalaciones por levantar",destination:"levantamientos"},
 {key:"openPOs",title:"Órdenes emitidas",hint:"OC con estado Emitida",destination:"compras"},
 {key:"partialReceipts",title:"Recepciones parciales",hint:"Recepción incompleta",destination:"recepcion"},
 {key:"openDispatches",title:"Guías en proceso",hint:"Pendientes de salida",destination:"entregas"},
 {key:"inTransitDispatches",title:"Guías en tránsito",hint:"En ruta, sin entrega registrada",destination:"entregas"},
];
const catalog:Metric[]=[
 {key:"clients",title:"Clientes activos",hint:"Maestro de clientes",destination:"clientes"},
 {key:"installations",title:"Instalaciones activas",hint:"Sedes registradas",destination:"clientes"},
 {key:"materials",title:"Materiales activos",hint:"Productos del maestro",destination:"inventario"},
];
const actions=[["campañas","Campañas"],["consolidado","Ver necesidades"],["compras","Órdenes de compra"],["recepcion","Registrar factura"],["inventario","Consultar stock"],["preparacion","Preparar materiales"],["entregas","Entregas y guías"],["clientes","Clientes e instalaciones"],["finanzas","Finanzas"],["presupuesto","Compras facturadas"]] as const;
const money=(value:number)=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(value);
const display=(value:number|null)=>value===null?"—":new Intl.NumberFormat("es-CL").format(value);
export default function OperationsHome({summary,insights,navigate,openSurveyCampaign}:{summary:Summary;insights:HomeInsights;navigate:(next:string)=>void;openSurveyCampaign?:(id:string)=>void}){
 const [group,setGroup]=useState<GroupKey>("client");
 const [showAllContracts,setShowAllContracts]=useState(false);
 const [showMobileAnalysis,setShowMobileAnalysis]=useState(false),[tourGraphs,setTourGraphs]=useState(false);
 useEffect(()=>{const listener=(e:Event)=>setTourGraphs((e as CustomEvent<boolean>).detail===true);window.addEventListener("alemsi:tour-graphs",listener);return()=>window.removeEventListener("alemsi:tour-graphs",listener)},[]);
 const budgetTotals=insights.budgets===null?null:sumMaterialBudgets(insights.budgets);
 const rows=insights.deliveries?.groups[group]||[];
 const router=useRouter();
 const surveyIds=insights.surveyCampaignIds??[];
 const visibleWorkload=workload.filter(item=>item.key!=="pendingSurveys"||(surveyIds.length>0&&(summary.pendingSurveys??0)>0));
 const openMetric=(item:Metric)=>{
  if(item.key!=="pendingSurveys"){navigate(item.destination);return;}
  if(surveyIds.length===1&&openSurveyCampaign){openSurveyCampaign(surveyIds[0]);return;}
  navigate("campañas");
 };
 const max=Math.max(1,...visibleWorkload.map(item=>summary[item.key]??0));
 const incomplete=visibleWorkload.some(item=>summary[item.key]===null)||catalog.some(item=>summary[item.key]===null)||(surveyIds.length>0&&summary.pendingSurveys===null);
 return <div className="operationsDashboard">
  <div className="operationsDashboardIntro"><div><h2>Indicadores</h2></div><div style={{display:"flex",gap:8,flexWrap:"wrap",justifyContent:"end"}}><button type="button" className="operationsRefresh" onClick={()=>navigate("directorio")}>Directorio de instalaciones</button><button type="button" onClick={()=>router.refresh()} className="operationsRefresh" aria-label="Actualizar indicadores">Actualizar</button></div></div>

  {incomplete&&<p className="operationsDataWarning" role="status">—: indicador no disponible.</p>}
  <section aria-label="Indicadores de operación" className="operationsKpiGrid">
   {visibleWorkload.map(item=><button key={item.key} data-tour-home={item.key} data-tour-value={summary[item.key]===null?"Sin dato disponible":display(summary[item.key])} type="button" className="operationsKpi" onClick={()=>openMetric(item)} aria-label={item.title+": "+(summary[item.key]===null?"sin datos":display(summary[item.key]))+". Abrir módulo"}><span className="operationsKpiLabel">{item.title}</span><strong>{display(summary[item.key])}</strong><span className="operationsKpiAction" aria-hidden="true">→</span></button>)}
   {([["Guías conformes",insights.deliveries?.delivered??null],["Con incidencias",insights.deliveries?.incident??null],["Guías registradas",insights.deliveries?.total??null]] as const).map(([label,value])=><button key={label} data-tour-home={label==="Guías conformes"?"delivered":label==="Con incidencias"?"incident":"totalGuides"} data-tour-value={value===null?"Sin dato disponible":display(value)} type="button" className="operationsKpi" onClick={()=>router.push("/?vista=entregas&guiaEstado="+(label==="Guías conformes"?"conforme":label==="Con incidencias"?"incidencia":"todas"))} aria-label={label+": "+display(value)}><span className="operationsKpiLabel">{label}</span><strong>{display(value)}</strong><span className="operationsKpiAction" aria-hidden="true">→</span></button>)}
  </section>
  {insights.deliveries?.truncated&&<p className="operationsDataWarning" role="status">Seguimiento: 1.000 movimientos más recientes.</p>}
  <div className="operationsDashboardColumns">
   <section id="operations-workload-chart" className={"operationsChart operationsGraph"+((showMobileAnalysis||tourGraphs)?" mobileGraphExpanded":"")} aria-labelledby="operations-chart-title"><div className="operationsSectionHeading"><h3 id="operations-chart-title">Carga de trabajo por etapa</h3></div>

   <div className="operationsBars" role="list">{visibleWorkload.map(item=>{const value=summary[item.key];const pct=value===null?0:Math.max(0,Math.min(100,value/max*100));return <div className="operationsBarRow" role="listitem" key={item.key}><div className="operationsBarMeta"><span>{item.title}</span><b>{display(value)}</b></div><div className="operationsBarTrack" role="img" aria-label={item.title+": "+(value===null?"sin datos":display(value))}><span style={{width:pct+"%"}}/></div></div>})}</div>
   </section>
   <section className="operationsActions" aria-labelledby="operations-actions-title"><div className="operationsSectionHeading"><h3 id="operations-actions-title">Accesos de trabajo</h3></div><div className="operationsActionsGrid">{actions.map(([id,title])=><button type="button" key={id} data-tour-action={id} onClick={()=>navigate(id)}><b>{title}</b><span aria-hidden="true">→</span></button>)}</div></section>
  </div>
  <button type="button" className="operationsMobileExpand" aria-expanded={showMobileAnalysis||tourGraphs} aria-controls="operations-workload-chart operations-delivery-chart" onClick={()=>setShowMobileAnalysis(v=>!v)}>{showMobileAnalysis||tourGraphs?"Ocultar gráficos":"Mostrar gráficos"}<span aria-hidden="true">{showMobileAnalysis?"−":"+"}</span></button>
  <section id="operations-delivery-chart" className={"operationsTracking operationsGraph"+((showMobileAnalysis||tourGraphs)?" mobileGraphExpanded":"")} aria-labelledby="operations-delivery-title">
   <div className="operationsSectionHeading"><h3 id="operations-delivery-title">Seguimiento de entregas</h3></div>

   {insights.deliveries===null?<p role="status">Sin datos de entregas.</p>:<>
    <div className="operationsGroupControl"><label htmlFor="operations-group">Agrupar por</label><select id="operations-group" value={group} onChange={e=>setGroup(e.target.value as GroupKey)}><option value="client">Cliente</option><option value="campaign">Campaña</option><option value="period">Mes de movimiento</option></select><button type="button" onClick={()=>navigate("entregas")}>Abrir entregas →</button></div>
    <div className="operationsGroupRows">{rows.length===0?<p>Sin guías registradas.</p>:rows.map(row=><div className="operationsGroupRow" key={row.id}><div className="operationsGroupName"><b>{row.label}</b><span>{row.total} guía(s) · {row.delivered} conformes · {row.inProgress} en proceso · {row.inTransit} en tránsito · {row.incident} con incidencias</span></div><div className="operationsSegments" role="img" aria-label={row.label+": "+row.delivered+" conformes, "+row.inProgress+" en proceso, "+row.inTransit+" en tránsito, "+row.incident+" con incidencias"}>{row.delivered>0&&<span className="segmentsDone" style={{width:row.delivered/row.total*100+"%"}}/>}{row.inProgress>0&&<span className="segmentsPending" style={{width:row.inProgress/row.total*100+"%"}}/>}{row.inTransit>0&&<span className="segmentsTransit" style={{width:row.inTransit/row.total*100+"%"}}/>}{row.incident>0&&<span className="segmentsIncident" style={{width:row.incident/row.total*100+"%"}}/>}</div></div>)}</div>
   </>}
  </section>
  <section className="operationsTracking" aria-labelledby="operations-budgets-title">
   <div className="operationsSectionHeading"><h3 id="operations-budgets-title">Presupuesto neto de materiales por contrato</h3><span>CLP · sin IVA</span></div>

   {budgetTotals===null?<p role="status">Sin acceso a presupuestos.</p>:<>
    <div className="operationsBudgetSummary" data-tour-value={money(budgetTotals.total)}><div><span>Configurado · período sin verificar</span><strong>{money(budgetTotals.total)}</strong></div><small>{budgetTotals.configured} contrato(s) con presupuesto · {budgetTotals.missing} sin configurar</small></div>
    <div className="operationsBudgetRows">{(showAllContracts?insights.budgets||[]:(insights.budgets||[]).slice(0,6)).map(contract=><div key={contract.id} className="operationsBudgetRow"><div><b>{contract.client}</b><small>{contract.contract}</small></div><strong>{contract.netBudget===null?"Sin configurar":money(contract.netBudget)}</strong></div>)}</div>
    {(insights.budgets||[]).length>6&&<button type="button" className="operationsSeeAll" onClick={()=>setShowAllContracts(!showAllContracts)}>{showAllContracts?"Mostrar menos":"Ver todos los contratos"}</button>}

   </>}
  </section>
  <section className="operationsMasterSection" aria-label="Maestros activos"><h3>Base operacional</h3><div className="operationsMasterGrid">{catalog.map(item=><button type="button" key={item.key} data-tour-home={item.key} data-tour-value={summary[item.key]===null?"Sin dato disponible":display(summary[item.key])} onClick={()=>navigate(item.destination)}><span>{item.title}</span><strong>{display(summary[item.key])}</strong><small aria-hidden="true">→</small></button>)}</div></section>
 </div>;
}
