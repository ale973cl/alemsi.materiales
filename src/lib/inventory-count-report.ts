export type CountLoss={expired:number;damaged:number;other:number;note:string};
export type CountRow={id:string;name:string;family:string;presentation:string;unit:string;code:string;net:number|null;snapshot:{stock:number};started_at?:string;counted?:number;losses?:Partial<CountLoss>};
export function countLine(r:CountRow,value:string,loss?:Partial<CountLoss>){
 const found=Number(value),l={expired:loss?.expired??0,damaged:loss?.damaged??0,other:loss?.other??0,note:loss?.note??""};
 const waste=l.expired+l.damaged+l.other,valid=value.trim()!==""&&Number.isSafeInteger(found)&&found>=0&&[l.expired,l.damaged,l.other].every(n=>Number.isSafeInteger(n)&&n>=0)&&waste<=found;
 const stock=Number(r.snapshot.stock),missing=valid?Math.max(stock-found,0):0,surplus=valid?Math.max(found-stock,0):0,usable=valid?found-waste:0,priced=r.net!=null&&Number.isFinite(Number(r.net))&&Number(r.net)>0,net=priced?Number(r.net):0;
 return {valid,found,stock,waste,missing,surplus,usable,delta:valid?usable-stock:0,priced,net,loss:l,needsReason:valid&&(found!==stock||waste>0)};
}
export function countReport(rows:CountRow[],values:Record<string,string>={},losses:Record<string,Partial<CountLoss>>={}){
 return rows.reduce((a,r)=>{const x=countLine(r,values[r.id]??(r.counted==null?"":String(r.counted)),losses[r.id]??r.losses);
 if(x.priced)a.systemNet+=x.stock*x.net;else a.unpriced++;
 if(x.valid){a.counted++;if(x.needsReason)a.different++;if(x.priced){a.physicalNet+=x.found*x.net;a.usableNet+=x.usable*x.net;a.differenceNet+=x.delta*x.net;a.lossNet+=(x.missing+x.waste)*x.net;a.surplusNet+=x.surplus*x.net;a.expiredNet+=x.loss.expired*x.net;a.damagedNet+=x.loss.damaged*x.net;a.otherNet+=x.loss.other*x.net;a.missingNet+=x.missing*x.net;}}
 return a;},{counted:0,different:0,unpriced:0,systemNet:0,physicalNet:0,usableNet:0,differenceNet:0,lossNet:0,surplusNet:0,expiredNet:0,damagedNet:0,otherNet:0,missingNet:0});
}

export function countFamilyGroups(rows:CountRow[]){
 const groups=new Map<string,CountRow[]>();
 for(const row of rows){const family=row.family?.trim()||"Sin familia";const group=groups.get(family);if(group)group.push(row);else groups.set(family,[row]);}
 return Array.from(groups,([family,rows])=>({family,rows}));
}

export const COUNT_PAGE_SIZE=12;
export function countWorksheetPages(rows:CountRow[]){
 const ordered=countFamilyGroups(rows).flatMap(g=>g.rows);
 return Array.from({length:Math.ceil(ordered.length/COUNT_PAGE_SIZE)},(_,page)=>countFamilyGroups(ordered.slice(page*COUNT_PAGE_SIZE,(page+1)*COUNT_PAGE_SIZE)));
}
