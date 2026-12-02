export type MaterialAssignment={material_id:string;installation_id?:string|null;authorized?:boolean|null;authorized_qty?:number|string|null;coverage_status?:string|null};
export function effectiveMaterialAssignments<T extends MaterialAssignment>(rows:readonly T[],installationId:string):T[]{
 const effective=new Map<string,T>();
 for(const row of rows){
  if(row.installation_id&&row.installation_id!==installationId)continue;
  if(!effective.has(row.material_id)||row.installation_id===installationId)effective.set(row.material_id,row);
 }
 return [...effective.values()];
}
export const isIncludedAssignment=(row:MaterialAssignment|undefined)=>Boolean(row?.authorized===true&&row.coverage_status!=="client_provided"&&row.coverage_status!=="not_included");
export function resolveEffectiveMaterials<T extends MaterialAssignment>(rows:readonly T[],installationId:string):T[]{
 return effectiveMaterialAssignments(rows,installationId).filter(row=>{
  const quantity=Number(row.authorized_qty);
  return isIncludedAssignment(row)&&Number.isFinite(quantity)&&quantity>0;
 });
}
export function validSurveyLines(lines:unknown,expected:ReadonlyMap<string,unknown>):boolean{
 if(!Array.isArray(lines)||lines.length!==expected.size)return false;
 const seen=new Set<string>();
 for(const line of lines){
  if(!line||typeof line.material_id!=="string"||seen.has(line.material_id)||!expected.has(line.material_id)||typeof line.physical_remainder!=="number"||!Number.isFinite(line.physical_remainder)||line.physical_remainder<0)return false;
  seen.add(line.material_id);
 }
 return seen.size===expected.size;
}

export function nonnegativeConfiguration(value:unknown,label:string):number{
 if((typeof value!=="number"&&typeof value!=="string")||String(value).trim()==="")throw Error(label+": indica un valor válido");
 const n=Number(value);if(!Number.isFinite(n)||n<0)throw Error(label+": debe ser un número no negativo");return n;
}

/** A general catalog entry is not a positive authorization. Local rows override it only in their own site. */
export function matrixMaterialScope<T extends MaterialAssignment>(rows:readonly T[],materialId:string,installationIds:readonly string[]){
 const general=rows.find(r=>r.material_id===materialId&&!r.installation_id);
 const isGeneral=isIncludedAssignment(general);
 const quantities:Record<string,string>={},included:string[]=[];
 for(const id of installationIds){
  const row=effectiveMaterialAssignments(rows.filter(r=>r.material_id===materialId),id)[0];
  const active=isIncludedAssignment(row);
  if(active)included.push(id);
  quantities[id]=active?String(row?.authorized_qty??0):"";
 }
 return {isGeneral,quantities,included};
}
export function nextMatrixPosition(index:number,count:number,page:number,pageSize:number){
 if(index+1<count)return (index+1)<(page+1)*pageSize?"cell":"page";
 return "installation";
}

/** Local materials appear only at their own installation; general entries appear throughout. */
export function matrixMaterialVisible(materialId:string,siteId:string,general:readonly string[],quantities:Record<string,Record<string,string>>){return general.includes(materialId)||(quantities[materialId]?.[siteId]??"")!=="";}
