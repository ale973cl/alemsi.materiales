"use client";
import {useId,useState} from "react";
import {dispatchContextOptions,sameDispatchTag,type DispatchContextRecord,type DispatchTag} from "@/lib/dispatch-search";
const names={campaign:"Campaña",client:"Cliente",contract:"Contrato",installation:"Instalación",region:"Región",guide:"Guía",route:"Ruta",material:"Producto",family:"Familia",supplier:"Proveedor",city:"Ciudad",status:"Estado",order:"OC",invoice:"Factura"};
export default function DispatchContextSearch({records,tags,query,onTags,onQuery,placeholder="Campaña, cliente, instalación o guía",scopeLabel="Buscar registros de esta etapa"}:{records:DispatchContextRecord[];tags:DispatchTag[];query:string;onTags:(v:DispatchTag[])=>void;onQuery:(v:string)=>void;placeholder?:string;scopeLabel?:string}){
 const uid=useId(),[focused,setFocused]=useState(false),[cursor,setCursor]=useState(-1);
 const options=dispatchContextOptions(records,tags,query),open=focused&&options.length>0;
 const choose=(t:DispatchTag)=>{onTags([...tags,t]);onQuery("");setCursor(-1)};
 return <section className="dispatchContextSearch" aria-label={scopeLabel}>
 <div className="dispatchContextInput"><div className="dispatchContextTags">{tags.map(t=><button type="button" key={t.kind+":"+t.id} aria-label={"Quitar "+names[t.kind]+" "+t.label} onClick={()=>onTags(tags.filter(x=>!sameDispatchTag(x,t)))}><small>{names[t.kind]}:</small> {t.label} ×</button>)}</div>
 <input type="search" role="combobox" aria-label={scopeLabel} aria-autocomplete="list" aria-expanded={open} aria-controls={uid+"-options"} aria-activedescendant={open&&cursor>=0&&cursor<options.length?uid+"-"+cursor:undefined} placeholder={placeholder} value={query} onFocus={()=>setFocused(true)} onBlur={()=>{setFocused(false);setCursor(-1)}} onChange={e=>{onQuery(e.target.value);setCursor(-1);setFocused(true)}} onKeyDown={e=>{if(e.key==="Escape"){setFocused(false);setCursor(-1)}else if(e.key==="ArrowDown"&&options.length){e.preventDefault();setFocused(true);setCursor(i=>Math.min(i+1,options.length-1))}else if(e.key==="ArrowUp"&&options.length){e.preventDefault();setCursor(i=>Math.max(0,i-1))}else if(e.key==="Enter"&&open){e.preventDefault();choose(options[Math.max(0,Math.min(cursor,options.length-1))])}}}/>
 {(tags.length>0||query)&&<button type="button" className="dispatchContextClear" onClick={()=>{onTags([]);onQuery("");setCursor(-1)}}>Limpiar</button>}</div>
 {open&&<div className="dispatchContextOptions" id={uid+"-options"} role="listbox">{options.map((t,i)=><button type="button" tabIndex={-1} role="option" aria-selected={cursor===i} id={uid+"-"+i} key={t.kind+":"+t.id} onPointerDown={e=>e.preventDefault()} onClick={()=>choose(t)}><span><b>{t.label}</b>{t.detail&&<small>{t.detail}</small>}</span><small>{names[t.kind]} +</small></button>)}</div>}
 </section>;
}
