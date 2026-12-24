/** Supplier payment filters use only the remaining credited balance; categories are subsets. */
export type CreditFilter="all"|"pending"|"late"|"soon"|"unconfigured";
export type CreditFilterRow={outstandingCLP:number;state:string;configured:boolean;dueDate:string|null};
export function matchesCreditFilter(row:CreditFilterRow,filter:CreditFilter){
 if(filter==="all")return true;
 if(!Number.isFinite(row.outstandingCLP)||row.outstandingCLP<=0||row.state==="No aplica"||row.state==="Pagada")return false;
 if(filter==="pending")return true;
 if(filter==="late")return row.dueDate!==null&&row.state==="Vencida";
 if(filter==="soon")return row.dueDate!==null&&row.state==="Por Vencer";
 return row.dueDate===null;
}
export function creditFilterTotals(rows:readonly CreditFilterRow[],filter:CreditFilter){
 const included=rows.filter(row=>matchesCreditFilter(row,filter));
 return {count:included.length,balance:included.reduce((sum,row)=>sum+row.outstandingCLP,0)};
}
