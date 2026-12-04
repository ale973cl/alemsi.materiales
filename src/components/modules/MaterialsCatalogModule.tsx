"use client";
import {OperationalBack} from "@/components/OperationalBack";
import {Fragment,useEffect,useMemo,useState} from "react";
import {useRouter} from "next/navigation";
import DispatchContextSearch from "./DispatchContextSearch";
import {matchesDispatchContext,type DispatchTag,type DispatchContextRecord} from "@/lib/dispatch-search";
import {importMaterialMasterCsv} from "@/app/material-csv-actions";
import {updateMaterialNetPrice} from "@/app/material-price-actions";
import {createMaterialConfigured,getMaterialConfiguration,updateMaterialConfiguration} from "@/app/material-config-actions";

export type MaterialCatalogRow={id?:string;family?:string|null;supplier?:string|null;supplier_code?:string|null;product?:string|null;presentation?:string|null;unit?:string|null;net_value?:number|string|null;availability?:number|string|null;duplicate_count?:number};
type Supplier={id:string;legal_name:string;fantasy_name?:string|null;rut?:string|null;active:boolean};
type MaterialLink={supplier_id:string;priority:number|null;supplier_code?:string|null};
const text=(v:unknown)=>String(v??"").trim();
const normalized=(v:unknown)=>text(v).toLocaleLowerCase("es-CL");
const money=(v:unknown)=>{const n=Number(v);return Number.isFinite(n)?new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(n):"—"};
const quantity=(v:unknown)=>{const n=Number(v);return Number.isFinite(n)?new Intl.NumberFormat("es-CL",{maximumFractionDigits:2}).format(n):"0"};
const supplierLabel=(s:Supplier)=>{const fantasy=text(s.fantasy_name),legal=text(s.legal_name);return fantasy&&normalized(fantasy)!==normalized(legal)?`${fantasy} — ${legal}`:(fantasy||legal)};

function SupplierFields({suppliers,prefix,defaults}:{suppliers:Supplier[];prefix:string;defaults?:Record<number,{supplier_id?:string;supplier_code?:string}>}){
 return <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10,gridColumn:"1 / -1",width:"100%",minWidth:0}}>
  {[1,2,3].map(priority=><div key={priority} style={{display:"grid",gap:6,padding:10,border:"1px solid #d6e5e8",borderRadius:10,background:"#fff",minWidth:0,overflow:"hidden"}}>
   <label style={{display:"grid",gap:5,minWidth:0}}>Proveedor {priority===1?"primario":priority===2?"secundario":"tercero"}
    <select name={`${prefix}supplier_${priority}`} defaultValue={defaults?.[priority]?.supplier_id||""} style={{width:"100%",maxWidth:"100%",minWidth:0,boxSizing:"border-box"}}>
     <option value="">Sin asignar</option>{suppliers.map(s=><option key={s.id} value={s.id}>{supplierLabel(s)}{s.rut?` · ${s.rut}`:""}</option>)}
    </select>
   </label>
   <label style={{display:"grid",gridTemplateColumns:"auto minmax(0,1fr)",alignItems:"center",gap:8,minWidth:0}}>Código proveedor<input name={`${prefix}supplier_code_${priority}`} defaultValue={defaults?.[priority]?.supplier_code||""} placeholder="Código del proveedor" style={{width:"100%",maxWidth:"100%",minWidth:0,boxSizing:"border-box"}}/></label>
  </div>)}
 </div>
}

