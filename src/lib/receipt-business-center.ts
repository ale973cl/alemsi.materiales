import "server-only";
import {normalizeBusinessCenterRut} from "@/lib/business-centers";
import {checkReceiptOrderBuyer,type ReceiptOrderBuyerContext} from "@/lib/receipt-order-buyer";
export async function loadReceiptOrderBuyerContext(supabase:any,purchaseOrderId:string):Promise<ReceiptOrderBuyerContext>{
 const {data,error}=await supabase.rpc("receipt_order_buyer_context_v1",{p_purchase_order_id:purchaseOrderId});
 if(error?.code==="PGRST202"){
  // Preserve explicitly free orders during staged activation; never guess a contextual recipient.
  const {data:order}=await supabase.from("purchase_orders").select("order_type,supply_run_id").eq("id",purchaseOrderId).maybeSingle();
  if(order?.order_type==="Libre"&&order.supply_run_id===null)return {status:"free"};
 }
 if(error||!data||!["expected","free","missing","ambiguous"].includes(data.status))throw Error("No se pudo verificar la empresa receptora de esta OC. No se ingresó stock.");
 return data as ReceiptOrderBuyerContext;
}
export async function verifyReceiptBuyer(supabase:any,documentType:string,raw:FormDataEntryValue|null,purchaseOrderId?:string){
 if(documentType!=="Factura")return null;
 const recipientRut=normalizeBusinessCenterRut(raw);
 if(!recipientRut)throw new Error("Confirma el RUT receptor válido que figura en la factura.");
 if(purchaseOrderId){
  const context=await loadReceiptOrderBuyerContext(supabase,purchaseOrderId);
  const mismatch=checkReceiptOrderBuyer(context,recipientRut);if(mismatch)throw Error(mismatch);
 }
 const {data,error}=await supabase.rpc("receipt_known_buyer_v1",{p_rut:recipientRut});
 if(error)throw new Error("No se pudo verificar el RUT receptor. No se ingresó stock.");
 if(data!==true)throw new Error("El RUT receptor de la factura no pertenece a un centro de negocio registrado.");
 return recipientRut;
}
