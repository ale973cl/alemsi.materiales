export type CountRow={id:string;name:string;family:string;presentation:string;unit:string;code:string;net:number|null;snapshot:{stock:number};counted?:number};
export function countReport(rows:CountRow[],values:Record<string,string>={}){
 return rows.reduce((a,r)=>{const value=values[r.id]??(r.counted==null?"":String(r.counted)),n=Number(value),valid=value.trim()!==""&&Number.isSafeInteger(n)&&n>=0,net=Number(r.net),priced=r.net!=null&&Number.isFinite(net)&&net>0;
 if(priced)a.systemNet+=r.snapshot.stock*net;else a.unpriced++;
 if(valid){a.counted++;if(n!==r.snapshot.stock)a.different++;if(priced){a.physicalNet+=n*net;a.differenceNet+=(n-r.snapshot.stock)*net;}}
 return a;},{counted:0,different:0,unpriced:0,systemNet:0,physicalNet:0,differenceNet:0});
}
