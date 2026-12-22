/** Distingue ausencia documental de un cero expresamente autorizado; no altera límites del servidor. */
export function withBudgetConfiguration(rules:unknown,configured:boolean):Record<string,any>{
 const source=rules&&typeof rules==="object"&&!Array.isArray(rules)?rules as Record<string,any>:{};
 return {...source,material_budget_configured:configured};
}
export function configuredMonthlyBudget(contract:{net_budget?:number|string|null;rules?:unknown}):number|null{
 const rules=contract.rules&&typeof contract.rules==="object"&&!Array.isArray(contract.rules)?contract.rules as Record<string,unknown>:{};
 if(rules.material_budget_configured===false||contract.net_budget==null||String(contract.net_budget).trim()==="")return null;
 const n=Number(contract.net_budget);return Number.isFinite(n)&&n>=0?n:null;
}
