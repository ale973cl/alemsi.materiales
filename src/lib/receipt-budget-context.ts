import {campaignFinance} from "./campaign-finance-reference.ts";
export const canViewReceiptBudget=(role:string)=>["Admin Total","Admin"].includes(role);
export type ReceiptBudgetContext={status:"linked";budget:number;used:number;remaining:number;excess:number}|{status:"unlinked"|"unavailable"};
export function receiptBudgetContext(label:string,campaignId:string,contractId:string,links:any[],guides:any[]):ReceiptBudgetContext{
 const row=campaignFinance(label,campaignId,links,guides).find(x=>x.id===contractId);
 if(!row||row.budget===null||row.used===null||row.remaining===null||row.excess===null)return{status:"unavailable"};
 return{status:"linked",budget:row.budget,used:row.used,remaining:row.remaining,excess:row.excess};
}
