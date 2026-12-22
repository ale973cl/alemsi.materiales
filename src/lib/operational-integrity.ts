import {coveredCampaignQuantity,resolvedCampaignQuantity,inventoryBalance,DELIVERY_FINAL,preOutput} from "./campaign-dispatch-balance";
import {resolveEffectiveMaterials} from "./material-profile-effective";
type Line={material_id:string;quantity:number};
type Guide={id:string;installation_id:string;campaign_id?:string|null;observations?:string|null;status:string;created_at:string;dispatch_lines:{id?:string;material_id:string;required_qty:unknown;delivered_qty:unknown;pending_qty?:unknown;replacement_cancelled_qty?:unknown}[]};
type Assignment={material_id:string;installation_id?:string|null;authorized?:boolean|null;authorized_qty?:number|string|null;coverage_status?:string|null};
type Material={id:string;name:string;active:boolean;current_net_price:number|string|null};
type Movement={material_id:string;signed_quantity:unknown;movement_type?:string;dispatch_line_id?:string|null};
const related=(d:Guide,id:string)=>d.campaign_id?d.campaign_id===id:String(d.observations||"").includes("CAMPAÑA:"+id);
const actual=(status:string,required:unknown,delivered:unknown)=>status==="Entregado"?Math.min(Number(required)||0,Number(delivered)||0):DELIVERY_FINAL.has(status)?coveredCampaignQuantity(status,required,delivered):0;
const coverage=(d:Guide,l:Guide["dispatch_lines"][number])=>d.status==="Entregado"?actual(d.status,l.required_qty,l.delivered_qty):coveredCampaignQuantity(d.status,l.required_qty,l.delivered_qty);
export function chileMonth(date:string|Date){return new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Santiago",year:"numeric",month:"2-digit"}).format(new Date(date));}
export class ManualBudgetApprovalRequired extends Error {
 readonly budgetCase:{scope:"contract"|"site";period:string;available:number;requested:number};
 constructor(message:string,budgetCase:ManualBudgetApprovalRequired["budgetCase"]){super(message);this.name="ManualBudgetApprovalRequired";this.budgetCase=budgetCase;}
}
export function manualDispatchGuard(input:{siteId:string;siteName:string;lines:Line[];assignments:Assignment[];materials:Material[];guides:Guide[];stockGuides:Guide[];movements:Movement[];month:string;budget:unknown;siteBudget?:unknown;activeCampaign?:{id:string;name:string}}){
 if(input.activeCampaign)throw Error("La instalación tiene la campaña abierta "+input.activeCampaign.name+". Genera la guía desde su necesidad confirmada; no se permite un despacho extraordinario paralelo.");
 const authorized=new Map(resolveEffectiveMaterials(input.assignments.filter(r=>r.installation_id===input.siteId),input.siteId).map(r=>[r.material_id,Number(r.authorized_qty)]));
 const catalog=new Map(input.materials.map(m=>[m.id,m])),seen=new Set<string>();
 const money=(n:number)=>n.toLocaleString("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0});
 const quantity=new Map<string,number>();let used=0,siteUsed=0,newNet=0;
 const price=(id:string)=>{const m=catalog.get(id),p=Number(m?.current_net_price);if(!m||m.current_net_price==null||!Number.isFinite(p)||p<=0)throw Error("Sin costo neto válido: "+(m?.name||id));return p;};
 for(const d of input.guides){if(d.status==="Anulado"||chileMonth(d.created_at)!==input.month)continue;for(const l of d.dispatch_lines||[]){const q=coverage(d,l);if(q<=0)continue;const amount=q*price(l.material_id);used+=amount;if(d.installation_id===input.siteId){siteUsed+=amount;quantity.set(l.material_id,(quantity.get(l.material_id)||0)+q);}}}
 const {stock,reserved}=inventoryBalance(input.movements,input.stockGuides);
 for(const l of input.lines){const m=catalog.get(l.material_id),name=m?.name||l.material_id;if(seen.has(l.material_id)||!Number.isSafeInteger(l.quantity)||l.quantity<=0)throw Error("Cantidad inválida o material repetido: "+name);seen.add(l.material_id);const max=authorized.get(l.material_id)||0;if(!m?.active||max<=0)throw Error(name+": no autorizado para "+input.siteName+" (máximo mensual 0 o no asignado).");const remaining=Math.max(max-(quantity.get(l.material_id)||0),0);if(l.quantity>remaining)throw Error(name+": saldo autorizado insuficiente para "+input.siteName+" en "+input.month+". Disponible "+remaining+", solicitado "+l.quantity+".");const free=Math.max((stock.get(l.material_id)||0)-(reserved.get(l.material_id)||0),0);if(l.quantity>free)throw Error(name+": stock libre insuficiente. Disponible "+free+", solicitado "+l.quantity+".");newNet+=l.quantity*price(l.material_id);}
 const budget=Number(input.budget);if(input.budget==null||!Number.isFinite(budget)||budget<=0)throw Error("Presupuesto neto mensual del contrato no configurado.");
 if(newNet>Math.max(budget-used,0)+1e-8)throw new ManualBudgetApprovalRequired("Presupuesto neto mensual del contrato insuficiente. Disponible "+money(Math.max(budget-used,0))+", solicitado "+money(newNet)+".",{scope:"contract",period:input.month,available:Math.max(budget-used,0),requested:newNet});
 if(input.siteBudget!=null){const site=Number(input.siteBudget);if(!Number.isFinite(site)||site<0)throw Error("Presupuesto asignado a la instalación no válido.");if(newNet>Math.max(site-siteUsed,0)+1e-8)throw new ManualBudgetApprovalRequired("Presupuesto asignado a "+input.siteName+" insuficiente. Disponible "+money(Math.max(site-siteUsed,0))+", solicitado "+money(newNet)+".",{scope:"site",period:input.month,available:Math.max(site-siteUsed,0),requested:newNet});}
 return {newNet,used,siteUsed};
}
type Member={installation_id:string;status:string;justification?:string|null;installations?:{name?:string}|null};
type Survey={id:string;installation_id:string;status:string;survey_lines:{id:string;material_id:string;shortage_qty:unknown;materials?:{name?:string}|null}[]};
export function campaignCloseGuard(campaignId:string,members:Member[],surveys:Survey[],guides:Guide[],force=false){
 if(!members.length)throw Error("La campaña no tiene instalaciones.");
 const pending:string[]=[],physical:string[]=[];let units=0,lines=0;
 for(const d of guides.filter(d=>related(d,campaignId)&&d.status!=="Anulado"))if(preOutput(d.status)||d.status==="En tránsito"||d.status==="Entrega parcial"||(!DELIVERY_FINAL.has(d.status)&&d.status!=="Entregado"))physical.push(d.id);
 for(const member of members){const name=member.installations?.name||member.installation_id,s=surveys.filter(x=>x.installation_id===member.installation_id);if(s.length>1)throw Error("Levantamientos duplicados: "+name);
 if(member.status!=="Completada"&&!member.justification?.trim()&&!force)pending.push(name+": levantamiento pendiente");
 if(!s.length){if(member.status==="Completada")pending.push(name+": falta requerimiento");continue;}
 for(const l of s[0].survey_lines||[]){const required=Number(l.shortage_qty);if(!Number.isFinite(required)||required<0)throw Error("Necesidad inválida: "+name);if(!required)continue;
 const resolved=guides.filter(d=>related(d,campaignId)&&d.installation_id===member.installation_id).reduce((sum,d)=>sum+(d.dispatch_lines||[]).filter(x=>x.material_id===l.material_id).reduce((a,x)=>a+(d.status==="Entregado"?actual(d.status,x.required_qty,x.delivered_qty):DELIVERY_FINAL.has(d.status)?resolvedCampaignQuantity(d.status,x.required_qty,x.delivered_qty,x.replacement_cancelled_qty):0),0),0);
 const missing=Math.max(required-resolved,0);
 // Only an explicit cancellation for excess covers the need without pretending it was delivered.
 if(missing>0){lines++;units+=missing;pending.push(name+" · "+(l.materials?.name||l.material_id)+": faltan "+missing+" de "+required);}
 }
 }
 if(pending.length||physical.length)throw Error("No se puede cerrar: "+lines+" líneas de necesidad pendientes ("+units+" unidades), "+physical.length+" guías sin cierre físico. "+pending.slice(0,4).join("; ")+(pending.length>4?" · y "+(pending.length-4)+" pendientes más":""));
 return {ok:true};
}
