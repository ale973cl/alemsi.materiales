"use client";
import {OperationalBack} from "@/components/OperationalBack";
import {useEffect,useMemo,useState} from "react";
import DispatchContextSearch from "./DispatchContextSearch";
import {contextTag,materialSearchContext,matchesDispatchContext,type DispatchTag,type DispatchContextRecord} from "@/lib/dispatch-search";
import type {CampaignSupplyBalance} from "@/lib/campaign-supply-balance";
import {normalizedSearch} from "@/lib/campaign-plan";
import {useRouter} from "next/navigation";
import {selectedSupplierForMaterial,supplyDisplayState} from "@/lib/campaign-supply-balance";
import {convertQuotationToPurchaseOrder,createFreePurchaseOrder,createPurchaseOrderFromConsolidated,updateQuotationResponse} from "@/app/supply-actions";

type View="need"|"new"|"documents";
type Material={id:string;name:string;family?:string|null;presentation?:string|null;unit?:string|null;supplier_code?:string|null;current_net_price?:number|null};
type Supplier={id:string;legal_name:string;rut?:string|null;purchase_order_email?:string|null;payment_terms?:string|null;conditions?:string|null};
type OrderLine={id:string;material_id?:string|null;line_type?:string|null;description?:string|null;unit?:string|null;supplier_code?:string|null;ordered_qty:number;unit_net_price:number;line_net:number;committed_qty?:number|null};
type Order={id:string;order_number?:string|null;status:string;total_net:number;total_amount:number;order_type:string;supply_run_id?:string|null;supplier_id:string;payment_terms?:string|null;delivery_terms?:string|null;conditions?:string|null;observations?:string|null;created_at?:string|null;supply_runs?:{campaign_id?:string|null}|null;purchase_order_lines:OrderLine[]};
type SurveyLine={id?:string;material_id:string;shortage_qty?:number|null;unit_net_price?:number|null;materials?:{id?:string;name?:string|null;family?:string|null;presentation?:string|null;unit?:string|null;supplier_code?:string|null}|null};
type SurveyRow={id:string;campaign_id:string;installation_id:string;status:string;campaigns?:{id?:string;label?:string|null;status?:string|null}|null;installations?:{name?:string|null;contracts?:{clients?:{legal_name?:string|null}|null}|null}|null;survey_lines?:SurveyLine[]};
type FreeLine={line_type:"Material"|"Producto nuevo"|"Servicio";material_id:string;description:string;qty:number;unit:string;unit_net_price:number;supplier_code:string};

const money=(n:number)=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(Number(n)||0);
const emptyLine=():FreeLine=>({line_type:"Material",material_id:"",description:"",qty:1,unit:"UN",unit_net_price:0,supplier_code:""});
const campaignName=(label?:string|null)=>{if(!label)return"Campaña";try{const j=JSON.parse(label);return j?.name||label}catch{return label}};
const isQuote=(o:Order)=>o.order_type==="Cotización";
const isClosed=(o:Order)=>/cerrad|convertid|anulad|cancelad|recepcionad|finalizad/i.test(o.status||"");

