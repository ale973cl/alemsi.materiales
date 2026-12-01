/** Explicit conversion only. A roll is indivisible; liquids retain their commercial container. */
export type PaperKind="higienico"|"toalla";
export type PaperProfile={materialId:string;kind:PaperKind;rollsPerPack:number;deliveryUnit:"pack"|"rollo"};
export type DocumentUnit="pack"|"rollo"|"unidad";
export function paperProfile(p:PaperProfile):PaperProfile{
 if(!p.materialId||!["higienico","toalla"].includes(p.kind)||!Number.isSafeInteger(p.rollsPerPack)||p.rollsPerPack<1||p.rollsPerPack>100||!["pack","rollo"].includes(p.deliveryUnit))throw Error("Equivalencia de papelería inválida");
 return p;
}
function whole(q:number){if(!Number.isSafeInteger(q)||q<0)throw Error("Cantidad física debe ser entera y no negativa");return q;}
export function toStockUnits(q:number,unit:DocumentUnit,p?:PaperProfile):number{
 whole(q);
 if(!p){if(unit!=="unidad")throw Error("Unidad comercial no conciliada");return q;}
 paperProfile(p);
 if(unit==="unidad")throw Error("Indica si la guía dice pack o rollo");
 const n=unit==="pack"?q*p.rollsPerPack:unit==="rollo"?q:NaN;
 return whole(n);
}
export function toDeliveryStock(q:number,unit:DocumentUnit,p?:PaperProfile){
 if(p&&unit!==p.deliveryUnit)throw Error("La instalación no autoriza esta unidad de entrega");
 return toStockUnits(q,unit,p);
}
export function packsToBuy(stockRequired:number,stockAvailable:number,p?:PaperProfile){
 whole(stockRequired);whole(stockAvailable);const factor=p?paperProfile(p).rollsPerPack:1;
 return Math.ceil(Math.max(0,stockRequired-stockAvailable)/factor);
}
export function stockPrice(packNet:number|null,p?:PaperProfile){
 if(packNet===null)return null;
 if(!Number.isFinite(packNet)||packNet<0)throw Error("Precio neto inválido");
 return packNet/(p?paperProfile(p).rollsPerPack:1);
}
export function distributeWholeUnits(total:number,months:number,step=1){
 whole(total);if(!Number.isSafeInteger(months)||months<1||months>24||!Number.isSafeInteger(step)||step<1||total%step!==0)throw Error("El período no permite dividir en unidades físicas autorizadas");
 const count=total/step,base=Math.floor(count/months),extra=count%months;
 return Array.from({length:months},(_,i)=>(base+(Math.floor((i+1)*extra/months)>Math.floor(i*extra/months)?1:0))*step);
}
export function deliverFromStock(stock:number,qty:number,unit:DocumentUnit,p?:PaperProfile){
 whole(stock);const used=toDeliveryStock(qty,unit,p);if(used>stock)throw Error("Stock insuficiente");return{used,remaining:stock-used};
}
export function compareInstallationBudget(budget:number|null,delivered:number|null,authorized:number|null){
 for(const v of [budget,delivered,authorized])if(v!==null&&(!Number.isFinite(v)||v<0))throw Error("Importe neto inválido");
 return{budget,delivered,authorized,balance:budget===null||delivered===null?null:budget-delivered,authorizationBalance:authorized===null||delivered===null?null:authorized-delivered,overBudget:budget===null||delivered===null?null:delivered>budget};
}
