/** Visible title of the guide. Operational tags remain on the stored dispatch. */
const operationalTag=/^(?:PREPARACI[ÓO]N F[ÍI]SICA CONFIRMADA|PREPARACI[ÓO]N:|GU[ÍI]A DIRECTA DE CAMPA[ÑN]A|TANDA:|FECHA TANDA:|CLIENTE TANDA:|CAMPA[ÑN]A TANDA:|INSTALACIONES TANDA:|DIFERENCIA PREPARACI[ÓO]N:|RECEPCI[ÓO]N SIN FIRMA DIGITAL)/i;
export function guideCampaignTitle(observations?:string|null):string{
 const parts=String(observations||"").split(/\s*·\s*/).map(t=>t.trim()).filter(Boolean);
 if(parts[0]&&/^CAMPA[ÑN]A:/i.test(parts[0]))parts.shift();
 const visible:string[]=[];
 for(const part of parts){if(operationalTag.test(part))break;visible.push(part);}
 return visible.join(" · ").trim()||"Sin observaciones";
}
