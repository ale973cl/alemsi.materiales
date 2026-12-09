export type BusinessCenter={id:string;name:string;rut:string};
export function normalizeBusinessCenterRut(value:unknown):string|null{
 const compact=String(value??"").trim().replace(/[.\s-]/g,"").toUpperCase();
 if(!/^\d{1,8}[\dK]$/.test(compact))return null;
 const digits=String(Number(compact.slice(0,-1)));
 if(digits==="0")return null;
 let sum=0,factor=2;
 for(let i=digits.length-1;i>=0;i--){sum+=Number(digits[i])*factor;factor=factor===7?2:factor+1;}
 const check=11-sum%11,dv=check===11?"0":check===10?"K":String(check);
 return dv===compact.slice(-1)?digits+"-"+dv:null;
}