export default function MaterialsCatalogModule({rows,sourceCount,error}:{rows:MaterialCatalogRow[];sourceCount:number;error?:string|null}){
 const router=useRouter();
 const [query,setQuery]=useState(""),[tags,setTags]=useState<DispatchTag[]>([]),[page,setPage]=useState(0);
 const [screen,setScreen]=useState<"list"|"create"|"import"|"config"|"price">("list");
 const [editing,setEditing]=useState<string|null>(null),[saving,setSaving]=useState(false),[message,setMessage]=useState(""),[localPrices,setLocalPrices]=useState<Record<string,number>>({});
 const [suppliers,setSuppliers]=useState<Supplier[]>([]),[configId,setConfigId]=useState<string|null>(null),[configMaterial,setConfigMaterial]=useState<any>(null),[configLinks,setConfigLinks]=useState<Record<number,{supplier_id?:string;supplier_code?:string}>>({}),[loadingConfig,setLoadingConfig]=useState(false);
 useEffect(()=>{fetch("/api/suppliers").then(r=>r.json()).then(data=>setSuppliers((data.suppliers||[]).filter((s:Supplier)=>s.active))).catch(()=>setSuppliers([]))},[]);
 const indexed=useMemo(()=>rows.map((r,i)=>{const key=r.id||"catalog-"+i;const facet=(kind:DispatchTag["kind"],id:string,label:string,detail?:string):DispatchTag[]=>id&&label?[{kind,id,label,detail}]:[];const context:DispatchContextRecord={text:[r.family,r.supplier,r.supplier_code,r.product,r.presentation,r.unit].map(text).join(" "),tags:[...facet("material",key,text(r.product),[r.supplier_code,r.presentation,r.supplier].map(text).filter(Boolean).join(" · ")),...facet("family",text(r.family),text(r.family)),...facet("supplier",text(r.supplier),text(r.supplier))]};return {r,key,context}}),[rows]);
 const records=useMemo(()=>indexed.map(x=>x.context),[indexed]);
 const filtered=useMemo(()=>indexed.filter(x=>matchesDispatchContext(x.context,tags,query)),[indexed,tags,query]);
 const pageSize=12,pages=Math.max(1,Math.ceil(filtered.length/pageSize)),activePage=Math.min(page,pages-1);
 const editingRow=rows.find(r=>r.id===editing)||null;
 const back=()=>{setScreen("list");setEditing(null);setConfigId(null);setConfigMaterial(null);setMessage("")};

 async function savePrice(formData:FormData){
  setSaving(true);setMessage("Guardando...");
  try{
   const result=await updateMaterialNetPrice(formData);
   if(!result?.ok){setMessage(result?.error||"No fue posible actualizar el precio");return}
   if(result.material_id)setLocalPrices(current=>({...current,[result.material_id]:Number(result.new_price||0)}));
   setMessage(result.message||"Precio actualizado correctamente");
   router.refresh();
   setTimeout(()=>back(),250);
  }catch(err:any){setMessage(err?.message||"No fue posible actualizar el precio")}
  finally{setSaving(false)}
 }
 async function createConfigured(formData:FormData){
  setSaving(true);setMessage("Guardando producto...");
  try{
   const normalizedForm=new FormData();for(const [k,v] of formData.entries())normalizedForm.set(k.replace(/^new_/,""),v);
   const result=await createMaterialConfigured(normalizedForm);setMessage(result.message);router.refresh();setTimeout(()=>back(),250);
  }catch(err:any){setMessage(err?.message||"No fue posible crear el producto")}
  finally{setSaving(false)}
 }
 async function importMaster(formData:FormData){
  setSaving(true);setMessage("Validando y actualizando maestro...");
  try{const result=await importMaterialMasterCsv(formData);setMessage(result?.message||"Maestro actualizado correctamente");router.refresh();setTimeout(()=>back(),250)}
  catch(err:any){setMessage(err?.message||"No fue posible procesar el CSV")}
  finally{setSaving(false)}
 }
 async function openConfig(materialId:string){
  setScreen("config");setConfigId(materialId);setConfigMaterial(null);setConfigLinks({});setLoadingConfig(true);setMessage("");
  try{
   const result=await getMaterialConfiguration(materialId);
   const links:Record<number,{supplier_id?:string;supplier_code?:string}>={};
   for(const link of (result.links||[]) as MaterialLink[]){if(link.priority&&link.priority>=1&&link.priority<=3)links[link.priority]={supplier_id:link.supplier_id,supplier_code:text(link.supplier_code)}}
   setConfigMaterial(result.material);setConfigLinks(links);
  }catch(err:any){setMessage(err?.message||"No fue posible cargar la configuración")}
  finally{setLoadingConfig(false)}
 }
 async function saveConfig(formData:FormData){
  setSaving(true);setMessage("Guardando configuración...");
  try{const result=await updateMaterialConfiguration(formData);setMessage(result.message);router.refresh();setTimeout(()=>back(),250)}
  catch(err:any){setMessage(err?.message||"No fue posible guardar la configuración")}
  finally{setSaving(false)}
 }

 if(screen==="create")return <section className="panel materialCatalog"><div className="materialDedicatedHead"><div><OperationalBack depth={2}><button type="button" className="simpleBack" onClick={back}>← Materiales</button></OperationalBack><h2>Nuevo producto</h2></div></div>{message&&<p className="note">{message}</p>}<form action={createConfigured} className="adminForm materialForm"><input name="new_family" required placeholder="Familia"/><input name="new_name" required placeholder="Producto"/><input name="new_presentation" placeholder="Presentación (ej.: bidón 5 L)"/><input name="new_unit" placeholder="Unidad comercial (ej.: bidón)"/><input name="new_current_net_price" type="number" min="0" step="1" placeholder="Valor neto"/><SupplierFields suppliers={suppliers} prefix="new_"/><div className="dedicatedActions"><button type="button" className="secondary" disabled={saving} onClick={back}>Cancelar</button><button disabled={saving}>{saving?"Guardando…":"Guardar producto y proveedores"}</button></div></form></section>;

 if(screen==="import")return <section className="panel materialCatalog"><div className="materialDedicatedHead"><div><OperationalBack depth={2}><button type="button" className="simpleBack" onClick={back}>← Materiales</button></OperationalBack><h2>Actualizar maestro por CSV</h2></div></div>{message&&<p className="note">{message}</p>}<form action={importMaster} className="adminForm csvForm"><label>Archivo CSV editado<input name="file" type="file" accept=".csv,text/csv" required disabled={saving}/></label><small>Con material_id válido actualiza esa ficha. Sin material_id crea un producto nuevo. Si un ID o proveedor no se reconoce, el proceso se detiene para revisión.</small><div className="dedicatedActions"><button type="button" className="secondary" disabled={saving} onClick={back}>Cancelar</button><button disabled={saving}>{saving?"Procesando…":"Validar y actualizar maestro"}</button></div></form></section>;

 if(screen==="price"&&editingRow&&editingRow.id){
  const currentPrice=localPrices[editingRow.id]!==undefined?localPrices[editingRow.id]:Number(editingRow.net_value||0);
  return <section className="panel materialCatalog"><div className="materialDedicatedHead"><div><OperationalBack depth={2}><button type="button" className="simpleBack" onClick={back}>← Materiales</button></OperationalBack><h2>Editar precio</h2><p>{text(editingRow.product)||"Producto"} · {text(editingRow.presentation)||text(editingRow.unit)||"Sin presentación"}</p></div><span className="catalogCount">{money(currentPrice)}</span></div>{message&&<p className="note">{message}</p>}<form action={savePrice} className="adminForm materialPriceForm"><input type="hidden" name="material_id" value={editingRow.id}/><label>Nuevo valor neto<input name="new_price" type="number" min="0" step="1" required defaultValue={currentPrice}/></label><label>Motivo del cambio<input name="reason" required placeholder="Motivo obligatorio"/></label><div className="dedicatedActions"><button type="button" className="secondary" disabled={saving} onClick={back}>Cancelar</button><button disabled={saving}>{saving?"Guardando…":"Guardar precio"}</button></div></form></section>;
 }

 if(screen==="config"&&configId)return <section className="panel materialCatalog"><div className="materialDedicatedHead"><div><OperationalBack depth={2}><button type="button" className="simpleBack" onClick={back}>← Materiales</button></OperationalBack><h2>Configurar material</h2><p>Precio neto por unidad comercial.</p></div></div>{message&&<p className="note">{message}</p>}{loadingConfig?<div className="empty"><b>Cargando configuración…</b></div>:configMaterial?<form action={saveConfig} className="adminForm materialForm"><input type="hidden" name="material_id" value={configId}/><input name="family" required defaultValue={text(configMaterial.family)} placeholder="Familia"/><input name="name" required defaultValue={text(configMaterial.name)} placeholder="Producto"/><input name="presentation" defaultValue={text(configMaterial.presentation)} placeholder="Presentación"/><input name="unit" defaultValue={text(configMaterial.unit)} placeholder="Unidad"/><SupplierFields suppliers={suppliers} prefix="" defaults={configLinks}/><div className="dedicatedActions"><button type="button" className="secondary" disabled={saving} onClick={back}>Cancelar</button><button disabled={saving}>{saving?"Guardando…":"Guardar configuración"}</button></div></form>:<div className="empty"><b>No se pudo cargar la ficha</b></div>}</section>;

 return <section className="panel materialCatalog">
  <div className="catalogCompactHead"><h2>Maestro de materiales</h2><small>{filtered.length} de {rows.length} productos</small></div>
  {sourceCount>rows.length&&<p className="catalogCompactNote">{sourceCount-rows.length} repeticiones consolidadas en fichas únicas.</p>}
  <div className="masterActions catalogCompactActions"><button type="button" onClick={()=>setScreen("create")}>+ Nuevo producto</button><button type="button" onClick={()=>setScreen("import")}>Actualizar / cargar CSV</button><a href="/api/materials/export" download>Descargar maestro completo</a><a href="/plantilla-maestro-materiales.csv" download>Plantilla para nuevos</a></div>
  {message&&<p className="note" role="status">{message}</p>}
  <DispatchContextSearch records={records} tags={tags} query={query} onTags={v=>{setTags(v);setPage(0)}} onQuery={v=>{setQuery(v);setPage(0)}} placeholder="Producto, código, familia o proveedor" scopeLabel="Buscar en maestro de materiales"/>
  {error?<div className="empty"><b>No fue posible cargar el maestro</b><span>{error}</span></div>:!filtered.length?<div className="empty"><b>Sin coincidencias</b></div>:<div className="catalogCompactList" aria-label="Materiales">
   <div className="catalogCompactColumns"><span>Producto / código</span><span>Proveedor / familia</span><span>Valor neto</span><span>Stock</span><span>Acciones</span></div>
   {filtered.slice(activePage*pageSize,(activePage+1)*pageSize).map(({r,key})=>{const currentPrice=r.id&&localPrices[r.id]!==undefined?localPrices[r.id]:r.net_value;return <article key={key} className="catalogCompactRow"><div className="catalogProduct"><b>{text(r.product)||"Sin nombre"}</b><small>{[r.presentation,r.unit,r.supplier_code? "Cód. "+r.supplier_code:""].map(text).filter(Boolean).join(" · ")||"Sin presentación"}</small></div><div className="catalogSupplier"><span>{text(r.supplier)||"Sin proveedor"}</span><small>{text(r.family)||"Sin familia"}</small></div><div className="catalogNumeric"><small>Valor neto</small><b>{currentPrice==null||currentPrice===""?"—":money(currentPrice)}</b></div><div className="catalogNumeric"><small>Stock</small><b className={"availability "+(Number(r.availability)>0?"positive":"zero")}>{r.availability==null||r.availability===""?"—":quantity(r.availability)}</b></div><div className="catalogRowActions">{r.id&&<><button type="button" onClick={()=>{setEditing(r.id!);setScreen("price");setMessage("")}}>Precio</button><button type="button" onClick={()=>void openConfig(r.id!)}>Configurar</button></>}</div></article>})}
  </div>}
  {!error&&<div className="catalogCompactPager"><small>{filtered.length} productos · {activePage+1}/{pages}</small><button type="button" disabled={activePage===0} onClick={()=>setPage(activePage-1)}>Anterior</button><button type="button" disabled={activePage+1>=pages} onClick={()=>setPage(activePage+1)}>Siguiente</button></div>}

 </section>;
}
