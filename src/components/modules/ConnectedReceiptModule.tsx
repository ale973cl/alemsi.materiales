"use client";
import ReceiptOriginalUpload from "./ReceiptOriginalUpload";
import {OperationalBack} from "@/components/OperationalBack";
import DispatchContextSearch from "./DispatchContextSearch";
import {contextTag,matchesDispatchContext,type DispatchTag,type DispatchContextRecord} from "@/lib/dispatch-search";
import {useEffect,useMemo,useRef,useState} from "react";
import {closePurchaseOrderReceipt,registerPurchaseOrderReceipt} from "@/app/receipt-actions";
import {reconcilePurchaseDocument} from "@/app/finance-purchase-actions";
import {isCancelledPurchaseOrder,isClosedPurchaseOrder} from "@/lib/purchase-order-balance";
import ReceiptUncataloguedMaterials from "./ReceiptUncataloguedMaterials";
import ReceiptNoOcPanel from "./ReceiptNoOcPanel";
import InvoiceReader,{type ExtractedInvoice} from "./InvoiceReader";
import ReceiptMethodChoice from "./ReceiptMethodChoice";
import ReceiptPaymentFields from "./ReceiptPaymentFields";
import {paymentDueDate,editReceiptNet,editReceiptVat,emptyReceiptAmountDraft,type ReceiptAmountDraft,type ReceiptMethod} from "@/lib/receipt-method";
import {normalizeBusinessCenterRut} from "@/lib/business-centers";
import {checkReceiptOrderBuyer,type ReceiptOrderBuyerContext} from "@/lib/receipt-order-buyer";
import {canRegisterReceiptWithOrder} from "@/lib/receipt-transactions";
import {receiptDocumentCheck} from "@/lib/receipt-document-check";
import {canViewReceiptBudget,type ReceiptBudgetContext} from "@/lib/receipt-budget-context";
import {receiptReadLocks,receiptLineLocks} from "@/lib/receipt-read-locks";
import {invoiceUnitNet,matchInvoiceLine,invoiceReadUnitNet,invoiceMoneyInput,parseInvoiceMoneyInput,resolveInvoiceHeaderAmounts} from "@/lib/invoice-reconciliation";
type Line={id:string;line_type?:string|null;material_id:string|null;description?:string|null;unit?:string|null;supplier_code?:string|null;ordered_qty:number;unit_net_price:number;already_received:number;pending_qty:number;materials?:{name?:string|null;presentation?:string|null;unit?:string|null;supplier_code?:string|null}|null};
type Order={id:string;order_number?:string|null;created_at?:string|null;status:string;total_net:number;payment_terms?:string|null;order_type?:string|null;suppliers?:{legal_name?:string|null;rut?:string|null}|null;purchase_order_lines:Line[]};
type ExtraLine={description:string;target:string;received_qty:number;actual_unit_net:number};
type Receipt={id:string;purchase_order_reference?:string|null;movement_code?:string|null;issuer_rut?:string|null;has_document?:boolean;can_attach_document?:boolean;supplier_id?:string|null;commercial?:{payment_condition?:string;payment_days?:number;payment_due?:string;payment_status?:string;observation?:string}|null;purchase_order_id?:string|null;status:string;received_at?:string|null;shipping_condition?:string|null;freight_net?:number|null;document_type?:string|null;document_folio?:string|null;document_date?:string|null;document_net?:number|null;document_total?:number|null;reconciliation_status?:string|null;inventory_posted?:boolean|null;receipt_lines?:{purchase_order_line_id?:string|null;material_id?:string|null;received_qty?:number|null;actual_unit_net?:number|null;line_net?:number|null}[]};
const money=(n:number)=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(n||0);
const orderCreated=(value?:string|null)=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat("es-CL",{dateStyle:"short",timeStyle:"short",timeZone:"America/Santiago"}).format(new Date(value)):"Fecha no registrada";
const norm=(v?:string|null)=>(v||"").toLocaleLowerCase("es-CL").trim();
const rut=(v?:string|null)=>(v||"").toUpperCase().replace(/[^0-9K]/g,"");
export default function ConnectedReceiptModule({role,resetRequest=0}:{role:string;resetRequest?:number}){
 const [receiptMode,setReceiptMode]=useState<"oc"|"sin-oc"|"recibidas">("oc"),[suppliers,setSuppliers]=useState<{id:string;legal_name:string;rut?:string|null}[]>([]),[materials,setMaterials]=useState<{id:string;name:string;unit?:string|null;presentation?:string|null}[]>([]),[invoiceFile,setInvoiceFile]=useState<File|null>(null);
 const [orders,setOrders]=useState<Order[]>([]),[receipts,setReceipts]=useState<Receipt[]>([]),[selectedId,setSelectedId]=useState(""),[orderSearch,setOrderSearch]=useState(""),[historySearch,setHistorySearch]=useState(""),[orderTags,setOrderTags]=useState<DispatchTag[]>([]),[historyTags,setHistoryTags]=useState<DispatchTag[]>([]);
 const [qty,setQty]=useState<Record<string,number>>({}),[prices,setPrices]=useState<Record<string,number>>({});
 const [documentType,setDocumentType]=useState("Factura"),[documentFolio,setDocumentFolio]=useState(""),[documentDate,setDocumentDate]=useState(""),[documentNet,setDocumentNet]=useState(0),[documentVat,setDocumentVat]=useState(0),[documentTotal,setDocumentTotal]=useState(0);
 const [amountDraft,setAmountDraft]=useState<ReceiptAmountDraft>(emptyReceiptAmountDraft);
 const syncManualAmounts=(draft:ReceiptAmountDraft)=>{
  setAmountDraft(draft);setDocumentNet(Number(draft.net));setDocumentVat(Number(draft.vat));setDocumentTotal(Number(draft.total));
 };
 const setManualNet=(raw:string,isInvoice=documentType==="Factura")=>syncManualAmounts(editReceiptNet(amountDraft,raw,isInvoice));
 const setManualVat=(raw:string)=>syncManualAmounts(editReceiptVat(amountDraft,raw));
 const [shipping,setShipping]=useState("Incluido"),[freight,setFreight]=useState(0),[observation,setObservation]=useState(""),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
 const [expandedReceipt,setExpandedReceipt]=useState<string>("");
 const [geminiLines,setGeminiLines]=useState<ExtractedInvoice["lines"]>([]);
 const [readLocks,setReadLocks]=useState<ReturnType<typeof receiptReadLocks>|null>(null);
 const [lineLocks,setLineLocks]=useState<Record<string,ReturnType<typeof receiptLineLocks>>>({});
 const [method,setMethod]=useState<ReceiptMethod>(""),[readReady,setReadReady]=useState(false),[payment,setPayment]=useState("Sin confirmar"),[days,setDays]=useState(0),[due,setDue]=useState("");
 const [billingRecipientRut,setBillingRecipientRut]=useState("");
 const [budgetContext,setBudgetContext]=useState<ReceiptBudgetContext|null>(null);
 const [buyerContext,setBuyerContext]=useState<ReceiptOrderBuyerContext|null>(null),[buyerContextError,setBuyerContextError]=useState("");
 const [invoiceRut,setInvoiceRut]=useState(""),[extraLines,setExtraLines]=useState<ExtraLine[]>([]),[pendingDecision,setPendingDecision]=useState<Record<string,string>>({});
 const [keepPurchaseOrderOpen,setKeepPurchaseOrderOpen]=useState(true);
 const [receiptConfirmation,setReceiptConfirmation]=useState<{enabled:boolean;reason:string;mode?:"confirm"|"partial_draft"}>({enabled:false,reason:"Comprobando la conexión autorizada para Recepción…"});
 const [reconcileId,setReconcileId]=useState(""),[reconcileText,setReconcileText]=useState(""),[reconciling,setReconciling]=useState(false);
 const handledReset=useRef(resetRequest);
 useEffect(()=>{if(handledReset.current===resetRequest)return;handledReset.current=resetRequest;if(saving||reconciling)return;setSelectedId("");setExpandedReceipt("");setReconcileId("");setReceiptMode("oc");setOrderSearch("");setMessage("");window.scrollTo({top:0});},[resetRequest,saving,reconciling]);
 const canReceive=canRegisterReceiptWithOrder(role);
 // DECISIONES 2026-12-16: todos reciben sin OC; Bodega carga stock solo de documentos sin OC.
 const [receiptWithoutOrder,setReceiptWithoutOrder]=useState<{enabled:boolean;reason:string}>({enabled:false,reason:"Comprobando la conexión autorizada para Recepción…"});
 const canReceiveWithoutOrder=["Admin Total","Admin","Gerencia","Finanzas","Bodega"].includes(role);
 const canReconcile=["Admin Total","Admin","Gerencia","Finanzas","Bodega"].includes(role);
 const canReconcileReceipt=(r:{purchase_order_id?:string|null})=>canReconcile&&(role!=="Bodega"||!r.purchase_order_id);
 const [ordersLoaded,setOrdersLoaded]=useState(false);
 const load=async()=>{setLoading(true);setOrdersLoaded(false);try{const response=await fetch("/api/receipts/context",{cache:"no-store"});const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error||"No se pudo cargar Recepción");setOrders(body.orders||[]);setOrdersLoaded(true);setReceipts(body.receipts||[]);setSuppliers(body.suppliers||[]);setMaterials(body.materials||[]);setReceiptConfirmation(body.receipt_confirmation||{enabled:false,reason:"No se pudo comprobar que la base de pruebas sea segura para confirmar inventario."});setReceiptWithoutOrder(body.receipt_without_order||{enabled:false,reason:"No se pudo comprobar la recepción sin OC."})}catch(error:any){setMessage(error?.message||"No se pudo cargar Recepción")}finally{setLoading(false)}};
 useEffect(()=>{void load()},[]);
 useEffect(()=>{setBuyerContext(null);setBuyerContextError("");if(!selectedId||!canReceive)return;const controller=new AbortController();fetch("/api/receipts/context?buyer_order_id="+encodeURIComponent(selectedId),{cache:"no-store",signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error||"No se pudo verificar la OC.");if(!controller.signal.aborted)setBuyerContext(data)}).catch(e=>{if(!controller.signal.aborted)setBuyerContextError(e.message||"No se pudo verificar el RUT receptor.");});return()=>controller.abort()},[selectedId,canReceive]);
 // This is a read-only snapshot of delivered value from the existing finance engine; it never blocks receipt.
 useEffect(()=>{setBudgetContext(null);if(!selectedId||!canViewReceiptBudget(role)||!method||(method==="gemini"&&!readReady))return;const controller=new AbortController();fetch("/api/receipts/budget-context?oc="+encodeURIComponent(selectedId),{cache:"no-store",signal:controller.signal}).then(async r=>r.ok?await r.json():{status:"unavailable"}).then(data=>{if(!controller.signal.aborted)setBudgetContext(["linked","unlinked","unavailable"].includes(data?.status)?data:{status:"unavailable"})}).catch(()=>{if(!controller.signal.aborted)setBudgetContext({status:"unavailable"})});return()=>controller.abort()},[selectedId,role,method,readReady]);
 const receivable=useMemo(()=>orders.filter(order=>order.order_type!=="Cotización"&&!isClosedPurchaseOrder(order.status)&&!isCancelledPurchaseOrder(order.status)&&(order.purchase_order_lines||[]).some(line=>line.line_type!=="Servicio"&&Number(line.pending_qty)>0)),[orders]);
 const orderContext=(o:Order):DispatchContextRecord=>({text:[o.order_number,o.suppliers?.legal_name,o.suppliers?.rut,o.status].join(" "),tags:[...contextTag("order",o.id,o.order_number||"OC sin folio"),...contextTag("supplier",o.suppliers?.rut||o.suppliers?.legal_name,o.suppliers?.legal_name,o.suppliers?.rut),...contextTag("status",o.status,o.status)]});
 const matches=receivable.filter(o=>matchesDispatchContext(orderContext(o),orderTags,orderSearch)).slice(0,orderSearch||orderTags.length?30:6);
 const initialOrderHandled=useRef(false);
 useEffect(()=>{
  if(initialOrderHandled.current||loading||!ordersLoaded||!canReceive)return;
  const orderId=new URLSearchParams(window.location.search).get("oc");
  if(!orderId){initialOrderHandled.current=true;return}
  const match=receivable.find(order=>order.id===orderId);
  if(match){setReceiptMode("oc");setSelectedId(match.id);setOrderSearch(match.order_number||"");}
  else {const requested=orders.find(o=>o.id===orderId);if(requested){setMessage(`La OC ${requested.order_number||"seleccionada"} está en estado "${requested.status}" y no admite otra recepción. Revisa su factura en "Facturas recepcionadas" o selecciona una OC abierta de la lista.`);setHistorySearch(requested.order_number||"");}else setMessage("No se encontró la OC del enlace. Selecciona una OC disponible o búscala por proveedor.");}
  initialOrderHandled.current=true;
 },[loading,ordersLoaded,canReceive,orders.length,receivable]);
 const selected=receivable.find(order=>order.id===selectedId)||null;const materialLines=(selected?.purchase_order_lines||[]).filter(line=>line.material_id&&Number(line.pending_qty)>0);
 const documentBlock=selected?receiptDocumentCheck(invoiceRut,selected.suppliers?.rut,documentType,documentFolio,receipts):null;
 const blockText=documentBlock==="wrong-supplier"?"Esta factura no corresponde al proveedor de la OC. Revisa el RUT del emisor o carga el documento correcto.":documentBlock==="missing-supplier"?"El proveedor de la OC no tiene RUT registrado. Corrige el maestro antes de confirmar.":documentBlock==="missing-issuer"?"Confirma el RUT del emisor que aparece en la factura.":documentBlock==="duplicate"?"Esta factura ya está registrada para este RUT, tipo y folio. No se puede volver a ingresar.":documentBlock==="missing-folio"?"Ingresa el folio antes de cotejar las cantidades.":"";
 const receivedForLine=(id:string)=>Number(qty[id]||0)+extraLines.filter(e=>e.target==="oc:"+id).reduce((n,e)=>n+Number(e.received_qty||0),0);
 const receiptContext=(r:Receipt):DispatchContextRecord=>{const o=orders.find(x=>x.id===r.purchase_order_id),supplier=suppliers.find(x=>x.id===r.supplier_id),label=supplier?.legal_name||o?.suppliers?.legal_name;return {text:[r.document_type,r.document_folio,o?.order_number,label,r.reconciliation_status||r.status].join(" "),tags:[...contextTag("invoice",r.id,r.document_folio,r.document_type),...contextTag("order",o?.id,o?.order_number),...contextTag("supplier",supplier?.id||o?.suppliers?.rut||label,label),...contextTag("status",r.reconciliation_status||r.status,r.reconciliation_status||r.status)]}};
 const history=receipts.filter(r=>matchesDispatchContext(receiptContext(r),historyTags,historySearch)).slice(0,100);
 useEffect(()=>{setBillingRecipientRut("");if(!selected){setQty({});setPrices({});return}const q:Record<string,number>={},p:Record<string,number>={};for(const line of materialLines){q[line.id]=0;p[line.id]=Number(line.unit_net_price||0)}setQty(q);setPrices(p);setDocumentType("Factura");setDocumentFolio("");setDocumentDate(new Date().toISOString().slice(0,10));const remainingNet=materialLines.reduce((sum,line)=>sum+Number(line.pending_qty||0)*Number(line.unit_net_price||0),0);setDocumentNet(Math.round(remainingNet));setDocumentVat(Math.round(remainingNet*.19));setDocumentTotal(Math.round(remainingNet*1.19));setInvoiceFile(null);setGeminiLines([]);setInvoiceRut(selected.suppliers?.rut||"");setMethod("");setReadReady(false);setPayment("Sin confirmar");setDays(0);setDue("");setExtraLines([]);setPendingDecision({});setKeepPurchaseOrderOpen(true);setShipping("Incluido");setFreight(0);setObservation("");setMessage("")},[selectedId]);
 const applyGemini=(data:ExtractedInvoice)=>{
  const invoiceLines=data.lines||[];
  const amounts=resolveInvoiceHeaderAmounts(data);
  const locksHeader=receiptReadLocks(data);setReadLocks({...locksHeader,totals:locksHeader.totals&&!amounts.needsReview});setGeminiLines(invoiceLines);setInvoiceRut(data.supplier_rut||"");setBillingRecipientRut(data.recipient_rut||"");setReadReady(true);
  if(data.payment_condition){const p=norm(data.payment_condition);if(p.includes("contado"))setPayment("Contado");else if(p.includes("crédito")||p.includes("credito"))setPayment("Crédito");}if(Number.isInteger(data.payment_days)&&Number(data.payment_days)>=0)setDays(Number(data.payment_days));
  setDocumentFolio(data.folio||"");
  setDocumentDate(receiptReadLocks(data).date?data.date!:"");
  setDocumentNet(amounts.net);
  setDocumentVat(amounts.vat);
  setDocumentTotal(amounts.total);
  if(data.document_type&&["Factura","Boleta","Guía de despacho","Otro"].includes(data.document_type))setDocumentType(data.document_type);

  const nextQty:Record<string,number>=Object.fromEntries(materialLines.map(l=>[l.id,0])),nextPrices={...prices};
  const extras:ExtraLine[]=[];
  const candidates=materialLines.map(line=>({
   id:line.id,
   supplier_code:line.supplier_code||line.materials?.supplier_code||null,
   name:line.materials?.name||line.description||"",
   pending_qty:Number(line.pending_qty||0),
  }));
  const used=new Set<string>();
  const locks:typeof lineLocks={};
  let matched=0,unmatched=0,over=0;
  for(const invoiceLine of invoiceLines){
   const found=matchInvoiceLine(invoiceLine,candidates);
   if(!found.item||used.has(found.item.id)){unmatched++;extras.push({description:invoiceLine.description||"Producto adicional",target:"",received_qty:Number(invoiceLine.quantity||0),actual_unit_net:invoiceReadUnitNet(invoiceLine)});continue}
   const quantity=Number(invoiceLine.quantity||0);
   if(quantity>0){
    if(quantity>found.item.pending_qty)over++;
    nextQty[found.item.id]=quantity;
   }
   nextPrices[found.item.id]=invoiceReadUnitNet(invoiceLine);
   const orderLine=materialLines.find(l=>l.id===found.item!.id)!;
   locks[orderLine.id]=receiptLineLocks(invoiceLine,Number(orderLine.pending_qty),Number(orderLine.unit_net_price));
   used.add(found.item.id);matched++;
  }
  setQty(nextQty);setPrices(nextPrices);setExtraLines(extras);setLineLocks(locks);
  const parts=[`Factura leída: ${matched} línea(s) asociada(s) automáticamente.`];
  if(unmatched)parts.push(`${unmatched} línea(s) requieren asociación manual.`);
  if(amounts.needsReview)parts.push("Revisa los importes del documento: faltan valores o no coinciden con sus líneas. No se sustituyen por cero.");
  if(over)parts.push(`${over} línea(s) superan la cantidad pendiente de la OC; revisa la diferencia.`);
  parts.push("Si falta el precio unitario, se calcula dividiendo el neto de la línea por la cantidad.");
  setMessage(parts.join(" "));
 };
 const closeOrder=async(id:string)=>{if(!window.confirm("¿Cerrar esta OC con las cantidades efectivamente recibidas? Los faltantes quedarán disponibles para una nueva orden."))return;setSaving(true);setMessage("");try{const r=await closePurchaseOrderReceipt(id);setMessage(`OC ${r.status}. Recibido: ${r.totalReceived}. No entregado: ${r.outstanding}.`);await load()}catch(e:any){setMessage(e?.message||"No se pudo cerrar la OC")}finally{setSaving(false)}};
 const reconcileReceipt=async(id:string)=>{if(reconcileText.trim().toUpperCase()!=="CONFIRMAR"){setMessage("Escribe CONFIRMAR para validar el cotejo");return}setReconciling(true);setMessage("");try{const formData=new FormData();formData.set("receipt_id",id);formData.set("confirmation","CONFIRMAR");const r=await reconcilePurchaseDocument(formData);setMessage(`Cotejo ${r.status}. Inventario actualizado.`);setReconcileId("");setReconcileText("");await load()}catch(e:any){setMessage(e?.message||"No se pudo cotejar el documento")}finally{setReconciling(false)}};
 const submit=async()=>{
  if(!selected||saving||!method||(method==="gemini"&&!readReady))return;
  if(documentBlock){setMessage(blockText);return;}
  if(!receiptConfirmation.enabled){setMessage(receiptConfirmation.reason);return;}
  if(documentType==="Factura"&&!normalizeBusinessCenterRut(billingRecipientRut)){setMessage("Confirma el RUT receptor de la factura.");return;}
  if(documentType==="Factura"){const buyerProblem=buyerContextError||checkReceiptOrderBuyer(buyerContext,billingRecipientRut);if(buyerProblem){setMessage(buyerProblem);return;}}
  const lines:{purchase_order_line_id:string|null;material_id:string;received_qty:number;actual_unit_net:number;difference_note?:string}[]=materialLines.map(l=>({purchase_order_line_id:l.id,material_id:String(l.material_id),received_qty:Number(qty[l.id]||0),actual_unit_net:Number(prices[l.id])})).filter(l=>l.received_qty>0);
  for(const e of extraLines){
   if(!e.target){setMessage("Identifica todos los productos de la factura.");return}
   if(!Number.isFinite(e.actual_unit_net)||e.actual_unit_net<0){setMessage("Completa el precio facturado de "+e.description+".");return}
   if(e.target.startsWith("oc:")){
    const source=materialLines.find(l=>l.id===e.target.slice(3));
    if(!source?.material_id){setMessage("Línea de OC inválida.");return}
    const existing=lines.find(l=>l.purchase_order_line_id===source.id);
    if(existing){const total=existing.received_qty+Number(e.received_qty);if(total<=0){setMessage("Cantidad adicional inválida.");return}existing.actual_unit_net=(existing.received_qty*existing.actual_unit_net+Number(e.received_qty)*Number(e.actual_unit_net))/total;existing.received_qty=total;}
    else lines.push({purchase_order_line_id:source.id,material_id:source.material_id,received_qty:Number(e.received_qty),actual_unit_net:Number(e.actual_unit_net)});
   }else{
    const id=e.target.slice(4);if(!materials.some(m=>m.id===id)||lines.some(l=>l.purchase_order_line_id===null&&l.material_id===id)){setMessage("Material adicional inválido o duplicado.");return}
    lines.push({purchase_order_line_id:null,material_id:id,received_qty:Number(e.received_qty),actual_unit_net:Number(e.actual_unit_net),difference_note:"Adicional facturado: "+e.description});
   }
  }
  if(!documentFolio.trim()||!documentDate){setMessage("Ingresa folio y fecha de factura.");return}
  if(!invoiceRut.trim()||rut(invoiceRut)!==rut(selected.suppliers?.rut)){setMessage("El RUT del emisor no corresponde al proveedor de la OC.");return}
  if(!lines.length||lines.some(l=>!Number.isFinite(l.received_qty)||l.received_qty<=0||!Number.isFinite(l.actual_unit_net)||l.actual_unit_net<0)){setMessage("Revisa cantidades y precios facturados.");return}
  if(![documentNet,documentVat,documentTotal].every(v=>Number.isFinite(v)&&v>=0)||Math.abs(documentNet+documentVat-documentTotal)>1){setMessage("Neto + IVA no coincide con total.");return}
  const sum=lines.reduce((n,l)=>n+l.received_qty*l.actual_unit_net,0);
  if(Math.abs(sum-documentNet)>1){setMessage(`Neto de líneas (${money(sum)}) distinto al neto factura (${money(documentNet)}).`);return}
  if(shipping==="Por pagar"&&freight<=0){setMessage("Ingresa flete neto.");return}
  const decisions=materialLines.filter(l=>Number(lines.find(row=>row.purchase_order_line_id===l.id)?.received_qty||0)<Number(l.pending_qty||0)).map(l=>({purchase_order_line_id:l.id,missing_qty:Number(l.pending_qty||0)-Number(lines.find(row=>row.purchase_order_line_id===l.id)?.received_qty||0),decision:pendingDecision[l.id]||"acumular"}));
  const form=new FormData();for(const [k,v] of Object.entries({purchase_order_id:selected.id,supplier_rut:invoiceRut,billing_recipient_rut:billingRecipientRut,lines:JSON.stringify(lines),pending_resolution:JSON.stringify(keepPurchaseOrderOpen?[]:decisions),keep_purchase_order_open:keepPurchaseOrderOpen&&decisions.length?"1":"0",document_type:documentType,document_folio:documentFolio,document_date:documentDate,document_net:String(documentNet),document_vat:String(documentVat),document_total:String(documentTotal),shipping_condition:shipping,freight_net:String(shipping==="Por pagar"?freight:0),payment_condition:payment,payment_days:String(days),payment_due:due||paymentDueDate(documentDate,payment,days)||"",observation}))form.set(k,v);
  setSaving(true);setMessage("");
  try{
   const result=await registerPurchaseOrderReceipt(form);
   if(!result.ok){setMessage(result.error);return;}
   let uploadMessage="";
   if(invoiceFile){const upload=new FormData();upload.set("receipt_id",result.id);upload.set("file",invoiceFile);try{const response=await fetch("/api/receipts/document",{method:"POST",body:upload});const body=await response.json();uploadMessage=response.ok?" Documento de respaldo guardado.":` Archivo original sin guardar: ${body.error||"error"}.`;}catch{uploadMessage=" Archivo original sin guardar."}}
   setMessage((!result.inventory_posted?(("notice" in result&&result.notice)||"Recepción guardada; el stock aún no ingresó. Usa «Cargar stock» en la recepción."):result.alreadyPosted?"Esta recepción ya estaba registrada y no volvió a ingresar inventario. Revisa el saldo en la OC.":`Recepción confirmada, inventario ingresado. Estado ${result.status}, faltante ${result.outstanding}.`+(result.keptOpen?" La OC queda abierta para recibir el saldo con otro folio.":""))+uploadMessage);setSelectedId("");setOrderSearch("");setReceiptMode("oc");await load();
  }catch(error:any){setMessage(error?.message||"No se pudo confirmar la recepción.")}finally{setSaving(false)}
 };

 const focusedReceiptId=reconcileId||expandedReceipt;
 const focusedReceipt=focusedReceiptId?receipts.find(r=>r.id===focusedReceiptId)||null:null;
 const focusedOrder=focusedReceipt?orders.find(o=>o.id===focusedReceipt.purchase_order_id)||null:null;

 if(selected){
  return <section className="panel receiptModule receiptDedicatedPage">
   <div className="receiptDedicatedHead"><div><OperationalBack depth={2}><button type="button" className="simpleBack" onClick={()=>{setSelectedId("");setOrderSearch("");setMessage("")}}>← Órdenes pendientes</button></OperationalBack><h2>Validar factura y confirmar recepción</h2><p>{selected.order_number||"OC sin folio"} · {selected.suppliers?.legal_name||"Proveedor"}</p><small>Creada: {orderCreated(selected.created_at)}</small></div><span className="catalogCount">{selected.status}</span></div>
   <div className="receiptSummary"><span><small>OC</small><b>{selected.order_number||"Sin folio"}</b></span><span><small>Proveedor / RUT</small><b>{selected.suppliers?.legal_name||"Proveedor"}</b><small>{selected.suppliers?.rut||"RUT pendiente"}</small></span><span><small>Estado</small><b>{selected.status}</b></span><span><small>Neto OC</small><b>{money(Number(selected.total_net||0))}</b><small>Pago: {selected.payment_terms||"No informado"}</small></span></div>
   <ReceiptUncataloguedMaterials lines={(selected.purchase_order_lines||[]).filter(line=>line.line_type!=="Servicio"&&!line.material_id&&Number(line.pending_qty)>0)} onDone={load}/>
   <ReceiptMethodChoice method={method} disabled={saving} onChange={m=>{if(method&&!window.confirm("Cambiar modalidad descartará los datos ingresados. ¿Continuar?"))return;setMethod(m);setBillingRecipientRut("");setReadReady(false);setInvoiceFile(null);setGeminiLines([]);setExtraLines([]);setPendingDecision({});setKeepPurchaseOrderOpen(true);setInvoiceRut(m==="manual"?selected.suppliers?.rut||"":"");setQty(Object.fromEntries(materialLines.map(l=>[l.id,0])));setPrices(Object.fromEntries(materialLines.map(l=>[l.id,Number(l.unit_net_price||0)])));setDocumentType("Factura");setDocumentFolio("");setDocumentDate("");setDocumentNet(0);setDocumentVat(0);setDocumentTotal(0);setAmountDraft(emptyReceiptAmountDraft);setPayment("Sin confirmar");setDays(0);setDue("");setMessage("")}}/>
   {method==="gemini"&&<InvoiceReader compact onExtract={applyGemini} onFile={f=>{setInvoiceFile(f);setReadReady(false);setReadLocks(null);setLineLocks({})}}/>}
   {method&&(method==="manual"||readReady)&&<>
   <h3>{method==="manual"?"Ingreso manual contra OC":"Cotejo de factura leída contra OC"}</h3>
   {method==="gemini"&&<p>Los datos conciliados quedan en solo lectura. Revisa las diferencias antes de confirmar.</p>}
   {method&&documentType==="Factura"&&<label>RUT receptor de la factura<input readOnly={method==="gemini"&&Boolean(readLocks?.recipient)&&(buyerContext?.status==="free"||(buyerContext?.status==="expected"&&normalizeBusinessCenterRut(billingRecipientRut)===buyerContext.expected_rut))} value={billingRecipientRut} onChange={e=>setBillingRecipientRut(e.target.value)} placeholder="RUT de quien compra"/>
   {buyerContext?.status==="expected"&&<small>Empresa receptora de esta OC: {buyerContext.center_name} · {buyerContext.expected_rut}</small>}
   {buyerContext?.status==="expected"&&billingRecipientRut&&checkReceiptOrderBuyer(buyerContext,billingRecipientRut)&&<span className="warning" role="alert">{checkReceiptOrderBuyer(buyerContext,billingRecipientRut)} Revisa la factura antes de confirmar.</span>}
   {buyerContext&&(buyerContext.status==="missing"||buyerContext.status==="ambiguous")&&<span className="warning" role="alert">{buyerContext.message}</span>}
   {buyerContextError&&<span className="warning" role="alert">{buyerContextError}</span>}
   {!buyerContext&&!buyerContextError&&<small>Verificando empresa receptora de la OC…</small>}
   </label>}
   {method==="gemini"&&<label>RUT leído del emisor<input readOnly={method==="gemini"&&Boolean(readLocks?.issuer)&&rut(invoiceRut)===rut(selected.suppliers?.rut)} value={invoiceRut} onChange={e=>setInvoiceRut(e.target.value)} placeholder="Confirmar RUT si no fue identificado"/></label>}
   {documentBlock&&<p className="warning" role="alert">{blockText}</p>}
   <div className="receiptDocument"><label>Tipo de documento<select disabled={method==="gemini"&&Boolean(readLocks?.type)} value={documentType} onChange={e=>{const next=e.target.value;setDocumentType(next);if(method==="manual")syncManualAmounts(editReceiptNet(emptyReceiptAmountDraft,amountDraft.net,next==="Factura"));}}><option>Factura</option><option>Boleta</option><option>Guía de despacho</option><option>Otro</option></select></label><label>Folio documento<input readOnly={method==="gemini"&&Boolean(readLocks?.folio)&&documentBlock!=="duplicate"} value={documentFolio} onChange={e=>setDocumentFolio(e.target.value)} placeholder="Folio obligatorio"/></label><label>Fecha documento<input type="date" readOnly={method==="gemini"&&Boolean(readLocks?.date)} value={documentDate} onChange={e=>setDocumentDate(e.target.value)}/></label><label>Neto documento<input type="number" min="0" readOnly={method==="gemini"&&Boolean(readLocks?.totals)} value={method==="manual"?amountDraft.net:invoiceMoneyInput(documentNet)} onChange={e=>method==="manual"?setManualNet(e.target.value):setDocumentNet(parseInvoiceMoneyInput(e.target.value))}/></label><label>IVA<input type="number" min="0" readOnly={method==="gemini"&&Boolean(readLocks?.totals)} value={method==="manual"?amountDraft.vat:invoiceMoneyInput(documentVat)} onChange={e=>method==="manual"?setManualVat(e.target.value):setDocumentVat(parseInvoiceMoneyInput(e.target.value))}/></label><label>Total documento<input type="number" min="0" readOnly={method==="gemini"&&Boolean(readLocks?.totals)} value={method==="manual"?amountDraft.total:invoiceMoneyInput(documentTotal)} onChange={e=>{if(method==="manual")setAmountDraft(current=>({...current,total:e.target.value}));setDocumentTotal(parseInvoiceMoneyInput(e.target.value));}}/></label></div>
   {!documentBlock&&<>
    {!!extraLines.length&&<section className="receiptExtracted"><h4>Productos de factura por asociar</h4>{extraLines.map((e,i)=><div key={i} style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:10}}><label>{e.description}<select value={e.target} onChange={ev=>setExtraLines(old=>old.map((x,n)=>n===i?{...x,target:ev.target.value}:x))}><option value="">Selecciona producto</option><optgroup label="Línea de OC">{materialLines.map(l=><option key={l.id} value={"oc:"+l.id}>{l.materials?.name||l.description}</option>)}</optgroup><optgroup label="Material adicional">{materials.map(m=><option key={m.id} value={"mat:"+m.id}>{m.name}</option>)}</optgroup></select></label><label>Cantidad<input type="number" min="0" step="any" value={e.received_qty} onChange={ev=>setExtraLines(old=>old.map((x,n)=>n===i?{...x,received_qty:Number(ev.target.value)}:x))}/></label><label>Neto unitario<input type="number" min="0" step="any" value={invoiceMoneyInput(e.actual_unit_net)} onChange={ev=>setExtraLines(old=>old.map((x,n)=>n===i?{...x,actual_unit_net:parseInvoiceMoneyInput(ev.target.value)}:x))}/></label></div>)}</section>}
   {canViewReceiptBudget(role)&&<section className="receiptExtracted" aria-label="Control presupuestario informativo"><h4>Presupuesto de campaña (referencia)</h4>{budgetContext?.status==="linked"?<><p>Presupuesto {money(budgetContext.budget)} · Entregas valorizadas {money(budgetContext.used)} · Saldo {money(budgetContext.remaining)}</p>{budgetContext.excess>0&&<p className="warning" role="alert">Presupuesto excedido por {money(budgetContext.excess)} en entregas ya registradas. Informa a Gerencia antes de emitir nuevas guías.</p>}</>:budgetContext?.status==="unlinked"?<p>OC libre sin campaña asociada.</p>:budgetContext?.status==="unavailable"?<p className="warning" role="status">No se pudo verificar el presupuesto asociado. Revisa el control financiero antes de emitir guías.</p>:<p role="status">Comprobando referencia presupuestaria…</p>}<p>Este saldo refleja entregas registradas, no reservas ni el efecto posterior de la factura en el costo ponderado. La recepción real no se bloquea por esta referencia.</p></section>}
   <ReceiptPaymentFields date={documentDate} payment={payment} days={days} due={due} onPayment={setPayment} onDays={setDays} onDue={setDue}/>
   {method==="manual"&&<button type="button" onClick={()=>{const pending=materialLines.filter(l=>Number(l.pending_qty)>0);setQty(Object.fromEntries(pending.map(l=>[l.id,Number(l.pending_qty)])));setMessage(pending.length?`Cantidades de ${pending.length} línea(s) cargadas en «Ingreso ahora». La recepción aún no se ha confirmado.`:"No hay cantidades pendientes en esta orden.")}}>Recibir todas las cantidades pendientes</button>}
   <div className="receiptTable"><div className="receiptRow receiptHeader"><span>Material</span><span>Pedido</span><span>Recibido</span><span>Pendiente</span><span>Ingreso ahora</span><span>Valor neto unit.</span></div>{materialLines.map(line=>{const name=line.materials?.name||line.description||"Material";return <div className="receiptRow" key={line.id}><span><b>{name}</b><small>{line.materials?.presentation||line.materials?.unit||line.unit||""}</small></span><span>{Number(line.ordered_qty||0)}</span><span>{Number(line.already_received||0)}</span><span><b>{Number(line.pending_qty||0)}</b></span><span><input type="number" min="0" step="any" readOnly={method==="gemini"&&Boolean(lineLocks[line.id]?.quantity)} value={qty[line.id]||""} placeholder="0" aria-label={"Cantidad a recibir de "+name} onFocus={e=>e.currentTarget.select()} onChange={e=>setQty(current=>({...current,[line.id]:Number(e.target.value)}))}/><small>{receivedForLine(line.id)>Number(line.pending_qty||0)?`Excedente +${receivedForLine(line.id)-Number(line.pending_qty||0)}`:receivedForLine(line.id)<Number(line.pending_qty||0)?`Faltante ${Number(line.pending_qty||0)-receivedForLine(line.id)}`:"Conforme"}</small></span><span><input type="number" min="0" step="any" readOnly={method==="gemini"&&Boolean(lineLocks[line.id]?.price)} value={invoiceMoneyInput(prices[line.id])} placeholder="Neto facturado" aria-label={"Neto unitario de "+name} onFocus={e=>e.currentTarget.select()} onChange={e=>setPrices(current=>({...current,[line.id]:parseInvoiceMoneyInput(e.target.value)}))}/></span></div>})}</div>
   {method==="manual"&&<button type="button" onClick={()=>{const n=Math.round(materialLines.reduce((sum,l)=>sum+Number(qty[l.id]||0)*Number(prices[l.id]||0),0));if(documentType==="Factura")setManualNet(String(n),true);else{setDocumentNet(n);setDocumentVat(0);setDocumentTotal(n);setAmountDraft({net:String(n),vat:"",total:String(n)});}}}>Calcular totales desde cantidades y precios</button>}
   {materialLines.some(l=>receivedForLine(l.id)<Number(l.pending_qty||0))&&<section className="receiptExtracted"><h4>Qué hacer con los faltantes</h4><label style={{display:"block",margin:"8px 0"}}><input type="checkbox" checked={keepPurchaseOrderOpen} onChange={e=>setKeepPurchaseOrderOpen(e.target.checked)}/> Mantener el saldo pendiente en esta misma OC</label>{keepPurchaseOrderOpen?<p>Podrás ingresar otra factura con un folio distinto hasta completar el saldo.</p>:materialLines.filter(l=>receivedForLine(l.id)<Number(l.pending_qty||0)).map(l=><label key={l.id} style={{display:"block",margin:"8px 0"}}>{l.materials?.name||l.description}: faltan {Number(l.pending_qty||0)-receivedForLine(l.id)}<select value={pendingDecision[l.id]||"acumular"} onChange={e=>setPendingDecision(prev=>({...prev,[l.id]:e.target.value}))}><option value="acumular">Acumular próxima compra</option><option value="mismo">Nueva OC mismo proveedor</option><option value="otro">Nueva OC otro proveedor</option></select></label>)}</section>}
   <div className="receiptShipping"><label>Condición de envío<select value={shipping} onChange={e=>{setShipping(e.target.value);if(e.target.value!=="Por pagar")setFreight(0)}}><option>Incluido</option><option>Por pagar</option><option>Retiro</option></select></label><label>Flete neto<input type="number" min="0" step="1" value={freight} disabled={shipping!=="Por pagar"} onChange={e=>setFreight(Number(e.target.value))}/></label><label className="receiptObservation">Observación<textarea rows={3} value={observation} onChange={e=>setObservation(e.target.value)} placeholder="Diferencias, estado de bultos, referencia de transporte, etc."/></label></div>
   {receiptConfirmation.mode==="partial_draft"&&<p className="note">{receiptConfirmation.reason}</p>}{!receiptConfirmation.enabled&&<p className="warning" role="status"><b>Confirmación de inventario deshabilitada.</b> {receiptConfirmation.reason} Puedes seguir revisando las diferencias sin guardar.</p>}
   {message&&<p className="note" role="alert"><b>{message}</b></p>}
   </>}
   <div className="receiptDedicatedActions"><button type="button" className="secondary" disabled={saving} onClick={()=>setSelectedId("")}>Cancelar</button>{!documentBlock&&<button type="button" onClick={submit} disabled={saving||!receiptConfirmation.enabled}>{saving?"Guardando…":receiptConfirmation.mode==="partial_draft"&&role==="Bodega"?"Registrar factura para cotejo":receiptConfirmation.enabled?"Confirmar recepción e ingresar a inventario":"Confirmación no disponible"}</button>}</div></>}
   {method==="gemini"&&!readReady&&<p role="status">Factura pendiente de lectura.</p>}
  </section>;
 }

 if(focusedReceipt){
  return <section className="panel receiptModule receiptDedicatedPage">
   <div className="receiptDedicatedHead"><div><OperationalBack depth={2}><button type="button" className="simpleBack" onClick={()=>{setExpandedReceipt("");setReconcileId("");setReconcileText("");setMessage("")}}>← Recepciones</button></OperationalBack><h2>{focusedReceipt.document_type||"Documento"} {focusedReceipt.document_folio||"sin folio"}</h2><p>{focusedOrder?.order_number||"Sin OC"} · {focusedOrder?.suppliers?.legal_name||suppliers.find(x=>x.id===focusedReceipt.supplier_id)?.legal_name||"Proveedor"}</p></div><span className="catalogCount">{focusedReceipt.reconciliation_status||focusedReceipt.status}</span></div>
   {message&&<p className="note"><b>{message}</b></p>}
   <div className="receiptSummary"><span><small>Fecha</small><b>{focusedReceipt.document_date||"No informada"}</b></span><span><small>Neto</small><b>{money(Number(focusedReceipt.document_net||0))}</b></span><span><small>Total</small><b>{money(Number(focusedReceipt.document_total||0))}</b></span><span><small>Envío</small><b>{focusedReceipt.shipping_condition||"Incluido"}</b></span><span><small>Pago / vencimiento comercial</small><b>{focusedReceipt.commercial?.payment_condition||"Sin confirmar"}</b><small>{focusedReceipt.commercial?.payment_due||"Sin fecha"}</small></span></div>
   <div className="receiptRecordedTable"><table><thead><tr><th>Producto registrado</th><th>Cantidad recibida</th><th>Neto unitario</th><th>Neto línea</th></tr></thead><tbody>{(focusedReceipt.receipt_lines||[]).map((line,index)=>{const poLine=(focusedOrder?.purchase_order_lines||[]).find(item=>item.id===line.purchase_order_line_id);return <tr key={line.purchase_order_line_id||String(index)}><td>{poLine?.materials?.name||poLine?.description||"Producto sin identificación disponible"}</td><td>{Number(line.received_qty||0)}</td><td>{money(Number(line.actual_unit_net||0))}</td><td>{money(Number(line.line_net||0))}</td></tr>})}</tbody></table></div>
   {!(focusedReceipt.receipt_lines||[]).length&&<div className="empty"><b>Sin líneas registradas</b></div>}
   <section className="receiptOriginalDocument" style={{margin:"12px 0",padding:12,border:"1px solid #c9dce4",borderRadius:10}}>
    <h3 style={{margin:"0 0 8px"}}>Factura original de la recepción</h3>
    {focusedReceipt.has_document?<><iframe key={focusedReceipt.id} title={"Factura original "+(focusedReceipt.document_folio||"")} src={"/api/receipts/document?receipt_id="+encodeURIComponent(focusedReceipt.id)} style={{width:"100%",height:380,border:"1px solid #d9e6ee",borderRadius:8,background:"#fff"}}/><div className="receiptDedicatedActions"><a className="btn" href={"/api/receipts/document?receipt_id="+encodeURIComponent(focusedReceipt.id)} target="_blank" rel="noopener noreferrer">Abrir documento original</a></div></>:<ReceiptOriginalUpload key={focusedReceipt.id} receiptId={focusedReceipt.id} enabled={canReceive && focusedReceipt.can_attach_document===true} onSaved={load}/>}
   </section>
   {reconcileId===focusedReceipt.id&&!focusedReceipt.inventory_posted&&canReconcileReceipt(focusedReceipt)&&<div className="receiptReconcilePage"><h3>Cargar stock de esta recepción</h3><p>Revisa el documento y las cantidades. Al confirmar, el stock entra a tu nombre. Si la OC tiene saldo y se eligió mantenerlo, sigue abierta; si no, se cierra.</p><label>Confirmación<input value={reconcileText} onChange={e=>setReconcileText(e.target.value)} placeholder="Escribe CONFIRMAR"/></label><div className="receiptDedicatedActions"><button type="button" className="secondary" disabled={reconciling} onClick={()=>{setReconcileId("");setReconcileText("")}}>Cancelar</button><button type="button" disabled={reconciling||reconcileText.trim().toUpperCase()!=="CONFIRMAR"} onClick={()=>void reconcileReceipt(focusedReceipt.id)}>{reconciling?"Cotejando…":"Confirmar cotejo"}</button></div></div>}
   {expandedReceipt===focusedReceipt.id&&!focusedReceipt.inventory_posted&&canReconcileReceipt(focusedReceipt)&&<div className="receiptDedicatedActions"><button type="button" onClick={()=>{setExpandedReceipt("");setReconcileId(focusedReceipt.id);setReconcileText("")}}>Cargar stock →</button></div>}
  </section>;
 }
 if(receiptMode==="sin-oc"){
  return <section className="panel receiptModule receiptDedicatedPage">
   <div className="receiptDedicatedHead"><div><OperationalBack depth={2}><button type="button" className="simpleBack" onClick={()=>{setReceiptMode("oc");setMessage("")}}>← Recepción con OC</button></OperationalBack><h2>Recepción sin OC</h2><p>Registra una compra excepcional sin orden de compra y deja la justificación trazada.</p></div></div>
   {message&&<p className="note"><b>{message}</b></p>}
   {canReceiveWithoutOrder?<ReceiptNoOcPanel suppliers={suppliers} materials={materials} role={role} receiptConfirmation={receiptWithoutOrder} onDone={async()=>{await load();setReceiptMode("recibidas")}}/>:<p className="note">Sin permisos para recepción.</p>}
  </section>;
 }

 if(receiptMode==="recibidas"){
  return <section className="panel receiptModule receiptDedicatedPage">
   <div className="receiptDedicatedHead"><div><OperationalBack depth={2}><button type="button" className="simpleBack" onClick={()=>setReceiptMode("oc")}>← Recepción</button></OperationalBack><h2>Facturas y compras recepcionadas</h2><p>Recepciones y cotejo de facturas.</p></div><span className="catalogCount">{receipts.length} documentos</span></div>
   {message&&<p className="note"><b>{message}</b></p>}
   <DispatchContextSearch records={receipts.map(receiptContext)} tags={historyTags} query={historySearch} onTags={setHistoryTags} onQuery={setHistorySearch} placeholder="Factura, OC o proveedor"/>
   <div className="receivedInvoiceList">{history.length?history.map(receipt=>{const order=orders.find(o=>o.id===receipt.purchase_order_id),supplierName=order?.suppliers?.legal_name||suppliers.find(x=>x.id===receipt.supplier_id)?.legal_name||"Proveedor";return <article className="receivedInvoiceRow" key={receipt.id}><span><b>{receipt.document_type||"Documento"} {receipt.document_folio||"sin folio"}</b><small>{supplierName}</small></span><span><small>Orden asociada</small><b>{order?.order_number||"Sin OC"}{receipt.purchase_order_reference&&(!order)&&<small>Ref. declarada: {receipt.purchase_order_reference}</small>}</b></span><span><small>Fecha</small><b>{receipt.document_date||"—"}</b></span><span><small>Neto</small><b>{money(Number(receipt.document_net||0))}</b></span><span><small>Estado</small><b>{receipt.reconciliation_status||receipt.status}</b>{receipt.movement_code&&<small>{receipt.movement_code}</small>}</span><div className="receiptActions">{!receipt.inventory_posted&&canReconcileReceipt(receipt)&&<button type="button" onClick={()=>{setReconcileId(receipt.id);setReconcileText("")}}>Cotejar →</button>}{receipt.has_document&&<a className="btn" href={"/api/receipts/document?receipt_id="+receipt.id} target="_blank" rel="noopener noreferrer">Original</a>}<button type="button" onClick={()=>setExpandedReceipt(receipt.id)}>Detalle →</button></div></article>}):<div className="empty"><b>{historySearch?"Sin coincidencias":"Aún no hay documentos recepcionados"}</b></div>}</div>
  </section>;
 }


 return <section className="panel receiptModule">
  <div className="receiptHead"><div><h2>Recepción de materiales</h2></div><span className="catalogCount">{receivable.length} OC con saldo</span></div>
  {!canReceive&&<p className="note"><b>Modo consulta.</b> Tu perfil puede revisar recepciones, pero no registrar ingreso físico.</p>}
  <div className="receiptModeActions"><button data-tour="receipt-orders" type="button" className="active">OC pendientes</button>{canReceiveWithoutOrder&&<button data-tour="receipt-without-order" type="button" onClick={()=>setReceiptMode("sin-oc")}>Recepción sin OC →</button>}<button data-tour="receipt-history" type="button" onClick={()=>setReceiptMode("recibidas")}>Facturas recepcionadas →</button></div>
  {message&&<p className="note"><b>{message}</b></p>}
  {loading?<div className="empty"><b>Cargando recepción…</b></div>:<>
   <div className="receiptSelector">
    {canReceive&&<DispatchContextSearch records={receivable.map(orderContext)} tags={orderTags} query={orderSearch} onTags={setOrderTags} onQuery={setOrderSearch} placeholder="N° de OC, proveedor o estado"/>}
    {canReceive&&<div className="receiptMatches">{matches.length?matches.map(order=><button type="button" key={order.id} onClick={()=>{setSelectedId(order.id);setOrderSearch(order.order_number||"");setMessage("")}}><b>{order.order_number||"OC sin folio"}</b><span>{order.suppliers?.legal_name||"Proveedor"}</span><small>{order.status} · {money(Number(order.total_net||0))} · {orderCreated(order.created_at)}</small><strong>Recibir →</strong></button>):<span className="receiptNoMatch">No existen OC abiertas con materiales pendientes para esa búsqueda.</span>}</div>}
    
   </div>
  </>}
 </section>;
}
