// Código corto de quien entrega: 4 dígitos, conserva ceros a la izquierda (ej. 0506).
export const DELIVERY_CODE_PATTERN=/^[0-9]{4}$/;
export const DELIVERY_PERSON_ROLES=["Conductor","Peoneta","Otro"] as const;
export type DeliveryPersonRole=typeof DELIVERY_PERSON_ROLES[number];
export type DeliveryPerson={id:string;code:string;full_name:string;role:DeliveryPersonRole;active:boolean};

export function normalizeDeliveryCode(raw:unknown):string|null{
  const code=String(raw??"").replace(/\s+/g,"");
  return DELIVERY_CODE_PATTERN.test(code)?code:null;
}

// La tabla aún no existe en la base (migración sin aplicar): el formulario sigue como antes.
export function isMissingDeliveryPeopleTable(error:{code?:string;message?:string}|null|undefined){
  if(!error)return false;
  return error.code==="42P01"||error.code==="PGRST205"||/delivery_people/.test(String(error.message||""))&&/(does not exist|schema cache|not find)/i.test(String(error.message||""));
}

// Nombre que va en «Entregado por» de la guía: el de la persona del código; si no hay, el usuario de la sesión.
export function deliveredByLabel(d:{delivered_by_name?:string|null;delivered_by_code?:string|null},sessionUser?:{full_name?:string|null;email?:string|null}|null,fallback="—"){
  const name=String(d?.delivered_by_name||"").trim();
  if(name)return name;
  return sessionUser?.full_name||sessionUser?.email||fallback;
}
