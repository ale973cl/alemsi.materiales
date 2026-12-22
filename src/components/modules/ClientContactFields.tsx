"use client";
import {useState} from "react";
import {canonicalRegion,chileRegions,regionNames} from "@/lib/chile-regions";
export type ResponsibleContact={name?:string|null;rut?:string|null;phone?:string|null;email?:string|null};
export type ContactSettings={contract_contacts?:ResponsibleContact[];region?:string|null;commune?:string|null};
export function RegionField({name="region",initial="",required=false,label="Región del contrato"}:{name?:string;initial?:string|null;required?:boolean;label?:string}){
 const r=canonicalRegion(initial);
 return <label>{label}<select name={name} defaultValue={r} required={required}><option value="">Seleccionar región</option>{r&&!chileRegions[r]&&<option value={r}>Conservar: {r}</option>}{regionNames.map(v=><option key={v} value={v}>{v}</option>)}</select></label>;
}
export function LocationFields({regionName="region",communeName="commune",initialRegion="",initialCommune="",required=false}:{regionName?:string;communeName?:string;initialRegion?:string|null;initialCommune?:string|null;required?:boolean}){
 const orig=canonicalRegion(initialRegion);
 const [region,setRegion]=useState(orig),[commune,setCommune]=useState(initialCommune||"");
 const options=chileRegions[region]||[];
 return <><label>Región<select name={regionName} value={region} required={required} onChange={e=>{setRegion(e.target.value);setCommune("")}}><option value="">Seleccionar región</option>{orig&&!chileRegions[orig]&&<option value={orig}>Conservar: {orig}</option>}{regionNames.map(v=><option key={v} value={v}>{v}</option>)}</select></label><label>Comuna<select name={communeName} value={commune} required={required} disabled={!region} onChange={e=>setCommune(e.target.value)}><option value="">Seleccionar comuna</option>{region===orig&&initialCommune&&!options.includes(initialCommune)&&<option value={initialCommune}>Conservar: {initialCommune}</option>}{options.map(v=><option key={v} value={v}>{v}</option>)}</select></label></>;
}
export function ContactFields({prefix,contact}:{prefix:string;contact?:ResponsibleContact|null}){
 return <><label>Nombre<input name={prefix+"_name"} defaultValue={contact?.name||""}/></label><label>RUT<input name={prefix+"_rut"} defaultValue={contact?.rut||""}/></label><label>Teléfono<input name={prefix+"_phone"} type="tel" defaultValue={contact?.phone||""}/></label><label>Correo<input name={prefix+"_email"} type="email" defaultValue={contact?.email||""}/></label></>;
}
export function ContractDetailsFields({contract,includeRegion=true,includeCode=false}:{contract?:{rules?:ContactSettings|null;name?:string;code?:string|null;net_budget?:number|null;start_date?:string|null;end_date?:string|null};includeRegion?:boolean;includeCode?:boolean}){
 const rules=contract?.rules;
 return <><div className="supplierSection"><span className="supplierSectionTitle">Datos del contrato</span><div className="supplierGrid">
 {includeRegion&&<RegionField initial={rules?.region||""} required={!contract}/>}
 {includeCode&&<label>Código / ID de licitación<input name="contract_code" defaultValue={contract?.code||""}/></label>}
 <label>Fecha de inicio<input type="date" name="start_date" defaultValue={contract?.start_date||""}/></label>
 <label>Fecha de término<input type="date" name="end_date" defaultValue={contract?.end_date||""}/></label>
 <label>Presupuesto mensual autorizado (CLP netos)<input name="net_budget" type="number" min="0" step="1" defaultValue={contract?.net_budget??""}/></label>
 </div></div>{[0,1].map(i=><div key={i} className="supplierSection"><span className="supplierSectionTitle">Hito responsable {i+1} · Contrato</span><div className="supplierGrid"><ContactFields prefix={"hito_"+(i+1)} contact={rules?.contract_contacts?.[i]}/></div></div>)}</>;
}
