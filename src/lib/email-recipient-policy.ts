/**
 * Todas las salidas de SMTP de ALEMSI se validan antes de conectar.
 * No hay excepciones por variables de destinatarios, alias Gmail ni subdominios.
 */
const VERIFIED_GMAIL = new Set(["ale973@gmail.com"]);

function normalizedAddress(value: unknown): string | null {
 if(typeof value!=="string")return null;
 const address=value.trim().toLowerCase();
 if(address.length>254||!/^[a-z0-9.!#$%&'*+\/=?^_\x60{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(address))return null;
 return address;
}

export function isAllowedEmailRecipient(value: unknown): boolean {
 const address=normalizedAddress(value);
 if(!address)return false;
 const domain=address.split("@")[1];
 if(domain==="sii.cl"||domain.endsWith(".sii.cl"))return false;
 return domain==="alemsi.cl"||VERIFIED_GMAIL.has(address);
}

export function isSmtpDeliveryEnabled(env:Record<string,string|undefined>=process.env): boolean {
 return env.VERCEL_ENV==="production"&&env.ALEMSI_SMTP_DISABLE!=="1";
}

export function smtpRecipients(input:{to:unknown;cc?:unknown}){
 const rawTo=Array.isArray(input.to)?input.to:[];
 const rawCc=input.cc===undefined?[]:Array.isArray(input.cc)?input.cc:[input.cc];
 const raw=[...rawTo,...rawCc];
 const invalid=raw.some(value=>!normalizedAddress(value));
 const to=[...new Set(rawTo.map(normalizedAddress).filter((v):v is string=>v!==null))];
 const cc=[...new Set(rawCc.map(normalizedAddress).filter((v):v is string=>v!==null))].filter(v=>!to.includes(v));
 const recipients=[...to,...cc];
 return {to,cc,recipients,invalid,blockedRecipients:recipients.filter(email=>!isAllowedEmailRecipient(email))};
}

/** Test records must never be sent even when QA runs on Production. */
export function isQaReceiptMessage(...parts:unknown[]):boolean {
 return parts.some(part=>typeof part==="string"&&/\bQA-R01(?:\b|[_-])/i.test(part));
}
