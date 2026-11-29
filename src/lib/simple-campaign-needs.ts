export type Mode="configurada"|"levantamiento";
export type Installation={id:string;name:string};
export type Material={id:string;name:string;price:number|null};
export type SurveyLine={material_id:string;shortage_qty:number|string|null;authorized_qty:number|string|null;physical_remainder:number|string|null};
export type ConfirmedSurvey={id:string;campaign_id:string;installation_id:string;confirmed_at:string;survey_lines:SurveyLine[]};
export type Need={materialId:string;name:string;unitPrice:number|null;required:number;stock:number|null;reserved:number|null;usable:number|null;purchase:number|null;cost:number|null};
export function compileCampaignNeeds(input:{mode:Mode;installations:Installation[];materials:Material[];quantities:Record<string,Record<string,string>>;surveys:ConfirmedSurvey[];campaignId:string|null;warehouse:Record<string,{stock:number;reserved:number}>|null}){
 const missingInstallations:string[]=[];
 const staleInstallations:string[]=[];
 const needByMaterial=new Map<string,number>();
 const selectedSurveys:Record<string,string>={};
 const snapshot=input.mode==="levantamiento"?input.surveys.filter(s=>s.campaign_id===input.campaignId):[];
 for(const site of input.installations){
  if(input.mode==="levantamiento"){
   const relevant=snapshot.filter(s=>s.installation_id===site.id).sort((a,b)=>b.confirmed_at.localeCompare(a.confirmed_at));
   const survey=relevant[0];
   if(!survey){missingInstallations.push(site.name);continue}
   selectedSurveys[site.id]=survey.id;
   for(const line of survey.survey_lines||[]){
    const q=Number(line.shortage_qty||0);
    if(!Number.isFinite(q)||q<0)throw new Error("Levantamiento con cantidad inválida");
    if(q>0)needByMaterial.set(line.material_id,(needByMaterial.get(line.material_id)||0)+q);
   }
  }else{
   for(const material of input.materials){
    const raw=input.quantities[material.id]?.[site.id]??"";
    const q=raw.trim()===""?0:Number(raw);
    if(!Number.isFinite(q)||q<0)throw new Error("Cantidad configurada inválida");
    if(q>0)needByMaterial.set(material.id,(needByMaterial.get(material.id)||0)+q);
   }
  }
 }
 const details:Need[]=input.materials.filter(m=>needByMaterial.has(m.id)).map(material=>{
  const required=needByMaterial.get(material.id)||0;
  const wh=input.warehouse?.[material.id];
  const stock=wh?Math.max(0,wh.stock):null;
  const reserved=wh?Math.max(0,wh.reserved):null;
  const usable=stock===null||reserved===null?null:Math.max(0,stock-reserved);
  const purchase=usable===null?null:Math.max(0,required-usable);
  const cost=material.price===null||!Number.isFinite(material.price)?null:required*material.price;
  return {materialId:material.id,name:material.name,unitPrice:material.price,required,stock,reserved,usable,purchase,cost};
 });
 const total=details.some(d=>d.cost===null)?null:details.reduce((s,d)=>s+(d.cost||0),0);
 const complete=input.mode==="configurada"||missingInstallations.length===0;
 return {details,total,complete,missingInstallations,staleInstallations,selectedSurveys};
}
