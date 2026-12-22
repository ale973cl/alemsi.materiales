import {canonicalRegion,chileRegions,validateLocation} from "@/lib/chile-regions";
export const field=(fd:FormData,name:string)=>String(fd.get(name)??"").trim()||null;
export const objectData=(v:unknown):Record<string,any>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{};
export function contactData(fd:FormData,prefix:string){const out={name:field(fd,prefix+"_name"),rut:field(fd,prefix+"_rut"),phone:field(fd,prefix+"_phone"),email:field(fd,prefix+"_email")};if(out.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email))throw Error("Correo de contacto inválido.");return out;}
export function headquartersFields(fd:FormData,old:unknown=null):{address?:string|null;central_phone?:string|null;central_email?:string|null;tender_data?:Record<string,any>}{
 if(!fd.has("hq_region"))return {};
 const data=objectData(old),previous=objectData(data.headquarters);
 const {region,commune}=validateLocation(fd.get("hq_region"),fd.get("hq_commune"),{required:old===null||!!fd.get("hq_region")||!!fd.get("hq_commune"),oldRegion:previous.region,oldCommune:previous.commune});
 return {address:field(fd,"address"),central_phone:field(fd,"central_phone"),central_email:field(fd,"central_email"),tender_data:{...data,headquarters:{...previous,region,...(fd.has("hq_city")?{city:field(fd,"hq_city")}:{ }),commune}}};
}
export function contractFields(fd:FormData,old:unknown={},initialRegion?:string|null){
 const original=objectData(old);const raw=fd.has("region")?fd.get("region"):initialRegion;
 const region=canonicalRegion(raw);
 if(region&&!chileRegions[region]&&canonicalRegion(original.region)!==region)throw Error("Selecciona una región válida.");
 const start_date=field(fd,"start_date"),end_date=field(fd,"end_date");
 if(start_date&&(!/^\d{4}-\d{2}-\d{2}$/.test(start_date)))throw Error("Fecha de inicio inválida.");
 if(end_date&&(!/^\d{4}-\d{2}-\d{2}$/.test(end_date)))throw Error("Fecha de término inválida.");
 if(start_date&&end_date&&end_date<start_date)throw Error("La fecha de término no puede ser anterior al inicio.");
 const rules={...original,...(region?{region}:{}),...(fd.has("hito_1_name")?{contract_contacts:[contactData(fd,"hito_1"),contactData(fd,"hito_2")]}:{})};
 return {start_date,end_date,rules};
}
export function installationResponsibleFields(fd:FormData,old:unknown={}):{base_data?:Record<string,any>}{
 if(!fd.has("responsible_name"))return {};
 return {base_data:{...objectData(old),responsible_contact:contactData(fd,"responsible")}};
}
