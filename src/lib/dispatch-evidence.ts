/** A signed delivery records actual quantities; zero is not a missing value. */
export function dispatchEvidenceQuantity(deliveredAt: string|null|undefined, line: {required_qty?:number|string|null;delivered_qty?:number|string|null}): number {
 return Number((deliveredAt ? line.delivered_qty : line.required_qty) ?? 0);
}

/** Ignore transparent pixels and a white/near-white background. */
export function isDispatchSignatureInk(red:number,green:number,blue:number,alpha:number):boolean {
 return alpha >= 48 && Math.min(red,green,blue) < 210;
}

export function hasDispatchCanvasInk(data: ArrayLike<number>): boolean {
 let ink=0;
 for(let i=0;i+3<data.length;i+=4){
  if(isDispatchSignatureInk(data[i],data[i+1],data[i+2],data[i+3])&&++ink>=8)return true;
 }
 return false;
}
