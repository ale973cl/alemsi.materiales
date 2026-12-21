"use server";
import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {verifyReceiptBuyer} from "@/lib/receipt-business-center";
import {receiptConfirmationStatus,RECEIPT_WITHOUT_ORDER_ROLES} from "@/lib/receipt-transactions";
import {validateReceiptPayment} from "@/lib/receipt-method";
import {validateReceiptDraft} from "@/lib/receipt-validation";

type MaterialLine={material_id:string;received_qty:number;actual_unit_net:number};
const number=(x:unknown)=>Number(x);
export async function registerReceiptWithoutOrder(formData:FormData){
 const readiness=receiptConfirmationStatus();
 if(!readiness.enabled)return{ok:false as const,error:readiness.reason};
 try{
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)throw new Error("Sesión no válida");
 const {data:profile}=await supabase.from("user_profiles").select("role,active,full_name,email").eq("id",user.id).single();
 if(!profile?.active||!RECEIPT_WITHOUT_ORDER_ROLES.includes(profile.role))throw new Error("No autorizado para recibir materiales");
 const supplierId=String(formData.get("supplier_id")||"");
 const documentType=String(formData.get("document_type")||"Factura");
 const folio=String(formData.get("document_folio")||"").trim();
 const date=String(formData.get("document_date")||"");
 const reason=String(formData.get("no_oc_reason")||"").trim();
 const net=number(formData.get("document_net")),vat=number(formData.get("document_vat")),total=number(formData.get("document_total"));
 const shipping=String(formData.get("shipping_condition")||"Incluido");
 const freight=number(formData.get("freight_net")||0);
 const paymentCondition=String(formData.get("payment_condition")||"Sin confirmar");
 const paymentDays=number(formData.get("payment_days")||0);
 const paymentDue=String(formData.get("payment_due")||"");
 const paymentData=validateReceiptPayment(date,paymentCondition,paymentDays,paymentDue);
 const notes=String(formData.get("observation")||"").trim();
 const orderReference=String(formData.get("purchase_order_reference")||"").trim();
 if(orderReference.length>100)throw new Error("La referencia de OC no puede superar 100 caracteres.");
 if(String(formData.get("purchase_order_id")||"").trim())throw new Error("La orden vinculada debe recibirse por el flujo con OC.");
 let lines:MaterialLine[];
 try{lines=JSON.parse(String(formData.get("lines")||"[]"));}catch{throw new Error("Productos recibidos inválidos");}
 validateReceiptDraft({documentType,folio,date,net,vat,total,lines,withOrder:false,reason,shipping,freight});
 if(!supplierId||!folio||!/^\d{4}-\d{2}-\d{2}$/.test(date)||reason.length<8)throw new Error("Proveedor, folio, fecha y justificación sin OC (8 caracteres mínimo) son obligatorios");
 if(!["Factura","Boleta","Guía de despacho","Otro"].includes(documentType))throw new Error("Tipo de documento inválido");
 if(!["Incluido","Por pagar","Retiro"].includes(shipping)||shipping==="Por pagar"&&!(freight>0))throw new Error("Revisa la condición y costo del flete");
 if(!["Contado","Crédito","Sin confirmar"].includes(paymentCondition)||paymentDays<0||paymentDays>365||!Number.isInteger(paymentDays))throw new Error("Condición de pago inválida");
 if(!Array.isArray(lines)||!lines.length||lines.length>150)throw new Error("Agrega al menos un producto");
 if(![net,vat,total,freight].every(x=>Number.isFinite(x)&&x>=0))throw new Error("Importes inválidos");
 if(Math.abs(net+vat-total)>1)throw new Error("Neto + IVA no coincide con el total del documento");
 const ids=new Set<string>();
 for(const l of lines){
  if(!l.material_id||ids.has(l.material_id)||!Number.isSafeInteger(l.received_qty)||l.received_qty<=0||!Number.isFinite(l.actual_unit_net)||l.actual_unit_net<0)throw new Error("Producto duplicado o precio inválido; recibe unidades comerciales completas, sin decimales.");
  ids.add(l.material_id);
 }
 const [{data:supplier,error:supplierError},{data:materials,error:materialError},{data:duplicates,error:dupError}]=await Promise.all([
  supabase.from("suppliers").select("id,legal_name,rut").eq("id",supplierId).eq("active",true).single(),
  supabase.from("materials").select("id").in("id",[...ids]).eq("active",true),
  supabase.from("receipts").select("id").eq("supplier_id",supplierId).eq("document_type",documentType).eq("document_folio",folio).limit(1),
 ]);
 if(supplierError||!supplier)throw new Error("Proveedor no válido");
 if(materialError||(materials||[]).length!==ids.size)throw new Error("Selecciona productos activos del Maestro ALEMSI");
 if(dupError)throw new Error("Este proveedor ya tiene registrado el folio indicado");
 const rows=lines.map(l=>({material_id:l.material_id,received_qty:l.received_qty,actual_unit_net:l.actual_unit_net,line_net:l.received_qty*l.actual_unit_net,purchase_order_line_id:null as null}));
 const linesNet=rows.reduce((sum,l)=>sum+l.line_net,0);
 if(Math.abs(linesNet-net)>1)throw new Error("El neto de las líneas no coincide con el neto de la factura. Corrige antes de guardar");

 const invoiceRut=String(formData.get("supplier_rut")||"").trim();
 const cleanRut=(x:string)=>x.toUpperCase().replace(/[^0-9K]/g,"");
 if(!invoiceRut||cleanRut(invoiceRut)!==cleanRut(supplier.rut||""))throw new Error("RUT del emisor de factura distinto del proveedor seleccionado.");
 const billingRecipientRut=await verifyReceiptBuyer(supabase,documentType,formData.get("billing_recipient_rut"));
 // Una sola transacción: registra, asigna el código de movimiento y carga el stock a nombre de quien recibe.
 const {data:result,error}=await supabase.rpc("receive_without_order_v1",{p_document:{billing_recipient_rut:billingRecipientRut,supplier_id:supplierId,supplier_rut:invoiceRut,document_type:documentType,document_folio:folio,document_date:date,document_net:net,vat_amount:vat,document_total:total,no_oc_reason:reason,shipping_condition:shipping,freight_net:shipping==="Por pagar"?freight:0,observation:notes,...(orderReference?{purchase_order_reference:orderReference}:{}),...paymentData},p_lines:lines});
 if(error&&/receive_without_order_v1|schema cache|does not exist/i.test(error.message||""))throw new Error("No se pudo recibir sin OC: falta aplicar en la base la migración 20261216120000 (código de movimiento).");
 if(error||!result?.id)throw new Error(error?.message||"No se pudo confirmar compra sin OC ni ingresar inventario.");
 revalidatePath("/");return{ok:true as const,id:String(result.id),inventory_updated:true,status:String(result.status||"Confirmada sin OC"),movementCode:String(result.movementCode||""),alreadyPosted:result.alreadyPosted===true};
 }catch(error){
  const detail=error instanceof Error?error.message:"Error inesperado";
  console.error("receipt_no_oc_confirm_failed",{message:detail.slice(0,240)});
  const known=/^(Sesión|No autorizado|Selecciona|Confirma|Ingresa|Revisa|El |La |Los |Las |Folio|Fecha|Neto|Tipo|Proveedor|Producto|Cantidad|Importes|Flete|Documento|Material|OC |No se pudo)/i.test(detail);
  return{ok:false as const,error:known?detail.slice(0,240):"No se pudo confirmar la factura ni actualizar inventario. Revisa los datos y vuelve a intentarlo."};
 }
}

