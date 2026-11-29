export type SimpleMaterial={id:string;name:string;unit:string|null;current_net_price:number|null};
export type SimpleInstallation={id:string;name:string};
export type SimpleQuantities=Record<string,Record<string,string>>;
export function calculateSimpleMatrix(materials:SimpleMaterial[],installations:SimpleInstallation[],quantities:SimpleQuantities,budget:number|null,months:number){
 if(!Number.isInteger(months)||months<1||months>4)throw new Error("Proyección entre uno y cuatro meses");
 const installationTotals:Record<string,number>={};
 const materialTotals:Record<string,number>={};
 const missingPrices:string[]=[];
 for(const site of installations)installationTotals[site.id]=0;
 for(const material of materials){
  let subtotal=0;
  for(const site of installations){
   const raw=quantities[material.id]?.[site.id]||"";
   const qty=raw.trim()===""?0:Number(raw);
   if(!Number.isFinite(qty)||qty<0)throw new Error("Cantidad inválida para "+material.name+" / "+site.name);
   if(qty<=0)continue;
   if(material.current_net_price===null||!Number.isFinite(material.current_net_price)||material.current_net_price<0){if(!missingPrices.includes(material.id))missingPrices.push(material.id);continue}
   const value=qty*material.current_net_price;
   subtotal+=value;installationTotals[site.id]+=value;
  }
  materialTotals[material.id]=subtotal;
 }
 const monthly=Object.values(installationTotals).reduce((n,v)=>n+v,0);
 const valid=missingPrices.length===0;
 const monthlyBudget=budget===null||!Number.isFinite(budget)?null:Math.max(0,budget);
 return {monthly:valid?monthly:null,projected:valid?monthly*months:null,monthlyBudget,projectedBudget:monthlyBudget===null?null:monthlyBudget*months,balance:valid&&monthlyBudget!==null?monthlyBudget-monthly:null,installationTotals,materialTotals,missingPrices};
}