export default function ConsolidatedSupplyModule({surveys,initialView="need",dedicated=false,initialCampaignId=""}:{surveys:SurveyRow[];initialView?:View;dedicated?:boolean;initialCampaignId?:string}){
 const router=useRouter();
 const [view,setView]=useState<View>(initialView);
 const [suppliers,setSuppliers]=useState<Supplier[]>([]),[orders,setOrders]=useState<Order[]>([]),[materials,setMaterials]=useState<Material[]>([]);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
 const [campaignQuery,setCampaignQuery]=useState(""),[campaignPage,setCampaignPage]=useState(0),[materialQuery,setMaterialQuery]=useState(""),[materialPage,setMaterialPage]=useState(0),[expanded,setExpanded]=useState(""),[clientTags,setClientTags]=useState<DispatchTag[]>([]),[materialTags,setMaterialTags]=useState<DispatchTag[]>([]);
 const [onlyPending,setOnlyPending]=useState(false);
 const [campaignId,setCampaignId]=useState(initialCampaignId),[supplierId,setSupplierId]=useState(""),[documentKind,setDocumentKind]=useState<"Cotización"|"Orden de compra">("Orden de compra");
 const [balance,setBalance]=useState<{campaignId:string;rows:Record<string,CampaignSupplyBalance>}|null>(null),[balanceLoading,setBalanceLoading]=useState(false),[balanceError,setBalanceError]=useState(""),[balanceVersion,setBalanceVersion]=useState(0);
 const [primarySuppliers,setPrimarySuppliers]=useState<Record<string,string>>({});
 const [selectedQty,setSelectedQty]=useState<Record<string,number>>({}),[selectedPrice,setSelectedPrice]=useState<Record<string,number>>({}),[supplierByMaterial,setSupplierByMaterial]=useState<Record<string,string>>({});
 const [freeLines,setFreeLines]=useState<FreeLine[]>([emptyLine()]),[paymentTerms,setPaymentTerms]=useState(""),[deliveryTerms,setDeliveryTerms]=useState(""),[conditions,setConditions]=useState(""),[observations,setObservations]=useState("");
 const [quoteEdits,setQuoteEdits]=useState<Record<string,{qty:number;price:number;code:string}>>({});
 const [selectedDocumentId,setSelectedDocumentId]=useState("");
 const [documentTab,setDocumentTab]=useState<"orders"|"quotes">("orders");
 const [batchDocuments,setBatchDocuments]=useState<{id:string;order_number:string;supplier:string;kind:"Cotización"|"Orden de compra"}[]>([]);
 const [next,setNext]=useState<{kind:"quote"|"order";id:string;number:string}|null>(null);

 const load=async()=>{
  setLoading(true);
  try{
   const res=await fetch("/api/supply/context",{cache:"no-store"}),body=await res.json();
   if(!res.ok)throw new Error(body.error||"No se pudo cargar compras");
   setSuppliers(body.suppliers||[]);setOrders(body.orders||[]);setMaterials(body.materials||[]);setPrimarySuppliers(body.primarySuppliers||{});
  }catch(e:any){setMessage(e?.message||"No se pudo cargar compras")}finally{setLoading(false)}
 };
 useEffect(()=>{void load()},[]);
 useEffect(()=>{setView(initialView);if(initialView==="need"){const id=new URLSearchParams(window.location.search).get("campana");if(id)setCampaignId(id);}if(initialView==="documents"){const id=new URLSearchParams(window.location.search).get("cotizacion");if(id){setSelectedDocumentId(id);setDocumentTab("quotes")}}},[initialView]);
 useEffect(()=>{if(!campaignId||view!=="need"||!surveys.some(s=>s.campaign_id===campaignId&&s.campaigns?.status==="Abierta"))return;const controller=new AbortController();setBalance(null);setBalanceLoading(true);setBalanceError("");fetch("/api/supply/balance?campana="+encodeURIComponent(campaignId),{cache:"no-store",signal:controller.signal}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error||"No se pudo verificar stock y compromisos");setBalance({campaignId,rows:d.rows||{}})}).catch(e=>{if(e.name!=="AbortError")setBalanceError(e.message)}).finally(()=>{if(!controller.signal.aborted)setBalanceLoading(false)});return()=>controller.abort()},[campaignId,view,balanceVersion,surveys]);

 const campaignOptions=useMemo(()=>{
  const m=new Map<string,{id:string;name:string;client:string;clients:Set<string>;sites:Set<string>;net:number}>();
  for(const s of surveys){if(s.status!=="Confirmada"||s.campaigns?.status!=="Abierta")continue;const row=m.get(s.campaign_id)||{id:s.campaign_id,name:campaignName(s.campaigns?.label),client:"",clients:new Set<string>(),sites:new Set<string>(),net:0};row.clients.add(s.installations?.contracts?.clients?.legal_name||"Cliente");row.sites.add(s.installation_id);for(const l of s.survey_lines||[])row.net+=Number(l.shortage_qty||0)*Number(l.unit_net_price||0);row.client=[...row.clients].join(" · ");m.set(s.campaign_id,row)}
  return [...m.values()];
 },[surveys]);
 useEffect(()=>{if(campaignId&&!campaignOptions.some(c=>c.id===campaignId)){setCampaignId("");setBalance(null);setSelectedQty({});setSelectedPrice({});setSupplierByMaterial({});setMessage("La campaña está cerrada o no tiene necesidades disponibles.");}},[campaignId,campaignOptions]);

 const needRows=useMemo(()=>{
  if(!campaignId)return[];
  const m=new Map<string,{material_id:string;name:string;family:string;presentation:string;unit:string;required:number;committed:number;pending:number;price:number;available:number|null;incoming:number|null;covered:number|null}>();
  for(const s of surveys.filter(x=>x.campaign_id===campaignId&&x.status==="Confirmada"&&x.campaigns?.status==="Abierta")){
   for(const l of s.survey_lines||[]){const q=Math.max(0,Number(l.shortage_qty||0));if(!q)continue;const id=l.material_id;const cur=m.get(id)||{material_id:id,name:l.materials?.name||"Material",family:l.materials?.family||"",presentation:l.materials?.presentation||"",unit:l.materials?.unit||"UN",required:0,committed:0,pending:0,price:Number(l.unit_net_price||0),available:null,incoming:null,covered:null};cur.required+=q;if(!cur.price)cur.price=Number(l.unit_net_price||0);m.set(id,cur)}
  }
  for(const o of orders.filter(o=>o.supply_runs?.campaign_id===campaignId&&!isQuote(o)))for(const l of o.purchase_order_lines||[]){if(!l.material_id)continue;const cur=m.get(l.material_id);if(cur)cur.committed+=Number(l.committed_qty||0)}
  for(const cur of m.values()){const latest=materials.find(x=>x.id===cur.material_id)?.current_net_price;if(latest!=null&&Number.isFinite(Number(latest)))cur.price=Number(latest);const row=balance?.campaignId===campaignId?balance.rows[cur.material_id]:null;cur.pending=row?.purchaseRequired??0;cur.available=row?.available??null;cur.incoming=row?.incoming??null;cur.covered=row?.covered??null;}
  return [...m.values()].sort((a,b)=>a.family.localeCompare(b.family,"es")||a.name.localeCompare(b.name,"es"));
 },[surveys,campaignId,orders,balance,materials]);

 const supplierFor=(materialId:string)=>selectedSupplierForMaterial(materialId,supplierByMaterial,primarySuppliers);
 const clearNeedSelection=()=>{setSelectedQty({});setSelectedPrice({});setSupplierByMaterial({})};
 const usePending=()=>{
  const q:Record<string,number>={},p:Record<string,number>={};
  for(const r of needRows){if(r.pending>0){q[r.material_id]=r.pending;p[r.material_id]=r.price}}
  setSelectedQty(q);setSelectedPrice(p);
 };
 const chooseSupplier=(id:string)=>{
  setSupplierId(id);const s=suppliers.find(x=>x.id===id);setPaymentTerms(s?.payment_terms||"");setConditions(s?.conditions||"");
 };
 const createFromNeed=async()=>{
  setMessage("");setNext(null);setBatchDocuments([]);
  if(!campaignId)return setMessage("Selecciona una campaña.");
  if(balanceLoading||balanceError||balance?.campaignId!==campaignId)return setMessage("Actualiza el stock y compromisos antes de generar documentos.");
  const chosen=needRows.map(r=>({material_id:r.material_id,qty:Number(selectedQty[r.material_id]||0),unit_net_price:Number((selectedPrice[r.material_id]??r.price)||0),supplier_id:String(supplierFor(r.material_id)||"")})).filter(x=>x.qty>0);
  if(!chosen.length)return setMessage("Selecciona cantidades para cotizar o comprar.");
  if(chosen.some(x=>!x.supplier_id))return setMessage("Asigna un proveedor a cada producto seleccionado.");
  if(chosen.some(x=>x.qty>(needRows.find(r=>r.material_id===x.material_id)?.pending||0)))return setMessage("Hay cantidades superiores al saldo pendiente.");
  const preview=chosen.map(x=>`${needRows.find(r=>r.material_id===x.material_id)?.name||x.material_id}: ${x.qty} → ${suppliers.find(s=>s.id===x.supplier_id)?.legal_name||"Proveedor"}`).join("\n");
  if(!window.confirm(`Se generarán ${new Set(chosen.map(x=>x.supplier_id)).size} documento(s) de tipo ${documentKind}, agrupados por proveedor.\n\n${preview}\n\n¿Confirmar generación?`))return;
  const groups=new Map<string,typeof chosen>();
  for(const item of chosen){const list=groups.get(item.supplier_id)||[];list.push(item);groups.set(item.supplier_id,list)}
  setSaving(true);
  const created:{id:string;order_number:string;supplier:string;kind:typeof documentKind}[]=[];
  try{
   for(const [supplier,items] of groups){
    const fd=new FormData();fd.set("campaign_id",campaignId);fd.set("supplier_id",supplier);fd.set("document_kind",documentKind);fd.set("selections",JSON.stringify(items.map(({supplier_id,...line})=>line)));
    const r=await createPurchaseOrderFromConsolidated(fd);created.push({id:r.id,order_number:r.order_number,supplier:suppliers.find(s=>s.id===supplier)?.legal_name||"Proveedor",kind:documentKind});
   }
   setBatchDocuments(created);
   const label=created.map(x=>x.order_number).join(", ");
   setMessage(documentKind==="Cotización"?created.length+" solicitud(es) de cotización creadas por proveedor: "+label:created.length+" orden(es) de compra creadas por proveedor: "+label);
   if(created.length===1)setNext({kind:documentKind==="Cotización"?"quote":"order",id:created[0].id,number:created[0].order_number});
   setSelectedQty({});setSupplierByMaterial({});setBalanceVersion(v=>v+1);await load();router.refresh();
  }catch(e:any){setBatchDocuments(created);setMessage((created.length?`Se guardaron ${created.length} documento(s): ${created.map(x=>x.order_number).join(", ")}. `:"")+"No se completó el lote. Verifica los documentos y actualiza los saldos antes de reintentar.");clearNeedSelection();setBalance(null);setBalanceVersion(v=>v+1);await load();router.refresh()}finally{setSaving(false)}
 };

 const updateFree=(index:number,patch:Partial<FreeLine>)=>setFreeLines(rows=>rows.map((r,i)=>i===index?{...r,...patch}:r));
 const changeFreeType=(index:number,type:FreeLine["line_type"])=>updateFree(index,{...emptyLine(),line_type:type});
 const chooseMaterial=(index:number,id:string)=>{
  const m=materials.find(x=>x.id===id);updateFree(index,{material_id:id,description:m?.name||"",unit:m?.unit||"UN",unit_net_price:Number(m?.current_net_price||0),supplier_code:m?.supplier_code||""});
 };
 const createFree=async()=>{
  setMessage("");setNext(null);
  if(!supplierId)return setMessage("Selecciona proveedor.");
  const valid=freeLines.filter(l=>l.qty>0&&(l.line_type==="Material"?!!l.material_id:!!l.description.trim()));
  if(!valid.length||valid.length!==freeLines.length)return setMessage("Completa cada línea antes de continuar.");
  const fd=new FormData();fd.set("supplier_id",supplierId);fd.set("document_kind",documentKind);fd.set("lines",JSON.stringify(valid));fd.set("payment_terms",paymentTerms);fd.set("delivery_terms",deliveryTerms);fd.set("conditions",conditions);fd.set("observations",observations);fd.set("vat_rate","19");
  setSaving(true);
  try{
   const r=await createFreePurchaseOrder(fd);
   setMessage(documentKind==="Cotización"?"Cotización creada. Puedes registrar la respuesta del proveedor en Documentos.":"Orden de compra creada.");
   setNext({kind:documentKind==="Cotización"?"quote":"order",id:r.id,number:r.order_number});
   setFreeLines([emptyLine()]);setObservations("");await load();router.refresh();
  }catch(e:any){setMessage(e?.message||"No se pudo crear el documento")}finally{setSaving(false)}
 };

 const editQuote=(line:OrderLine,field:"qty"|"price"|"code",value:string|number)=>{
  const cur=quoteEdits[line.id]||{qty:Number(line.ordered_qty||0),price:Number(line.unit_net_price||0),code:line.supplier_code||""};
  setQuoteEdits(x=>({...x,[line.id]:{...cur,[field]:field==="code"?String(value):Number(value)}}));
 };
 const quoteValue=(line:OrderLine,field:"qty"|"price"|"code")=>{
  const e=quoteEdits[line.id];if(e)return e[field];return field==="qty"?Number(line.ordered_qty||0):field==="price"?Number(line.unit_net_price||0):line.supplier_code||"";
 };
 const saveQuote=async(o:Order)=>{
  const fd=new FormData();fd.set("quote_id",o.id);fd.set("lines",JSON.stringify(o.purchase_order_lines.map(l=>({id:l.id,qty:Number(quoteValue(l,"qty")),unit_net_price:Number(quoteValue(l,"price")),supplier_code:String(quoteValue(l,"code"))}))));fd.set("payment_terms",o.payment_terms||"");fd.set("delivery_terms",o.delivery_terms||"");fd.set("conditions",o.conditions||"");
  setSaving(true);setMessage("");
  try{await updateQuotationResponse(fd);setMessage("Respuesta de cotización guardada. Ya puedes convertirla en OC.");await load();router.refresh()}catch(e:any){setMessage(e?.message||"No se pudo guardar la cotización")}finally{setSaving(false)}
 };
 const convertQuote=async(o:Order)=>{
  const fd=new FormData();fd.set("quote_id",o.id);setSaving(true);setMessage("");
  try{const r=await convertQuotationToPurchaseOrder(fd);setMessage("Cotización convertida en "+r.order_number+". No se redigitaron productos ni valores.");setNext({kind:"order",id:r.id,number:r.order_number});await load();router.refresh()}catch(e:any){setMessage(e?.message||"No se pudo convertir la cotización")}finally{setSaving(false)}
 };

 const currentCampaign=campaignOptions.find(c=>c.id===campaignId);
 const campaignContexts=(c:typeof campaignOptions[number]):DispatchContextRecord[]=>[...c.clients].map(client=>({text:c.name+" "+client,tags:[...contextTag("campaign",c.id,c.name),...contextTag("client",client,client)]}));
 const campaignMatches=campaignOptions.filter(c=>campaignContexts(c).some(r=>matchesDispatchContext(r,clientTags,campaignQuery)));
 const balanceReady=!!campaignId&&balance?.campaignId===campaignId&&!balanceLoading&&!balanceError;
 const activeNeeds=needRows.filter(r=>{const b=balanceReady?balance?.rows[r.material_id]:undefined;return !b||(b.resolved??0)<b.required||b.incoming>0});
 const pendingRows=activeNeeds.filter(r=>r.pending>0),selectedRows=activeNeeds.filter(r=>Number(selectedQty[r.material_id]||0)>0);
 const selectedNet=selectedRows.reduce((sum,r)=>sum+Number(selectedQty[r.material_id])*(selectedPrice[r.material_id]??r.price),0);
 const bySupplier=new Map<string,{lines:number;net:number}>();
 for(const r of selectedRows){const id=supplierFor(r.material_id);if(!id)continue;const group=bySupplier.get(id)||{lines:0,net:0};group.lines++;group.net+=Number(selectedQty[r.material_id])*(selectedPrice[r.material_id]??r.price);bySupplier.set(id,group);}
 const pendingNet=pendingRows.reduce((sum,r)=>sum+r.pending*r.price,0);
 const displayedNeeds=onlyPending?(balanceReady?pendingRows:[]):activeNeeds;
 const visibleMaterials=displayedNeeds.filter(r=>matchesDispatchContext(materialSearchContext(r),materialTags,materialQuery));
 const balanceFor=(id:string)=>balanceReady?balance?.rows[id]??null:null;
 const pendingReceiptProducts=needRows.filter(r=>{const b=balanceFor(r.material_id);return b&&b.incoming>b.draftIncoming}).length;
 const draftProducts=needRows.filter(r=>(balanceFor(r.material_id)?.draftIncoming??0)>0).length;
 const campaignPages=Math.max(1,Math.ceil(campaignMatches.length/10)),cp=Math.min(campaignPage,campaignPages-1),materialPages=Math.max(1,Math.ceil(visibleMaterials.length/10)),mp=Math.min(materialPage,materialPages-1);
 const openCampaign=(id:string)=>{setCampaignId(id);setOnlyPending(false);setBatchDocuments([]);clearNeedSelection();setBalance(null);setBalanceError("");setMaterialQuery("");setMaterialTags([]);setMaterialPage(0);setExpanded("")};
 const selectedSupplier=suppliers.find(x=>x.id===supplierId);
 const freeNet=freeLines.reduce((sum,l)=>sum+(Number(l.qty)||0)*(Number(l.unit_net_price)||0),0);
 const quotes=orders.filter(isQuote),purchaseOrders=orders.filter(o=>!isQuote(o));
 const selectedQuote=quotes.find(o=>o.id===selectedDocumentId)||null;

 if(selectedQuote){
  return <section className="panel procurement procurementDocumentPage">
   <div className="procureHead"><div><OperationalBack depth={2}><button type="button" className="simpleBack" onClick={()=>{setSelectedDocumentId("");setMessage("")}}>← Documentos</button></OperationalBack><p className="eyebrow">COTIZACIÓN</p><h2>{selectedQuote.order_number||"Cotización"}</h2><p>{suppliers.find(s=>s.id===selectedQuote.supplier_id)?.legal_name||"Proveedor"} · {selectedQuote.status}</p></div><strong>{money(selectedQuote.total_net)}</strong></div>
   {message&&<div className="nextBar" role="status"><b>{message}</b></div>}
   {!/convertid|anulad|cancelad/i.test(selectedQuote.status)?<><div className="quoteLines" role="region" aria-label="Líneas de cotización" tabIndex={0} style={{maxHeight:"min(55dvh,570px)",overflow:"auto",overscrollBehavior:"contain"}}>{selectedQuote.purchase_order_lines.map(l=><div className="quoteLine" key={l.id}><span><b>{l.description||materials.find(m=>m.id===l.material_id)?.name||"Producto"}</b><small>{l.line_type||"Material"} · {l.unit||"UN"}</small></span><label>Cant.<input type="number" min=".01" step="any" value={quoteValue(l,"qty")} onChange={e=>editQuote(l,"qty",e.target.value)}/></label><label>Neto<input type="number" min="0" step="any" value={quoteValue(l,"price")} onChange={e=>editQuote(l,"price",e.target.value)}/></label><label>Código<input value={quoteValue(l,"code")} onChange={e=>editQuote(l,"code",e.target.value)}/></label></div>)}</div><div className="stickyAction"><span>{selectedQuote.payment_terms||"Condición de pago pendiente"}{selectedQuote.delivery_terms?" · "+selectedQuote.delivery_terms:""}</span><button disabled={saving} type="button" className="secondary" onClick={()=>saveQuote(selectedQuote)}>Guardar respuesta</button><button disabled={saving} type="button" onClick={()=>convertQuote(selectedQuote)}>Convertir a OC →</button></div></>:<div className="empty compactEmpty"><b>{selectedQuote.status}</b><span>Esta cotización ya no admite cambios.</span></div>}
  </section>;
 }

 return <section className="panel procurement">
  <div className="procureHead">
   <div>{(!dedicated||view!=="need")&&<h2>{view==="need"?"Consolidado por campaña":view==="new"?"Compra directa":"Cotizaciones y órdenes de compra"}</h2>}{view!=="need"&&<p>{view==="new"?"Compra independiente":"Cotizaciones y órdenes de compra"}</p>}</div>
   {!dedicated&&<nav className="compactTabs"><button className={view==="need"?"active":""} onClick={()=>setView("need")}>Necesidades ({activeNeeds.length})</button><button className={view==="new"?"active":""} onClick={()=>setView("new")}>Cotizar / comprar</button><button className={view==="documents"?"active":""} onClick={()=>setView("documents")}>Documentos ({orders.length})</button></nav>}
  </div>
  {message&&<div className="nextBar" role="status"><b>{message}</b></div>}
  {next&&<div className="nextBar nextAction"><span><small>Siguiente acción</small><b>{next.number}</b></span>{next.kind==="quote"?<button type="button" onClick={()=>{if(dedicated){router.push("/?vista=compras&cotizacion="+encodeURIComponent(next.id));return}setView("documents");setSelectedDocumentId(next.id)}}>Registrar respuesta / convertir</button>:<a className="btn" href={"/?vista=recepcion&oc="+encodeURIComponent(next.id)}>Registrar factura y recepción →</a>}<button className="ghostBtn" type="button" onClick={()=>setNext(null)}>Después</button></div>}

  {view==="need"&&<div className="supplyWorkspace">
   {batchDocuments.length>0&&<section className="supplyStatus" aria-label="Documentos generados por proveedor" style={{display:"grid",gap:6}}>
    <b>Documentos generados por proveedor</b>
    <small>Generar no envía correos. Abre cada orden para revisar el documento y sus opciones de envío.</small>
    {batchDocuments.map(doc=><div key={doc.id}><b>{doc.supplier}</b>{" · "}{doc.kind==="Orden de compra"?<a href={"/ordenes-compra/"+doc.id}>Ver orden {doc.order_number}</a>:<a href={"/?vista=compras&cotizacion="+encodeURIComponent(doc.id)}>Ver cotización {doc.order_number}</a>}</div>)}
   </section>}
   {!campaignId?<>
    <div className="supplyMetrics"><div><small>Campañas con requerimientos</small><b>{campaignOptions.length}</b></div><div><small>Cotizaciones abiertas</small><b>{loading?"—":quotes.filter(o=>!isClosed(o)).length}</b></div><div><small>OC pendientes</small><b>{loading?"—":purchaseOrders.filter(o=>!isClosed(o)).length}</b></div></div>
    <DispatchContextSearch records={campaignOptions.flatMap(campaignContexts)} tags={clientTags} query={campaignQuery} onTags={v=>{setClientTags(v);setCampaignPage(0)}} onQuery={v=>{setCampaignQuery(v);setCampaignPage(0)}} placeholder="Campaña o cliente"/>
    <div className="supplyList">{campaignMatches.slice(cp*10,(cp+1)*10).map(c=><button type="button" className="supplyCampaignRow" key={c.id} onClick={()=>openCampaign(c.id)}><span><b>{c.name}</b><small>{c.client} · {c.sites.size} instalaciones confirmadas</small></span><span><small>Necesidad proyectada</small><b>{money(c.net)}</b></span><span>Abrir →</span></button>)}{!campaignMatches.length&&<p className="supplyEmpty">{campaignOptions.length?"Sin campañas coincidentes.":"Sin necesidades confirmadas. Genera un requerimiento desde Planificación."}</p>}</div>
    <div className="supplyPager"><small>{campaignMatches.length} campañas · {cp+1}/{campaignPages}</small><button type="button" disabled={cp===0} onClick={()=>setCampaignPage(cp-1)}>Anterior</button><button type="button" disabled={cp+1>=campaignPages} onClick={()=>setCampaignPage(cp+1)}>Siguiente</button></div>
   </>:<>
    <header className="supplySelection"><div><h2>{currentCampaign?.name||"Campaña seleccionada"}</h2><small>Toda la campaña{currentCampaign?" · "+currentCampaign.sites.size+" instalaciones con requerimiento confirmado · "+currentCampaign.client:" · Sin requerimientos confirmados"}</small></div><OperationalBack depth={2}><button type="button" className="supplySecondary" disabled={saving} onClick={()=>openCampaign("")}>← Campañas</button></OperationalBack></header>
    <div className="supplyMetrics"><div><small>Productos requeridos</small><b>{needRows.length}</b></div><div><small>Productos por comprar</small><b>{balanceReady?pendingRows.length:"—"}</b></div><div><small>Productos con OC por recibir</small><b>{balanceReady?pendingReceiptProducts:"—"}</b>{draftProducts>0&&<small>{draftProducts} con OC en borrador</small>}</div><div><small>Compra neta estimada</small><b>{balanceReady?money(pendingNet):"—"}</b></div></div>
    <div className="supplyStatus" role="status"><span>{balanceLoading?"Consultando stock y compromisos…":balanceError?balanceError:balanceReady?(needRows.length&&!pendingRows.length&&draftProducts&&!pendingReceiptProducts?"Sin compras nuevas pendientes. Hay OC en borrador; todavía no cuentan como stock.":"Stock libre, OC emitidas y borradores se muestran por separado."):"Preparando consulta de existencias…"}</span><button type="button" className="supplySecondary" disabled={balanceLoading||saving} onClick={()=>{clearNeedSelection();setBalanceVersion(v=>v+1)}}>Actualizar</button></div>
    <div className="supplyToolbar"><button type="button" className="supplySecondary" aria-pressed={onlyPending} onClick={()=>{setOnlyPending(x=>!x);setMaterialTags([]);setMaterialPage(0);setExpanded("")}}>Solo por comprar</button><DispatchContextSearch records={displayedNeeds.map(materialSearchContext)} tags={materialTags} query={materialQuery} onTags={v=>{setMaterialTags(v);setMaterialPage(0)}} onQuery={v=>{setMaterialQuery(v);setMaterialPage(0)}} placeholder="Producto, familia o presentación"/><button type="button" className="supplySecondary" disabled={saving||!balanceReady||!pendingRows.length} onClick={usePending}>Seleccionar todos los pendientes</button></div>
    <div className="supplyList" aria-label="Necesidades de abastecimiento">
     <div className="supplyNeedHead"><span>Producto</span><span>Necesidad</span><span>Guías / stock / OC</span><span>Comprar</span><span>Acción</span></div>
     {visibleMaterials.slice(mp*10,(mp+1)*10).map(r=>{const chosen=balanceReady&&r.pending>0&&Number(selectedQty[r.material_id]||0)>0,open=balanceReady&&r.pending>0&&expanded===r.material_id;const rowBalance=balanceFor(r.material_id),state=supplyDisplayState(rowBalance);return <article key={r.material_id} className="supplyNeedItem"><div className="supplyNeedRow"><span className="supplyProduct"><b>{r.name}</b>{state&&<small><strong>{state}</strong></small>}<small>{[r.family,r.presentation,r.unit].filter(Boolean).join(" · ")}</small>{<small>{chosen?`${selectedQty[r.material_id]} solicitadas · `:""}{suppliers.find(s=>s.id===supplierFor(r.material_id))?.legal_name||"Sin proveedor primario"}</small>}</span><span><small className="supplyMobileLabel">Necesidad</small><b>{r.required}</b></span><span className="supplyCoverage"><small>Guías: {r.covered??"—"} · Stock libre: {r.available??"—"} · OC por recibir: {rowBalance?Math.max(0,rowBalance.incoming-rowBalance.draftIncoming):"—"}{rowBalance&&rowBalance.draftIncoming>0?" · OC en borrador: "+rowBalance.draftIncoming:""}</small></span><span><small className="supplyMobileLabel">Comprar</small><b>{balanceReady?r.pending:"—"}</b></span><div className="supplyRowActions"><label className="supplyCheck"><input type="checkbox" aria-label={"Seleccionar "+r.name} disabled={saving||!balanceReady||r.pending<=0} checked={chosen} onChange={e=>{setSelectedQty(x=>({...x,[r.material_id]:e.target.checked?r.pending:0}));if(e.target.checked){setSelectedPrice(x=>({...x,[r.material_id]:x[r.material_id]??r.price}));setExpanded(r.material_id)}}}/> <span>Elegir</span></label><button type="button" className="supplySecondary" aria-expanded={open} disabled={saving||!balanceReady||r.pending<=0} onClick={()=>setExpanded(open?"":r.material_id)}>{open?"Cerrar":"Editar"}</button></div></div>
     {open&&<div className="supplyEdit"><label>Cantidad a comprar<input aria-label={"Cantidad "+r.name} type="number" min="0" max={r.pending} step="any" disabled={saving} value={selectedQty[r.material_id]??0} onChange={e=>setSelectedQty(x=>({...x,[r.material_id]:Math.max(0,Math.min(r.pending,Number(e.target.value)||0))}))}/></label><label>Proveedor<select aria-label={"Proveedor "+r.name} disabled={saving} value={supplierFor(r.material_id)||""} onChange={e=>setSupplierByMaterial(x=>({...x,[r.material_id]:e.target.value}))}><option value="">Seleccionar proveedor</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.legal_name}</option>)}</select></label><label>Precio neto unitario<input aria-label={"Precio "+r.name} type="number" min="0" step="any" disabled={saving} value={selectedPrice[r.material_id]??r.price} onChange={e=>setSelectedPrice(x=>({...x,[r.material_id]:Math.max(0,Number(e.target.value)||0)}))}/></label><span><small>Neto línea</small><b>{money(Number(selectedQty[r.material_id]||0)*(selectedPrice[r.material_id]??r.price))}</b></span></div>}
     </article>})}{!visibleMaterials.length&&<p className="supplyEmpty">{onlyPending&&!balanceReady?"Esperando verificación de existencias.":displayedNeeds.length?"Sin productos coincidentes.":onlyPending?"No hay productos pendientes de compra.":"No hay requerimientos confirmados para esta campaña."}</p>}
    </div>
    <div className="supplyPager"><small>{visibleMaterials.length} productos · {mp+1}/{materialPages}</small><button type="button" disabled={mp===0} onClick={()=>{setMaterialPage(mp-1);setExpanded("")}}>Anterior</button><button type="button" disabled={mp+1>=materialPages} onClick={()=>{setMaterialPage(mp+1);setExpanded("")}}>Siguiente</button></div>
    {selectedRows.length>0&&<div className="supplyToolbar supplyDocumentControls"><label>Asignar proveedor a seleccionados<select disabled={saving} value="" onChange={e=>{const id=e.target.value;if(!id)return;setSupplierByMaterial(current=>{const next={...current};for(const row of selectedRows)next[row.material_id]=id;return next})}}><option value="">Seleccionar proveedor</option>{suppliers.map(s=><option value={s.id} key={s.id}>{s.legal_name}</option>)}</select></label><label>Documento<select disabled={saving} value={documentKind} onChange={e=>setDocumentKind(e.target.value as any)}><option>Cotización</option><option>Orden de compra</option></select></label><button type="button" className="supplySecondary" disabled={saving} onClick={clearNeedSelection}>Limpiar selección</button></div>}
    {bySupplier.size>0&&<details className="supplyStatus"><summary>Ver agrupación por proveedor ({bySupplier.size})</summary><ul>{[...bySupplier].map(([id,group])=><li key={id}><b>{suppliers.find(s=>s.id===id)?.legal_name||"Proveedor"}</b>{" · "}{group.lines} {group.lines===1?"línea":"líneas"}{" · "}{money(group.net)} neto</li>)}</ul></details>}
     <footer className="supplyFooter"><span><b>{selectedRows.length} productos · {new Set(selectedRows.map(r=>supplierFor(r.material_id)).filter(Boolean)).size} proveedores · {money(selectedNet)} neto</b><small>{selectedRows.filter(r=>!supplierFor(r.material_id)).length} sin proveedor</small></span><button type="button" disabled={saving||loading||!balanceReady||!selectedRows.length||selectedRows.some(r=>!supplierFor(r.material_id))} onClick={createFromNeed}>{saving?"Guardando…":documentKind==="Cotización"?"Solicitar cotización":"Generar orden de compra"}</button></footer>
   </>}
  </div>}

  {view==="new"&&<div className="procureSection">
   <div className="compactFields">
    <label>Documento<select value={documentKind} onChange={e=>setDocumentKind(e.target.value as any)}><option>Cotización</option><option>Orden de compra</option></select></label>
    <label className="grow2">Proveedor<select value={supplierId} onChange={e=>chooseSupplier(e.target.value)}><option value="">Seleccionar proveedor</option>{suppliers.map(s=><option value={s.id} key={s.id}>{s.legal_name}{s.rut?" · "+s.rut:""}</option>)}</select></label>
    <label>Pago<input value={paymentTerms} onChange={e=>setPaymentTerms(e.target.value)} placeholder="30 días"/></label>
    <label>Entrega<input value={deliveryTerms} onChange={e=>setDeliveryTerms(e.target.value)} placeholder="Entrega inmediata"/></label>
   </div>
   <div className="lineEditor" role="region" aria-label="Conceptos de compra" tabIndex={0} style={{maxHeight:"min(48dvh,500px)",overflow:"auto",overscrollBehavior:"contain"}}>
    <div className="lineEditorHead"><b>Conceptos</b><button type="button" onClick={()=>setFreeLines(x=>[...x,emptyLine()])}>+ Agregar</button></div>
    {freeLines.map((l,i)=><div className="purchaseLine" key={i}>
      <select aria-label="Tipo" value={l.line_type} onChange={e=>changeFreeType(i,e.target.value as FreeLine["line_type"])}><option value="Material">Maestro</option><option value="Producto nuevo">Producto nuevo</option><option value="Servicio">Servicio</option></select>
      {l.line_type==="Material"?<select className="lineDescription" value={l.material_id} onChange={e=>chooseMaterial(i,e.target.value)}><option value="">Buscar / seleccionar producto</option>{materials.map(m=><option key={m.id} value={m.id}>{m.name}{m.presentation?" · "+m.presentation:""}</option>)}</select>:<input className="lineDescription" value={l.description} onChange={e=>updateFree(i,{description:e.target.value})} placeholder={l.line_type==="Producto nuevo"?"Descripción del producto a cotizar":"Descripción del servicio"}/>}
      <input className="lineCode" value={l.supplier_code} onChange={e=>updateFree(i,{supplier_code:e.target.value})} placeholder="Código"/>
      <input className="lineQty" type="number" min=".01" step="any" value={l.qty} onChange={e=>updateFree(i,{qty:Number(e.target.value)})} aria-label="Cantidad"/>
      <input className="lineUnit" value={l.unit} readOnly={l.line_type==="Material"} onChange={e=>updateFree(i,{unit:e.target.value})} aria-label="Unidad"/>
      <input className="linePrice" type="number" min="0" step="any" value={l.unit_net_price} onChange={e=>updateFree(i,{unit_net_price:Number(e.target.value)})} aria-label="Precio neto"/>
      <b className="lineTotal">{money(l.qty*l.unit_net_price)}</b>
      <button type="button" className="removeBtn" aria-label="Quitar línea" onClick={()=>setFreeLines(x=>x.length===1?[emptyLine()]:x.filter((_,ix)=>ix!==i))}>×</button>
    </div>)}
   </div>
   <div className="compactFields">
    <label className="grow2">Condiciones<textarea rows={2} value={conditions} onChange={e=>setConditions(e.target.value)}/></label>
    <label className="grow2">Observaciones<textarea rows={2} value={observations} onChange={e=>setObservations(e.target.value)}/></label>
   </div>
   <div className="stickyAction"><span><b>Neto {money(freeNet)}</b> · Total aprox. {money(freeNet*1.19)}</span><button type="button" disabled={saving||!supplierId} onClick={createFree}>{saving?"Guardando…":documentKind==="Cotización"?"Crear solicitud de cotización":"Crear orden de compra"}</button></div>
  </div>}

  {view==="documents"&&<div className="procureSection">
   {loading?<div className="empty compactEmpty"><b>Cargando documentos…</b></div>:<>
    <nav className="compactTabs" aria-label="Tipo de documento" style={{marginBottom:16}}><button type="button" className={documentTab==="orders"?"active":""} aria-pressed={documentTab==="orders"} onClick={()=>setDocumentTab("orders")}>Órdenes de compra ({purchaseOrders.length})</button><button type="button" className={documentTab==="quotes"?"active":""} aria-pressed={documentTab==="quotes"} onClick={()=>setDocumentTab("quotes")}>Cotizaciones ({quotes.length})</button></nav>
    {documentTab==="quotes"&&<div className="documentGroup purchaseDocumentList" role="region" aria-label="Cotizaciones" tabIndex={0} ><h3>Cotizaciones <span>{quotes.length}</span></h3>{quotes.length?quotes.map(o=><article className="procDocument compactDoc purchaseCompactOrder" key={o.id}><header><span><b>{o.order_number||"Cotización"}</b><small>{suppliers.find(s=>s.id===o.supplier_id)?.legal_name||"Proveedor"} · {o.status} · {o.purchase_order_lines.length} conceptos</small></span><strong>{money(o.total_net)}</strong></header><footer><button type="button" onClick={()=>setSelectedDocumentId(o.id)}>Abrir cotización →</button><small>{o.payment_terms||"Condición de pago pendiente"}{o.delivery_terms?" · "+o.delivery_terms:""}</small></footer></article>):<div className="empty compactEmpty"><b>Sin cotizaciones</b></div>}</div>}
    {documentTab==="orders"&&<div className="documentGroup" role="region" aria-label="Órdenes de compra" tabIndex={0} ><h3>Órdenes de compra <span>{purchaseOrders.length}</span></h3>{purchaseOrders.length?purchaseOrders.map(o=><article className="procDocument compactDoc purchaseCompactOrder" key={o.id}><header><span><b>{o.order_number||"OC"}</b><small>{suppliers.find(s=>s.id===o.supplier_id)?.legal_name||"Proveedor"} · {o.status}</small></span><strong>{money(o.total_net)}</strong></header><footer><a className="btn" href={"/ordenes-compra/"+o.id}>Ver documento</a>{!isClosed(o)&&<a className="btn" href={"/?vista=recepcion&oc="+encodeURIComponent(o.id)}>Factura / recepción →</a>}</footer></article>):<div className="empty compactEmpty"><b>Sin órdenes de compra</b></div>}</div>}
   </>}
  </div>}
 </section>;
}