export async function createSupplierForReceipt(legalName:string,rutRaw:string){
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)throw new Error("Sesión no válida");
 const {data:profile}=await supabase.from("user_profiles").select("role,active,full_name,email").eq("id",user.id).single();
 if(!profile?.active||!["Admin Total","Admin","Gerencia"].includes(profile.role))throw new Error("Solo Administración o Gerencia puede crear proveedores");
 const name=legalName.trim(),rut=rutRaw.trim(),fold=(value:string)=>value.toUpperCase().replace(/[^0-9K]/g,"");
 if(name.length<3||name.length>220||!rut)throw new Error("Ingresa razón social y RUT del proveedor");
 const key=fold(rut),body=key.slice(0,-1),dv=key.slice(-1);
 if(!/^\d{7,8}[0-9K]$/.test(key))throw new Error("RUT inválido");
 let sum=0,m=2;for(let i=body.length-1;i>=0;i--){sum+=Number(body[i])*m;m=m===7?2:m+1}
 const mod=11-(sum%11),expected=mod===11?"0":mod===10?"K":String(mod);
 if(dv!==expected)throw new Error("Dígito verificador del RUT no coincide");
 const {data:all,error:readError}=await supabase.from("suppliers").select("id,rut,legal_name").eq("active",true);
 if(readError)throw new Error(readError.message);
 if((all||[]).some(x=>fold(x.rut||"")===key))throw new Error("El RUT ya existe. Selecciona ese proveedor.");
 const {data,error}=await supabase.from("suppliers").insert({legal_name:name,rut,active:true}).select("id,legal_name,rut").single();
 if(error||!data)throw new Error(error?.message||"No se pudo crear el proveedor");
 await supabase.from("activity_log").insert({actor_id:user.id,actor_name:profile.full_name||profile.email,module:"Proveedores",action:"Alta proveedor desde recepción",entity_table:"suppliers",entity_id:data.id,new_data:data});
 revalidatePath("/");
 return data;
}
