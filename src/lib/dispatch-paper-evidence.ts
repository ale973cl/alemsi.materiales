import {isUnsignedDelivery,isDirectCampaignGuide} from "./campaign-dispatch-balance.ts";
export const PAPER_EVIDENCE_MAX_BYTES=4*1024*1024;
export const PAPER_EVIDENCE_BUCKET="dispatch-paper-evidence";
export const PAPER_EVIDENCE_ROLES=["Admin Total","Gerencia","Admin","Bodega"] as const;
export const canManagePaperEvidence=(role:unknown)=>PAPER_EVIDENCE_ROLES.some(r=>r===role);
export const eligiblePaperEvidence=(d:{status?:string|null;delivered_at?:string|null;recipient_signature?:string|null;observations?:string|null},operationallyClosed=false)=>
 d.recipient_signature==null && ((["Entregado conforme","Entrega con observaciones","Entrega parcial","Entrega parcial regularizada"].includes(d.status||"")&&isUnsignedDelivery(d))||(operationallyClosed&&d.status==="En tránsito"&&isDirectCampaignGuide(d)&&!d.delivered_at));
export const paperEvidencePath=(id:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)?id.toLowerCase()+"/signed.pdf":null;
