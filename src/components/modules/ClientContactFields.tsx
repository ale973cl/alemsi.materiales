"use client";
import {useEffect,useId,useRef,useState,type KeyboardEvent} from "react";
import {canonicalRegion,chileRegions,regionNames} from "@/lib/chile-regions";
import {configuredMonthlyBudget} from "@/lib/client-budget-record";
export type ResponsibleContact={name?:string|null;rut?:string|null;phone?:string|null;email?:string|null};
export type ContactSettings={contract_contacts?:ResponsibleContact[];region?:string|null;commune?:string|null;material_budget_configured?:boolean};
const searchText=(s:string)=>s.toLocaleLowerCase("es-CL").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
function SearchableChoice({label,name,options,initial="",required=false,disabled=false,onSelect}:{label:string;name:string;options:string[];initial?:string;required?:boolean;disabled?:boolean;onSelect?:(value:string)=>void}){
 const id=useId(),ref=useRef<HTMLInputElement>(null),[selected,setSelected]=useState(initial),[query,setQuery]=useState(initial),[open,setOpen]=useState(false),[active,setActive]=useState(0);
 const all=initial&&!options.includes(initial)?[initial,...options]:options;
 const term=searchText(query===selected?"":query);
 const matches=all.filter(v=>searchText(v).includes(term));
 useEffect(()=>{ref.current?.setCustomValidity(!disabled&&query.trim()!==""&&!selected?"Selecciona una opción del listado.":"");},[query,selected,disabled]);
 function choose(value:string){setQuery(value);setSelected(value);setOpen(false);setActive(0);onSelect?.(value);ref.current?.setCustomValidity("");}
 function change(value:string){setQuery(value);setSelected("");setOpen(true);setActive(0);ref.current?.setCustomValidity(value.trim()?"Selecciona una opción del listado.":"");onSelect?.("");}
 function handleKey(e:KeyboardEvent<HTMLInputElement>){
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){
   e.preventDefault();setOpen(true);
   if(!open){setActive(0);return;}
   setActive(i=>Math.max(0,Math.min(matches.length-1,i+(e.key==="ArrowDown"?1:-1))));
  }else if(e.key==="Enter"&&open&&matches[active]){
   e.preventDefault();choose(matches[active]);
  }else if(e.key==="Escape"&&open){e.preventDefault();setOpen(false);}
 }
 return <div style={{minWidth:0,position:"relative"}}>
  <label htmlFor={id}>{label}</label>
  <input type="hidden" name={name} value={selected} disabled={disabled}/>
  <input id={id} ref={ref} role="combobox" aria-autocomplete="list" aria-controls={id+"-list"} aria-expanded={open&&!disabled} aria-activedescendant={open&&matches[active]?id+"-option-"+active:undefined}
   required={required&&!disabled} disabled={disabled} autoComplete="off" placeholder={disabled?"Selecciona una región primero":"Escribe para buscar…"} value={query}
   onChange={e=>change(e.target.value)} onFocus={()=>{setOpen(true);setActive(0)}} onBlur={()=>setOpen(false)} onKeyDown={handleKey} style={{width:"100%"}}/>
  {open&&!disabled&&<ul id={id+"-list"} role="listbox" aria-label={label} style={{position:"absolute",left:0,right:0,top:"100%",zIndex:30,listStyle:"none",padding:4,margin:"3px 0",maxHeight:192,overflowY:"auto",border:"1px solid #93b7c6",borderRadius:8,background:"#fff",boxShadow:"0 8px 20px #0b2f4a22"}}>
   {matches.map((v,i)=><li id={id+"-option-"+i} key={v} role="option" aria-selected={i===active} onMouseEnter={()=>setActive(i)} onPointerDown={e=>{e.preventDefault();choose(v)}} onClick={()=>choose(v)}
    style={{padding:"9px 10px",borderRadius:5,cursor:"pointer",color:"#173650",background:i===active?"#e4f5f1":"white"}}>{v}</li>)}
   {!matches.length&&<li style={{padding:10,color:"#516a78"}}>Sin coincidencias. Prueba otra palabra.</li>}
  </ul>}
 </div>;
}
export function RegionField({name="region",initial="",required=false,label="Región del contrato"}:{name?:string;initial?:string|null;required?:boolean;label?:string}){
 return <SearchableChoice label={label} name={name} options={regionNames} initial={canonicalRegion(initial)} required={required}/>;
}
export function LocationFields({regionName="region",cityName="city",communeName="commune",initialRegion="",initialCity="",initialCommune="",required=false}:{regionName?:string;cityName?:string;communeName?:string;initialRegion?:string|null;initialCity?:string|null;initialCommune?:string|null;required?:boolean}){
 const orig=canonicalRegion(initialRegion);
 const [region,setRegion]=useState(orig);
 return <><SearchableChoice label="Región" name={regionName} options={regionNames} initial={orig} required={required} onSelect={setRegion}/>
  <label>Ciudad<input name={cityName} defaultValue={initialCity||""}/></label>
  <SearchableChoice key={region} label="Comuna" name={communeName} options={chileRegions[region]||[]} initial={region===orig?initialCommune||"":""} required={required} disabled={!region}/></>;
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
 <label>Presupuesto mensual autorizado (CLP netos)<input name="net_budget" type="number" min="0" step="1" defaultValue={contract?configuredMonthlyBudget(contract)??"":""} placeholder="Sin configurar"/></label>
 </div></div>{[0,1].map(i=><div key={i} className="supplierSection"><span className="supplierSectionTitle">{i===0?"ITO responsable del contrato":"Segundo ITO (opcional)"}</span><div className="supplierGrid"><ContactFields prefix={"hito_"+(i+1)} contact={rules?.contract_contacts?.[i]}/></div></div>)}</>;
}
