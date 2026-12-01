"use client";
import {useMemo,useState} from "react";
import {coveredCampaignQuantity,DELIVERY_FINAL} from "@/lib/campaign-dispatch-balance";
import DispatchContextSearch from "./DispatchContextSearch";
import {campaignIdForDispatch,contextTag,matchesDispatchContext,type DispatchTag,type DispatchContextRecord} from "@/lib/dispatch-search";

type Installation={id?:string;name?:string|null;region?:string|null;city?:string|null;commune?:string|null;contracts?:{id?:string;name?:string|null;clients?:{id?:string;legal_name?:string|null}}};
type Survey={id:string;status?:string;campaign_id:string;installation_id:string;confirmed_at?:string|null;campaigns?:{label?:string|null};installations?:Installation;survey_lines?:{material_id:string;shortage_qty?:number|null;materials?:{name?:string|null;unit?:string|null}}[]};
type Dispatch={id:string;campaign_id?:string|null;installation_id?:string;observations?:string|null;status:string;created_at?:string;dispatch_lines?:{material_id:string;required_qty:number|string;delivered_qty?:number|string;pending_qty?:number|string}[]};
type Metric="required"|"generated"|"delivered"|"pendingGuide"|"pendingDelivery";
const name=(label?:string|null)=>{try{return JSON.parse(label||"")?.name||label||"Campaña"}catch{return label||"Campaña"}};
const n=(v:unknown)=>Math.max(0,Number(v)||0);
const includesCampaign=(d:Dispatch,campaignId:string)=>campaignIdForDispatch(d)===campaignId;
const metricLabel:Record<Metric,string>={required:"Necesidad",generated:"Cubierto / reservado",delivered:"Entregado",pendingGuide:"Sin cubrir",pendingDelivery:"Pendiente entrega"};

