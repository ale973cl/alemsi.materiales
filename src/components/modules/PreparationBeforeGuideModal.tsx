"use client";
import {useState} from "react";
import {classifySite,preparationViolation} from "@/lib/complete-delivery-rule";
type Line={material_id:string;name:string;unit:string;pending:number;available:number;can_allocate:number};
type Suggestion={survey_id:string;installation_name:string;campaign_name:string;lines:Line[]};
export default function PreparationBeforeGuideModal({suggestion,close,confirm,busy}:{suggestion:Suggestion;close:()=>void;confirm:(lines:{material_id:string;quantity:number}[],shortfallReason?:string,mode?:"manual"|"digital")=>void;busy:boolean}){
 // Regla de cliente: se propone la instalación entera si el stock alcanza; si no, la propuesta es dejarla pendiente entera.
 // Preparar menos no se bloquea: se permite con motivo y lo que falta queda como saldo pendiente.
 const fits=suggestion.lines.every(l=>Math.floor(Number(l.can_allocate||0))>=Math.floor(Number(l.pending||0)));
 const [quantity,setQuantity]=useState<Record<string,number>>(()=>Object.fromEntries(suggestion.lines.map(l=>[l.material_id,fits?Math.floor(Number(l.pending||0)):0])));
 const [reason,setReason]=useState("");
 const [checked,setChecked]=useState(false);
 const invalid=suggestion.lines.some(l=>!Number.isSafeInteger(quantity[l.material_id])||quantity[l.material_id]<0||quantity[l.material_id]>Math.floor(l.can_allocate));
 const total=Object.values(quantity).reduce((a,b)=>a+Number(b||0),0);
 const selected=suggestion.lines.map(l=>({material_id:l.material_id,quantity:Number(quantity[l.material_id]||0)})).filter(l=>l.quantity>0);
 const check=classifySite(suggestion.lines,selected);
 const problem=preparationViolation(check,reason,suggestion.installation_name);
 return <div className="modalBg" role="dialog" aria-modal="true" aria-label="Preparar materiales por instalación">
  <div className="modal" style={{maxWidth:850,width:"94vw",maxHeight:"90vh",overflowY:"auto"}}>
   <div className="modalHead"><div><h2>Preparar materiales</h2><p>{suggestion.installation_name} · {suggestion.campaign_name}</p></div><button type="button" onClick={close} disabled={busy}>Cerrar</button></div>
   <p>Comprueba físicamente lo que separarás para esta instalación. <b>Lo preferido es que la instalación salga completa.</b> Si sale con menos, registra el motivo: lo que falta queda como saldo pendiente.</p>{!fits&&<p className="warning" role="status">El stock no alcanza para preparar esta instalación completa. Puedes dejarla pendiente entera o preparar lo disponible con su motivo.</p>}
   <div style={{overflowX:"auto"}}><table style={{borderCollapse:"collapse",width:"100%",fontSize:13}}>
    <thead><tr>{["Material","Necesidad","Disponible bodega","Cantidad preparada"].map(x=><th key={x} style={{padding:9,textAlign:"left",borderBottom:"1px solid #dbe5e9"}}>{x}</th>)}</tr></thead>
    <tbody>{suggestion.lines.map(l=><tr key={l.material_id}>
     <td style={{padding:9}}><b>{l.name}</b><small style={{display:"block"}}>{l.unit}</small></td>
     <td style={{padding:9}}>{l.pending}</td>
     <td style={{padding:9}}>{l.available}</td>
     <td style={{padding:9}}><input type="number" min={0} step="1" max={Math.floor(l.can_allocate)} value={quantity[l.material_id]??0} onChange={e=>{const x=Number(e.target.value);setQuantity(v=>({...v,[l.material_id]:Number.isFinite(x)?x:0}));setChecked(false)}} style={{width:95}}/></td>
    </tr>)}</tbody>
   </table></div>
   <div style={{marginTop:15,padding:12,background:"#f1f7f8",borderRadius:10}}><b>{total} unidades preparadas</b><small>Unidades completas. Diferencias pendientes.</small></div>
   {invalid&&<p role="alert">Ingresa cantidades enteras dentro de la disponibilidad.</p>}
   {check.kind==="partial"&&<label style={{display:"grid",gap:6,margin:"12px 0"}}><b>Motivo del faltante (obligatorio)</b><input value={reason} onChange={e=>{setReason(e.target.value);setChecked(false)}} placeholder="Ej.: el producto no apareció en bodega al preparar"/></label>}
   {problem&&<p className="warning" role="alert">{problem}</p>}
   <label style={{display:"flex",alignItems:"flex-start",gap:8,margin:"14px 0"}}><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/><span>Confirmo que verifiqué las cantidades físicas separadas para esta instalación.</span></label>
   <div style={{display:"flex",justifyContent:"flex-end",gap:10,flexWrap:"wrap"}}><button type="button" onClick={close} disabled={busy}>Cancelar</button><button type="button" disabled={busy||!checked||!selected.length||invalid||Boolean(problem)} onClick={()=>confirm(selected,check.kind==="partial"?reason.trim():undefined,"manual")}>{busy?"Registrando...":"Registro manual · generar guía"}</button><button type="button" disabled={busy||!checked||!selected.length||invalid||Boolean(problem)} onClick={()=>confirm(selected,check.kind==="partial"?reason.trim():undefined,"digital")}>Registro digital · generar guía</button></div>
  </div>
 </div>;
}
