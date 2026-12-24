/** Presentation only: collapse contiguous months with identical metrics for the same contract. */
export type MonthlyCreditRow={contractId:string;contract:string;month:string;budget:number|null;projected:number|null;difference:number|null;installationCount:number;overlaps:number;campaignCount?:number};
export type MonthlyCreditGroup=MonthlyCreditRow&{startMonth:string;endMonth:string;months:number};
const seq=(value:string)=>{const [year,month]=value.split("-").map(Number);return year*12+month-1;};
const equal=(a:MonthlyCreditRow,b:MonthlyCreditRow)=>a.contractId===b.contractId&&a.budget===b.budget&&a.projected===b.projected&&a.difference===b.difference&&a.installationCount===b.installationCount&&a.overlaps===b.overlaps&&(a.campaignCount??null)===(b.campaignCount??null);
export function groupMonthlyFinanceRows(rows:readonly MonthlyCreditRow[]):MonthlyCreditGroup[]{
 const ordered=[...rows].sort((a,b)=>a.contractId.localeCompare(b.contractId)||a.month.localeCompare(b.month));
 const groups:MonthlyCreditGroup[]=[];
 for(const row of ordered){
  const last=groups.at(-1);
  if(last&&last.overlaps===0&&row.overlaps===0&&equal(last,row)&&seq(row.month)===seq(last.endMonth)+1){
   last.endMonth=row.month;last.months+=1;
  }else groups.push({...row,startMonth:row.month,endMonth:row.month,months:1});
 }
 return groups.sort((a,b)=>b.endMonth.localeCompare(a.endMonth)||a.contract.localeCompare(b.contract));
}
const monthName=(value:string,long=false)=>new Intl.DateTimeFormat("es-CL",{month:"long",...(long?{year:"numeric" as const}:{}),timeZone:"UTC"}).format(new Date(value+"-01T00:00:00Z"));
export function monthlyFinanceRange(g:MonthlyCreditGroup){
 if(g.months===1)return monthName(g.startMonth,true);
 return g.startMonth.slice(0,4)===g.endMonth.slice(0,4)
  ?monthName(g.startMonth)+" a "+monthName(g.endMonth,true)+" ("+g.months+" meses)"
  :monthName(g.startMonth,true)+" a "+monthName(g.endMonth,true)+" ("+g.months+" meses)";
}

export function campaignFinanceMonths(start:string|null|undefined,months:number|null){
 if(!start||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(start)||months===null||!Number.isInteger(months)||months<1||months>24)return [];
 const date=new Date(start+"-01T00:00:00Z"),values:string[]=[];
 for(let i=0;i<months;i++,date.setUTCMonth(date.getUTCMonth()+1))values.push(date.toISOString().slice(0,7));
 return values;
}
export const campaignFinanceMonthLabel=(month:string)=>monthName(month,true);
