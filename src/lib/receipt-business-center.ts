import "server-only";
import {normalizeBusinessCenterRut} from "@/lib/business-centers";
export async function verifyReceiptBuyer(supabase:any,documentType:string,raw:FormDataEntryValue|null){
 if(documentType!=="Factura")return null;
 const recipientRut=normalizeBusinessCenterRut(raw);
 if(!recipientRut)throw new Error("Confirma el RUT receptor válido que figura en la factura.");
 const {data,error}=await supabase.rpc("receipt_known_buyer_v1",{p_rut:recipientRut});
 if(error)throw new Error("No se pudo verificar el RUT receptor. No se ingresó stock.");
 if(data!==true)throw new Error("El RUT receptor de la factura no pertenece a un centro de negocio registrado.");
 return recipientRut;
}
