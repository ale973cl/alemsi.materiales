"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {registerInventoryCount} from "@/app/inventory-actions";
import DispatchContextSearch from "./DispatchContextSearch";
import {materialSearchContext,matchesDispatchContext,type DispatchTag} from "@/lib/dispatch-search";

const norm=(v:any)=>String(v||"").toLocaleLowerCase("es-CL");
const qty=(n:number)=>new Intl.NumberFormat("es-CL",{maximumFractionDigits:2}).format(n||0);
const dt=(v:string)=>v?new Intl.DateTimeFormat("es-CL",{dateStyle:"short",timeStyle:"short",timeZone:"America/Santiago"}).format(new Date(v)):"—";

export default function InventoryModule({role,onOpenMaterials}:{role:string;onOpenMaterials?:()=>void}){
 const [materials,setMaterials]=useState<any[]>([]);
 const [reserved,setReserved]=useState<Record<string,number>>({});
 const [movements,setMovements]=useState<any[]>([]);
 const [search,setSearch]=useState(""),[tags,setTags]=useState<DispatchTag[]>([]);
 const [selectedId,setSelectedId]=useState<string|null>(null);
 const [countMode,setCountMode]=useState(false);
 const [physicalInput,setPhysicalInput]=useState("");
 const physical=physicalInput.trim()===""?NaN:Number(physicalInput);
 const countInFlight=useRef(false);
 const [reason,setReason]=useState("");
 const [message,setMessage]=useState("");
 const [loading,setLoading]=useState(true);
 const [loadingKardex,setLoadingKardex]=useState(false);
 const [saving,setSaving]=useState(false);
 const canAdjust=["Admin Total","Gerencia","Admin","Operaciones","Bodega"].includes(role);

 const load=async()=>{
  setLoading(true);
  try{
   const r=await fetch("/api/inventory/context",{cache:"no-store"}),b=await r.json();
   if(!r.ok)throw new Error(b.error||"No se pudo cargar inventario");
   setMaterials(b.materials||[]);setReserved(b.reserved||{});
  }catch(e:any){setMessage(e.message||"No se pudo cargar inventario")}
  finally{setLoading(false)}
 };
 const loadKardex=async(id:string)=>{
  setLoadingKardex(true);setMovements([]);
  try{
   const r=await fetch("/api/inventory/movements?material_id="+encodeURIComponent(id),{cache:"no-store"}),b=await r.json();
   if(!r.ok)throw new Error(b.error||"No se pudo cargar Kardex");
   setMovements(b.movements||[]);
  }catch(e:any){setMessage(e.message||"No se pudo cargar Kardex")}
  finally{setLoadingKardex(false)}
 };
 useEffect(()=>{void load()},[]);
 useEffect(()=>{if(selectedId)void loadKardex(selectedId);else setMovements([])},[selectedId]);

 const allRows=useMemo(()=>materials.map(m=>{
  const stock=Number(m.stock||0),res=Math.max(0,Number(reserved[m.id]||0));
  return {...m,stock,reserved:res,available:Number(m.available??(stock-res))};
 }),[materials,reserved]);
 const rows=useMemo(()=>allRows.filter(m=>matchesDispatchContext(materialSearchContext(m),tags,search)),[allRows,search,tags]);
 const selected=allRows.find(m=>m.id===selectedId)||null;
 const entries=useMemo(()=>movements.filter(x=>Number(x.signed_quantity)>0).reduce((a,x)=>a+Number(x.signed_quantity),0),[movements]);
 const outputs=useMemo(()=>Math.abs(movements.filter(x=>Number(x.signed_quantity)<0).reduce((a,x)=>a+Number(x.signed_quantity),0)),[movements]);
 const last=movements[0]?.created_at;

 const adjust=async()=>{
  if(!selected||countInFlight.current)return;
  if(!Number.isSafeInteger(physical)||physical<0){setMessage("Ingresa unidades comerciales completas (sin decimales).");return}
  if(reason.trim().length<5){setMessage("El motivo del ajuste debe tener al menos 5 caracteres.");return}
  countInFlight.current=true;
  const form=new FormData();form.set("material_id",selected.id);form.set("physical_qty",String(physical));form.set("reason",reason.trim());
  setSaving(true);setMessage("");
  try{
   const r=await registerInventoryCount(form);
   if(!r.ok){setMessage(r.error);return}
   const difference=Number(r.difference);
   setMessage(difference===0?"Conteo confirmado: no existen diferencias.":"Ajuste registrado: "+(difference>0?"+":"")+qty(difference)+".");
   setCountMode(false);setReason("");await Promise.all([load(),loadKardex(selected.id)]);
  }catch{setMessage("No se pudo confirmar el ajuste. Revisa el Kardex antes de reintentar.")}
  finally{countInFlight.current=false;setSaving(false)}
 };

 if(selected){
  return <section className="panel inventory inventoryDetailPage">
   <div className="inventoryDetailHead"><div><button type="button" className="simpleBack" onClick={()=>{setSelectedId(null);setCountMode(false);setMessage("")}}>← Inventario</button><h2>{selected.name}</h2><p>{selected.supplier_code||"Sin código"} · {selected.presentation||selected.unit||"Sin presentación"}</p></div><span className={selected.available<0?"catalogCount negative":"catalogCount"}>Disponible {qty(selected.available)}</span></div>
   {message&&<p className="note" role="status"><b>{message}</b></p>}
   <div className="inventorySummary"><span><small>Entradas</small><b>{loadingKardex?"…":qty(entries)}</b></span><span><small>Salidas</small><b>{loadingKardex?"…":qty(outputs)}</b></span><span><small>Saldo Kardex</small><b>{qty(selected.stock)}</b></span><span><small>Reservado</small><b>{qty(selected.reserved)}</b></span><span><small>Disponible</small><b>{qty(selected.available)}</b></span></div>
   {!countMode&&<div className="inventoryDetailActions"><span>Último movimiento: <b>{loadingKardex?"Cargando…":dt(last)}</b></span>{canAdjust&&<button type="button" onClick={()=>{setCountMode(true);setPhysicalInput(String(Math.max(0,selected.stock)));setReason("");setMessage("")}}>Conteo físico / ajuste →</button>}</div>}
   {countMode?<div className="inventoryCountPage"><div><h3>Conteo físico</h3><p>Cuenta envases, cajas o paquetes comerciales completos, no su contenido. El ajuste quedará trazado.</p></div><div className="inventoryCountGrid"><label>Stock sistema<input value={qty(selected.stock)} disabled/></label><label>Conteo físico<input type="number" min="0" step="1" value={physicalInput} disabled={saving} onChange={e=>setPhysicalInput(e.target.value)}/></label><label>Diferencia<input value={Number.isFinite(physical)?qty(physical-selected.stock):"—"} disabled/></label><label className="wide">Motivo / observación<input value={reason} minLength={5} required disabled={saving} onChange={e=>setReason(e.target.value)} placeholder="Mínimo 5 caracteres"/></label></div><div className="inventoryCountActions"><button type="button" className="secondary" disabled={saving} onClick={()=>{setCountMode(false);setReason("")}}>Cancelar</button><button type="button" disabled={saving} onClick={()=>void adjust()}>{saving?"Guardando…":"Registrar conteo"}</button></div></div>:loadingKardex?<div className="empty"><b>Cargando Kardex…</b><span>Solo se solicita el historial de este material.</span></div>:<div className="kardex"><div className="krow kh"><span>Fecha</span><span>Movimiento</span><span>Cantidad</span><span>Saldo movimiento</span><span>Observación</span></div>{movements.length?movements.map((x:any)=><div className="krow" key={x.id}><span>{dt(x.created_at)}</span><span>{x.movement_type==="receipt"?"Recepción":x.movement_type==="dispatch"?"Despacho":"Ajuste"}</span><span>{qty(Number(x.quantity||0))}</span><span className={Number(x.signed_quantity)<0?"negative":""}>{Number(x.signed_quantity)>0?"+":""}{qty(Number(x.signed_quantity||0))}</span><span>{x.observation||"—"}</span></div>):<div className="empty"><b>Sin movimientos</b></div>}</div>}
  </section>;
 }

 return <section className="panel inventory">
  <div className="inventoryHead"><div><h2>Inventario de bodega</h2><p>Existencias, reservas y movimientos por material.</p>{onOpenMaterials&&<button type="button" className="inventoryMasterAccess" onClick={onOpenMaterials}>Administrar maestro de materiales →</button>}</div><span className="catalogCount">{rows.filter(x=>x.stock>0).length} materiales con stock</span></div>
  <div className="inventorySummary"><span><small>Saldo Kardex</small><b>{qty(rows.reduce((a,x)=>a+x.stock,0))}</b></span><span><small>Reservado</small><b>{qty(rows.reduce((a,x)=>a+x.reserved,0))}</b></span><span><small>Disponible</small><b>{qty(rows.reduce((a,x)=>a+x.available,0))}</b></span></div>
  <DispatchContextSearch records={allRows.map(materialSearchContext)} tags={tags} query={search} onTags={setTags} onQuery={setSearch} placeholder="Material, código, familia o presentación"/>
  {message&&<p className="note"><b>{message}</b></p>}
  {loading?<div className="empty"><b>Cargando inventario…</b></div>:<div className="stockList">{rows.map(m=><article key={m.id} className="stock"><button type="button" className="stockHead inventoryStockCompact" onClick={()=>{setSelectedId(m.id);setCountMode(false);setMessage("")}}><span><b>{m.name}</b><small>{m.supplier_code||"Sin código"} · {m.presentation||m.unit||"Sin presentación"}</small></span><span><small>Stock</small><b>{qty(m.stock)}</b></span><span><small>Reservado</small><b>{qty(m.reserved)}</b></span><span className={m.available<0?"negative":""}><small>Disponible</small><b>{qty(m.available)}</b></span><strong>Kardex →</strong></button></article>)}</div>}
 </section>;
}
