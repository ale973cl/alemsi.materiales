/** Canonical responsible contact belongs to installation.base_data, not to a delivery receiver. */
export const contactFields=[["name","Nombre"],["rut","RUT"],["phone","Teléfono"],["email","Correo"]] as const;
export type ContactField=typeof contactFields[number][0];
export function missingResponsibleFields(contact:unknown):string[]{
 const c=contact&&typeof contact==="object"&&!Array.isArray(contact)?contact as Record<string,unknown>:{};
 return contactFields.filter(([key])=>typeof c[key]!=="string"||!(c[key] as string).trim()).map(([,label])=>label);
}
export function directoryHref(clientId:string,installationId?:string){
 const p=new URLSearchParams({vista:"directorio",cliente:clientId});
 if(installationId)p.set("instalacion",installationId);
 return "/?"+p.toString();
}
export function clientHref(clientId:string){
 return "/?"+new URLSearchParams({vista:"clientes",cliente:clientId}).toString();
}
