"use client";
import {useEffect,useMemo,useState} from "react";
import InvoiceReader,{type ExtractedInvoice} from "./InvoiceReader";
import ReceiptMethodChoice from "./ReceiptMethodChoice";
import ReceiptPaymentFields from "./ReceiptPaymentFields";
import {normalizeBusinessCenterRut} from "@/lib/business-centers";
import {paymentDueDate,editReceiptNet,editReceiptVat,emptyReceiptAmountDraft,type ReceiptAmountDraft,type ReceiptMethod} from "@/lib/receipt-method";
import {receiptReadLocks,receiptLineLocks} from "@/lib/receipt-read-locks";
import {invoiceUnitNet,matchInvoiceLine,invoiceReadUnitNet,invoiceMoneyInput,parseInvoiceMoneyInput,resolveInvoiceHeaderAmounts} from "@/lib/invoice-reconciliation";
import {createSupplierForReceipt,registerReceiptWithoutOrder} from "@/app/receipt-no-oc-actions";

type Supplier={id:string;legal_name:string;rut?:string|null};
type Material={id:string;name:string;presentation?:string|null;unit?:string|null;supplier_code?:string|null};
type Line={material_id:string;received_qty:number;actual_unit_net:number};
const currency=(n:number)=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(n||0);
const normalizeRut=(s:string)=>s.toUpperCase().replace(/[^0-9K]/g,"");
export default function ReceiptNoOcPanel({suppliers,materials,onDone,role,receiptConfirmation}:{suppliers:Supplier[];materials:Material[];onDone:()=>Promise<void>;role:string;receiptConfirmation:{enabled:boolean;reason:string}}){
 const [localSuppliers,setLocalSuppliers]=useState<Supplier[]>(suppliers),[addingSupplier,setAddingSupplier]=useState(false),[supplierName,setSupplierName]=useState(""),[supplierRut,setSupplierRut]=useState(""),[supplierSaving,setSupplierSaving]=useState(false);
 useEffect(()=>setLocalSuppliers(suppliers),[suppliers]);
 const [billingRecipientRut,setBillingRecipientRut]=useState("");
 const [supplierId,setSupplierId]=useState(""),[invoiceRut,setInvoiceRut]=useState(""),[type,setType]=useState("Factura"),[folio,setFolio]=useState(""),[date,setDate]=useState(""),[net,setNet]=useState(0),[vat,setVat]=useState(0),[total,setTotal]=useState(0);
 const [reason,setReason]=useState(""),[shipping,setShipping]=useState("Incluido"),[freight,setFreight]=useState(0),[notes,setNotes]=useState("");
 const [amountDraft,setAmountDraft]=useState<ReceiptAmountDraft>(emptyReceiptAmountDraft);
 const syncManualAmounts=(draft:ReceiptAmountDraft)=>{setAmountDraft(draft);setNet(Number(draft.net));setVat(Number(draft.vat));setTotal(Number(draft.total));};
 const [ocReference,setOcReference]=useState("");
 const [readLocks,setReadLocks]=useState<ReturnType<typeof receiptReadLocks>|null>(null);
 const [lineLocks,setLineLocks]=useState<ReturnType<typeof receiptLineLocks>[]>([]);
 const [method,setMethod]=useState<ReceiptMethod>(""),[readReady,setReadReady]=useState(false);
 const [payment,setPayment]=useState("Sin confirmar"),[days,setDays]=useState(0),[due,setDue]=useState("");
 const [lines,setLines]=useState<Line[]>([{material_id:"",received_qty:1,actual_unit_net:0}]),[file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
 const supplier=localSuppliers.find(s=>s.id===supplierId);
 const linesNet=useMemo(()=>lines.reduce((sum,l)=>sum+Math.max(0,l.received_qty)*Math.max(0,l.actual_unit_net),0),[lines]);
 const onExtract=(v:ExtractedInvoice)=>{setReadReady(true);setReadLocks({...receiptReadLocks(v),totals:receiptReadLocks(v).totals&&!resolveInvoiceHeaderAmounts(v).needsReview});
  setBillingRecipientRut(v.recipient_rut||"");
  setInvoiceRut(v.supplier_rut||"");const match=v.supplier_rut?localSuppliers.find(s=>normalizeRut(s.rut||"")===normalizeRut(v.supplier_rut||"")):null;setSupplierId(match?.id||"");
  if(v.document_type&&["Factura","Boleta","Guía de despacho","Otro"].includes(v.document_type))setType(v.document_type);
  setFolio(v.folio||"");
  setDate(receiptReadLocks(v).date?v.date!:"");
  const amounts=resolveInvoiceHeaderAmounts(v);setNet(amounts.net);setVat(amounts.vat);setTotal(amounts.total);
  if(v.payment_condition){const p=v.payment_condition.toLocaleLowerCase("es-CL");if(p.includes("contado"))setPayment("Contado");else if(p.includes("crédito")||p.includes("credito"))setPayment("Crédito");}
  if(Number.isInteger(v.payment_days)&&Number(v.payment_days)>=0)setDays(Number(v.payment_days));
  setLines([{material_id:"",received_qty:0,actual_unit_net:0}]);setLineLocks([]);
  if(v.lines?.length){
    const used=new Set<string>();
    const generated=v.lines.map(line=>{
      const found=matchInvoiceLine(line,materials);
      const item=found.item&&!used.has(found.item.id)?found.item:null;
      if(item)used.add(item.id);
      return{material_id:item?.id||"",received_qty:Number(line.quantity||0),actual_unit_net:invoiceReadUnitNet(line)};
    });
    setLines(generated);setLineLocks(v.lines.map((l,i)=>generated[i].material_id?receiptLineLocks(l):{quantity:false,price:false}));
    const matched=generated.filter(line=>line.material_id).length;
    const unmatched=generated.length-matched;
    setStatus(`Factura leída: ${matched} línea(s) vinculada(s) al Maestro. ${unmatched?unmatched+" requieren selección manual. ":""}Neto unitario calculado desde neto de línea ÷ cantidad cuando correspondía.${amounts.needsReview?" Revisa importes faltantes o inconsistentes.":""}`);
  }else setStatus("Factura leída. Revisa los datos antes de registrar.");
 };
 const patch=(index:number,value:Partial<Line>)=>setLines(old=>old.map((l,i)=>i===index?{...l,...value}:l));
 const submit=async()=>{
  setStatus("");
  if(!method||(method==="gemini"&&!readReady))return;
  if(!receiptConfirmation.enabled){setStatus(receiptConfirmation.reason);return}
  if(type==="Factura"&&!normalizeBusinessCenterRut(billingRecipientRut)){setStatus("Confirma el RUT receptor de la factura.");return;}
  if(reason.trim().length<8){setStatus("Ingresa la justificación sin OC (mínimo 8 caracteres).");return}
  if(!supplierId){setStatus("Selecciona un proveedor. Si falta, regístralo primero en el Maestro de Proveedores.");return}
  if(!invoiceRut.trim()||normalizeRut(invoiceRut)!==normalizeRut(supplier?.rut||"")){setStatus("El RUT de la factura debe corresponder al proveedor seleccionado.");return}
  if(lines.some(l=>!l.material_id)||!lines.length){setStatus("Vincula todos los productos recibidos con el Maestro ALEMSI.");return}
  if(![net,vat,total].every(v=>Number.isFinite(v)&&v>=0)||Math.abs(net+vat-total)>1||lines.some(l=>!Number.isFinite(l.actual_unit_net)||l.actual_unit_net<0)){setStatus("Completa los valores facturados y comprueba Neto + IVA = Total.");return}
  if(Math.abs(linesNet-net)>1){setStatus(`Neto de productos (${currency(linesNet)}) distinto del neto documento (${currency(net)}). Revisa cantidades y valores.`);return}
  const fd=new FormData();
  const data:Record<string,string>={supplier_id:supplierId,supplier_rut:invoiceRut,billing_recipient_rut:billingRecipientRut,document_type:type,document_folio:folio,document_date:date,document_net:String(net),document_vat:String(vat),document_total:String(total),shipping_condition:shipping,freight_net:String(freight),no_oc_reason:reason,payment_condition:payment,payment_days:String(days),payment_due:due||paymentDueDate(date,payment,days)||"",observation:notes,lines:JSON.stringify(lines)};
  if(method==="manual"&&ocReference.trim())data.purchase_order_reference=ocReference.trim();
  for(const [k,v] of Object.entries(data))fd.set(k,v);
  setBusy(true);
  try{
   const result=await registerReceiptWithoutOrder(fd);
   if(!result.ok){setStatus(result.error);return}
   let documentMsg=file?"":"No se adjuntó documento original.";
   if(file){const upload=new FormData();upload.set("receipt_id",result.id);upload.set("file",file);try{const response=await fetch("/api/receipts/document",{method:"POST",body:upload});const body=await response.json().catch(()=>({}));documentMsg=response.ok?"Documento de respaldo guardado.":`Documento no guardado: ${body.error||"Error de almacenamiento"}`;}catch{documentMsg="No se pudo cargar el documento original."}}
   setStatus(`${result.alreadyPosted?"Recepción ya registrada":"Recepción confirmada"}: código de movimiento ${result.movementCode||"—"} · documento ${folio}. Inventario actualizado a tu nombre. ${documentMsg}`);
   await onDone();
  }catch(e:any){setStatus(e?.message||"No se pudo registrar la recepción");}
  finally{setBusy(false);}
 };
 return <section className="receiptNoOc" style={{border:"1px solid #c8dce8",borderRadius:12,padding:16,background:"#fff"}}>
  <h3>Recepción sin orden de compra</h3>
  <p>Registra un documento recibido sin OC previa. La compra debe justificarse. Tras validar la factura y recepción física, una sola confirmación ingresa inventario. No registra pagos.</p>
  <ReceiptMethodChoice method={method} disabled={busy} onChange={m=>{if(method&&!window.confirm("Cambiar modalidad descartará los datos ingresados. ¿Continuar?"))return;setMethod(m);setBillingRecipientRut("");setReadReady(false);setFile(null);setSupplierId("");setInvoiceRut("");setType("Factura");setFolio("");setDate("");syncManualAmounts(emptyReceiptAmountDraft);setLines([{material_id:"",received_qty:1,actual_unit_net:0}]);setPayment("Sin confirmar");setDays(0);setDue("");setReason("");setNotes("");setStatus("");setOcReference("");setReadLocks(null);setLineLocks([])}}/>
  {method==="gemini"&&<InvoiceReader compact onExtract={onExtract} onFile={f=>{setFile(f);setReadReady(false);setReadLocks(null);setLineLocks([])}}/>}
  {method&&(method==="manual"||readReady)&&<>
  <h4>{method==="manual"?"Ingreso manual sin OC":"Cotejo de factura leída sin OC"}</h4>
  {method&&type==="Factura"&&<label>RUT receptor de la factura<input readOnly={method==="gemini"&&Boolean(readLocks?.recipient)} value={billingRecipientRut} onChange={e=>setBillingRecipientRut(e.target.value)} placeholder="RUT de quien compra"/></label>}
  <label style={{display:"block",margin:"8px 0"}}>RUT del emisor de la factura<input readOnly={method==="gemini"&&Boolean(readLocks?.issuer)&&Boolean(supplier)&&normalizeRut(invoiceRut)===normalizeRut(supplier?.rut||"")} value={invoiceRut} onChange={e=>setInvoiceRut(e.target.value)} placeholder="RUT obligatorio"/></label>{invoiceRut&&supplier&&normalizeRut(invoiceRut)!==normalizeRut(supplier.rut||"")&&<p className="warning">Factura de proveedor diferente al seleccionado. No se puede confirmar.</p>}
  {["Admin Total","Admin","Gerencia"].includes(role)&&<div style={{margin:"10px 0"}}>
   <button type="button" onClick={()=>setAddingSupplier(v=>!v)}>{addingSupplier?"Cancelar alta proveedor":"+ Registrar proveedor nuevo"}</button>
   {addingSupplier&&<div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"end",padding:12,border:"1px solid #d7e5e9",borderRadius:10,marginTop:8}}>
    <label>Razón social<input value={supplierName} onChange={e=>setSupplierName(e.target.value)}/></label>
    <label>RUT<input value={supplierRut} onChange={e=>setSupplierRut(e.target.value)} placeholder="76.123.456-7"/></label>
    <button type="button" disabled={supplierSaving} onClick={async()=>{setSupplierSaving(true);setStatus("");try{const created=await createSupplierForReceipt(supplierName,supplierRut);setLocalSuppliers(old=>[...old,created]);setSupplierId(created.id);setAddingSupplier(false);setStatus("Proveedor registrado y seleccionado.");}catch(e:any){setStatus(e?.message||"No se pudo registrar proveedor")}finally{setSupplierSaving(false)}}}>{supplierSaving?"Guardando…":"Guardar proveedor"}</button>
   </div>}
  </div>}
  <div className="receiptNoOcGrid">
   <label>Proveedor<select disabled={method==="gemini"&&Boolean(readLocks?.issuer)&&Boolean(supplier)&&normalizeRut(invoiceRut)===normalizeRut(supplier?.rut||"")} value={supplierId} onChange={e=>{setSupplierId(e.target.value);if(method==="manual")setInvoiceRut(localSuppliers.find(s=>s.id===e.target.value)?.rut||"")}}><option value="">Seleccionar proveedor existente</option>{localSuppliers.map(s=><option key={s.id} value={s.id}>{s.legal_name}</option>)}</select></label>
   <label>RUT proveedor<input readOnly value={supplier?.rut||""} placeholder="Se carga desde el proveedor seleccionado"/></label>
   <label>Tipo documento<select disabled={method==="gemini"&&Boolean(readLocks?.type)} value={type} onChange={e=>{const next=e.target.value;setType(next);if(method==="manual")syncManualAmounts(editReceiptNet(emptyReceiptAmountDraft,amountDraft.net,next==="Factura"));}}>{["Factura","Boleta","Guía de despacho","Otro"].map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Folio<input readOnly={method==="gemini"&&Boolean(readLocks?.folio)} value={folio} onChange={e=>setFolio(e.target.value)}/></label>
   <label>Fecha documento<input type="date" readOnly={method==="gemini"&&Boolean(readLocks?.date)} value={date} onChange={e=>setDate(e.target.value)}/></label>
   <label>Neto<input type="number" min="0" readOnly={method==="gemini"&&Boolean(readLocks?.totals)} value={method==="manual"?amountDraft.net:invoiceMoneyInput(net)} onChange={e=>method==="manual"?syncManualAmounts(editReceiptNet(amountDraft,e.target.value,type==="Factura")):setNet(parseInvoiceMoneyInput(e.target.value))}/></label>
   <label>IVA<input type="number" min="0" readOnly={method==="gemini"&&Boolean(readLocks?.totals)} value={method==="manual"?amountDraft.vat:invoiceMoneyInput(vat)} onChange={e=>method==="manual"?syncManualAmounts(editReceiptVat(amountDraft,e.target.value)):setVat(parseInvoiceMoneyInput(e.target.value))}/></label>
   <label>Total<input type="number" min="0" readOnly={method==="gemini"&&Boolean(readLocks?.totals)} value={method==="manual"?amountDraft.total:invoiceMoneyInput(total)} onChange={e=>method==="manual"?syncManualAmounts({...amountDraft,total:e.target.value}):setTotal(parseInvoiceMoneyInput(e.target.value))}/></label>
   <label>Condición flete<select value={shipping} onChange={e=>setShipping(e.target.value)}>{["Incluido","Por pagar","Retiro"].map(x=><option key={x}>{x}</option>)}</select></label>
   {shipping==="Por pagar"&&<label>Flete neto<input type="number" min="0" value={freight} onChange={e=>setFreight(Number(e.target.value))}/></label>}
  </div>
  <ReceiptPaymentFields date={date} payment={payment} days={days} due={due} onPayment={setPayment} onDays={setDays} onDue={setDue}/>
  <h4>Productos efectivamente recibidos</h4>
  <p style={{fontSize:12}}>El sistema vincula automáticamente solo coincidencias seguras por código o nombre. Revisa las líneas no identificadas y cualquier diferencia.</p>
  {lines.map((line,index)=><div key={index} className="receiptNoOcLine">
   <label>Material<select disabled={method==="gemini"&&Boolean(lineLocks[index]?.quantity||lineLocks[index]?.price)} value={line.material_id} onChange={e=>patch(index,{material_id:e.target.value})}><option value="">Seleccionar material</option>{materials.map(m=><option key={m.id} value={m.id}>{m.name} · {m.presentation||m.unit||""}</option>)}</select></label>
   <label>Cantidad<input type="number" min="0" step="any" readOnly={method==="gemini"&&Boolean(lineLocks[index]?.quantity)} value={line.received_qty} onChange={e=>patch(index,{received_qty:Number(e.target.value)})}/></label>
   <label>Neto unitario<input type="number" min="0" step="any" readOnly={method==="gemini"&&Boolean(lineLocks[index]?.price)} value={invoiceMoneyInput(line.actual_unit_net)} onChange={e=>patch(index,{actual_unit_net:parseInvoiceMoneyInput(e.target.value)})}/></label>
   <strong>{currency(line.received_qty*line.actual_unit_net)}</strong>
   <button type="button" disabled={lines.length===1||(method==="gemini"&&Boolean(lineLocks[index]?.quantity||lineLocks[index]?.price))} onClick={()=>{setLines(old=>old.filter((_,i)=>i!==index));setLineLocks(old=>old.filter((_,i)=>i!==index))}}>Quitar</button>
  </div>)}
  <button type="button" onClick={()=>setLines(old=>[...old,{material_id:"",received_qty:1,actual_unit_net:0}])}>+ Agregar producto</button>
  <p><b>Neto productos:</b> {currency(linesNet)}</p>{method==="manual"&&<button type="button" onClick={()=>{const n=Math.round(linesNet);setNet(n);setVat(Math.round(n*.19));setTotal(n+Math.round(n*.19))}}>Calcular totales (IVA 19%)</button>}
  {method==="manual"&&<label className="receiptNoOcFull">Referencia de OC (opcional)<input value={ocReference} maxLength={100} onChange={e=>setOcReference(e.target.value)} placeholder="Número o referencia, si existe"/></label>}
  <label className="receiptNoOcFull">Motivo de compra sin OC<textarea required minLength={8} value={reason} onChange={e=>setReason(e.target.value)} rows={2} placeholder="Justificación obligatoria"/></label>
  <label className="receiptNoOcFull">Observaciones<textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={2}/></label>
  {!receiptConfirmation.enabled&&<p className="warning" role="status">Confirmación deshabilitada: {receiptConfirmation.reason} Puedes revisar el documento y las diferencias sin afectar el inventario.</p>}
  {status&&<p className="note" role="status">{status}</p>}
  <button type="button" disabled={busy||!receiptConfirmation.enabled} onClick={()=>void submit()}>{busy?"Confirmando inventario…":receiptConfirmation.enabled?"Confirmar recepción e ingresar a inventario":"Confirmación no disponible"}</button>
  </>}
  <style jsx>{`.receiptNoOcGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.receiptNoOcGrid label,.receiptNoOcLine label,.receiptNoOcFull{display:grid;gap:5px;font-weight:700;font-size:12px}.receiptNoOcGrid input,.receiptNoOcGrid select,.receiptNoOcLine input,.receiptNoOcLine select,.receiptNoOcFull textarea{width:100%;min-width:0}.receiptNoOcLine{display:grid;grid-template-columns:minmax(210px,2fr) 110px 125px auto auto;gap:9px;align-items:end;padding:10px 0;border-bottom:1px solid #dce8ef}.receiptNoOcFull{margin:12px 0}@media(max-width:850px){.receiptNoOcGrid{grid-template-columns:1fr 1fr}.receiptNoOcLine{grid-template-columns:1fr 1fr}.receiptNoOcLine label:first-child{grid-column:1/-1}}@media(max-width:550px){.receiptNoOcGrid{grid-template-columns:1fr}}`}</style>
 </section>;
}
