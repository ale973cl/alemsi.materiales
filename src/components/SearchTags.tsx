"use client";
import {useId,useMemo,useState} from "react";
export type PickOption={id:string;label:string;details?:string;search?:string};
export const fold=(v:string)=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-CL").trim();
export default function SearchTags({label,options,value,onChange,multiple=true,placeholder,disabled=false}:{label:string;options:PickOption[];value:string[];onChange:(value:string[])=>void;multiple?:boolean;placeholder?:string;disabled?:boolean}){
 const [query,setQuery]=useState("");
 const [open,setOpen]=useState(false);
 const listId=useId();
 const chosen=new Set(value);
 const selected=options.filter(item=>chosen.has(item.id));
 const matches=useMemo(()=>options.filter(item=>!chosen.has(item.id)&&fold(item.label+" "+(item.details||"")+" "+(item.search||"")).includes(fold(query))).slice(0,12),[options,value,query]);
 const add=(id:string)=>{onChange(multiple?[...value.filter(x=>options.some(o=>o.id===x)),id]:[id]);setQuery("");setOpen(false)};
 const remove=(id:string)=>onChange(value.filter(x=>x!==id));
 return <div className="tagField">
   <label htmlFor={listId+"-input"}>{label}</label>
   <div className="tagFieldSelected" aria-live="polite">
     {selected.map(opt=><span className="tagChip" key={opt.id}><span title={opt.details||opt.label}>{opt.label}</span><button type="button" disabled={disabled} aria-label={"Quitar "+opt.label} onClick={()=>remove(opt.id)}>×</button></span>)}
     {selected.length===0&&<small>Sin selección</small>}
   </div>
   <div className="tagPicker">
     <input id={listId+"-input"} role="combobox" type="search" autoComplete="off" aria-autocomplete="list" aria-controls={listId+"-items"} aria-expanded={open} value={query} disabled={disabled} placeholder={placeholder||"Escribir para buscar…"} onFocus={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setOpen(true)}} onKeyDown={e=>{if(e.key==="Escape")setOpen(false);if(e.key==="Enter"&&open&&matches.length===1){e.preventDefault();add(matches[0].id)}}}/>
     {open&&<div id={listId+"-items"} role="listbox" className="tagPickerOptions">
       {matches.map(opt=><button type="button" role="option" aria-selected="false" key={opt.id} onMouseDown={e=>e.preventDefault()} onClick={()=>add(opt.id)}><strong>{opt.label}</strong>{opt.details&&<small>{opt.details}</small>}</button>)}
       {matches.length===0&&<span className="tagPickerEmpty">No hay coincidencias disponibles.</span>}
       <button type="button" className="tagPickerClose" onClick={()=>setOpen(false)}>Cerrar búsqueda</button>
     </div>}
   </div>
 </div>;
}