export default function CampaignPendingModule({surveys,dispatches}:{surveys:Survey[];dispatches:Dispatch[]}){
 const [tags,setTags]=useState<DispatchTag[]>([]),[query,setQuery]=useState(""),[metric,setMetric]=useState<Metric>("required"),[page,setPage]=useState(0);
 const baseRows=useMemo(()=>surveys.filter(s=>s.status==="Confirmada"||(!s.status&&Boolean(s.confirmed_at))).flatMap(s=>(s.survey_lines||[]).filter(l=>n(l.shortage_qty)>0).map(l=>{
  const matching=dispatches.filter(d=>d.status!=="Anulado"&&d.installation_id===s.installation_id&&includesCampaign(d,s.campaign_id));
  const generated=matching.reduce((t,d)=>t+(d.dispatch_lines||[]).filter(x=>x.material_id===l.material_id).reduce((a,x)=>a+coveredCampaignQuantity(d.status,x.required_qty,x.delivered_qty),0),0);
  const delivered=matching.filter(d=>DELIVERY_FINAL.has(d.status)).reduce((t,d)=>t+(d.dispatch_lines||[]).filter(x=>x.material_id===l.material_id).reduce((a,x)=>a+n(x.delivered_qty),0),0);
  const required=n(l.shortage_qty),i=s.installations,sectorName=i?.region||i?.city||i?.commune||"Sin sector";
  return {key:s.id+":"+l.material_id,campaignId:s.campaign_id,campaign:name(s.campaigns?.label),clientId:i?.contracts?.clients?.id||i?.contracts?.clients?.legal_name||"",client:i?.contracts?.clients?.legal_name||"—",contractId:i?.contracts?.id||"",contract:i?.contracts?.name||"",city:i?.city||i?.commune||"",installationId:s.installation_id,installation:i?.name||"—",sector:sectorName,materialId:l.material_id,material:l.materials?.name||"Material",unit:l.materials?.unit||"",required,generated,delivered,pendingGuide:Math.max(0,required-generated),pendingDelivery:Math.max(0,Math.min(required,generated)-delivered)};
 })),[surveys,dispatches]);
 const context=(r:typeof baseRows[number]):DispatchContextRecord=>({text:[r.client,r.contract,r.campaign,r.installation,r.city,r.sector,r.material,r.unit].join(" "),tags:[...contextTag("campaign",r.campaignId,r.campaign),...contextTag("client",r.clientId,r.client),...contextTag("contract",r.contractId,r.contract),...contextTag("installation",r.installationId,r.installation,r.client),...contextTag("region",r.sector,r.sector),...contextTag("city",r.city,r.city),...contextTag("material",r.materialId,r.material,r.unit)]});
 const filtered=baseRows.filter(r=>matchesDispatchContext(context(r),tags,query));
 const installations=useMemo(()=>[...new Map(filtered.map(r=>[r.installationId,r.installation])).entries()].map(([id,label])=>({id,label})).sort((a,b)=>a.label.localeCompare(b.label,"es")),[filtered]);
 const matrix=useMemo(()=>{const map=new Map<string,any>();for(const r of filtered){const row=map.get(r.materialId)||{id:r.materialId,material:r.material,unit:r.unit,cells:new Map<string,Record<Metric,number>>()};const cell=row.cells.get(r.installationId)||{required:0,generated:0,delivered:0,pendingGuide:0,pendingDelivery:0};(["required","generated","delivered","pendingGuide","pendingDelivery"] as Metric[]).forEach(k=>cell[k]+=r[k]);row.cells.set(r.installationId,cell);map.set(r.materialId,row)}return [...map.values()].sort((a,b)=>a.material.localeCompare(b.material,"es"))},[filtered]);
 const totals=useMemo(()=>filtered.reduce((a,r)=>{(["required","generated","delivered","pendingGuide","pendingDelivery"] as Metric[]).forEach(k=>a[k]+=r[k]);return a},{required:0,generated:0,delivered:0,pendingGuide:0,pendingDelivery:0} as Record<Metric,number>),[filtered]);
 const pages=Math.max(1,Math.ceil(matrix.length/10)),pg=Math.min(page,pages-1);
 return <section className="panel preparationOverview">
  <div className="catalogIntro"><h2>Consolidado de preparación</h2></div>
  <DispatchContextSearch records={baseRows.map(context)} tags={tags} query={query} onTags={v=>{setTags(v);setPage(0)}} onQuery={v=>{setQuery(v);setPage(0)}} placeholder="Campaña, cliente, instalación o material"/>
  <div className="prepMetricGrid" aria-label="Ver cantidades">{(Object.keys(metricLabel) as Metric[]).map(k=><button type="button" key={k} aria-pressed={k===metric} onClick={()=>setMetric(k)}><small>{metricLabel[k]}</small><b>{totals[k].toLocaleString("es-CL",{maximumFractionDigits:2})}</b></button>)}</div>
  <div className="prepMobileList">{matrix.slice(pg*10,(pg+1)*10).map(row=>{const total=installations.reduce((sum,i)=>sum+Number(row.cells.get(i.id)?.[metric]||0),0);return <details key={row.id} className="prepMaterialCard"><summary><span><b>{row.material}</b><small>{row.unit}</small></span><strong>{total.toLocaleString("es-CL",{maximumFractionDigits:2})}</strong></summary><div>{installations.filter(i=>row.cells.has(i.id)).map(i=><div className="prepSiteQuantity" key={i.id}><span>{i.label}</span><b>{Number(row.cells.get(i.id)?.[metric]||0).toLocaleString("es-CL",{maximumFractionDigits:2})}</b></div>)}</div></details>})}<div className="campaignPagination"><span>{matrix.length} materiales · {pg+1}/{pages}</span><button type="button" disabled={pg===0} onClick={()=>setPage(pg-1)}>Anterior</button><button type="button" disabled={pg+1>=pages} onClick={()=>setPage(pg+1)}>Siguiente</button></div></div>
  <div className="prepDesktopMatrix tableWrap" style={{overflowX:"auto",maxWidth:"100%",border:"1px solid #d6e4e9",borderRadius:10}}><table style={{borderCollapse:"separate",borderSpacing:0,minWidth:Math.max(680,300+installations.length*145),width:"100%",fontSize:13}}>
   <thead><tr><th style={{position:"sticky",left:0,zIndex:3,top:0,minWidth:230,background:"#eef7f8",padding:10,textAlign:"left",borderBottom:"1px solid #c8dce8"}}>Material</th>{installations.map(i=><th key={i.id} style={{position:"sticky",top:0,zIndex:2,minWidth:145,background:"#eef7f8",padding:10,textAlign:"center",borderBottom:"1px solid #c8dce8"}}>{i.label}</th>)}<th style={{position:"sticky",top:0,zIndex:2,minWidth:100,background:"#dff1ed",padding:10,borderBottom:"1px solid #c8dce8"}}>Total</th></tr></thead>
   <tbody>{matrix.map(row=>{const total=installations.reduce((sum,i)=>sum+Number(row.cells.get(i.id)?.[metric]||0),0);return <tr key={row.id}><td style={{position:"sticky",left:0,zIndex:1,background:"white",padding:10,borderBottom:"1px solid #edf3f5"}}><b>{row.material}</b><small style={{display:"block"}}>{row.unit}</small></td>{installations.map(i=><td key={i.id} style={{padding:10,textAlign:"center",fontVariantNumeric:"tabular-nums",borderBottom:"1px solid #edf3f5"}}>{row.cells.get(i.id)?.[metric]||"—"}</td>)}<td style={{padding:10,textAlign:"center",fontWeight:800,background:"#f6fbfa",borderBottom:"1px solid #edf3f5"}}>{total}</td></tr>})}</tbody>
  </table></div>
  {!matrix.length&&<p>No existen requerimientos confirmados para los filtros seleccionados.</p>}
 </section>
}
