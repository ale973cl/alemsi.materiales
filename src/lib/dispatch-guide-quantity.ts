type DispatchGuideLine={required_qty?:number|string|null;delivered_qty?:number|string|null};

// A signed guide reports delivery evidence, never planned quantities.
export function dispatchGuideQuantity(line:DispatchGuideLine,completed:boolean){
 return Number((completed?line.delivered_qty:line.required_qty)??0);
}
