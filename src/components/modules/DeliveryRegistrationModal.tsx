"use client";

import {useEffect,useMemo,useRef,useState,useTransition} from "react";
import {listDeliveryCarryover,registerDeliveryWithEmail} from "@/app/dispatch-actions";
import {OPTIONAL_DELIVERY_SIGNATURE} from "@/lib/campaign-dispatch-balance";
import {deliveryViolation} from "@/lib/complete-delivery-rule";
import {lookupDeliveryCode} from "@/app/delivery-people-actions";
import {normalizeDeliveryCode} from "@/lib/delivery-people";

type DispatchLine={id:string;required_qty:number|string;delivered_qty:number|string;pending_qty:number|string;materials?:{name?:string;unit?:string}};
type Dispatch={id:string;internal_number?:string;guide_number?:string;installations?:any;dispatch_lines:DispatchLine[]};
const n=(value:unknown)=>Number(value||0);

export default function DeliveryRegistrationModal({dispatch,close,done,allowDirectUnsigned=false}:{dispatch:Dispatch;close:()=>void;done:()=>void;allowDirectUnsigned?:boolean}){
  const optionalSignature=allowDirectUnsigned||OPTIONAL_DELIVERY_SIGNATURE;
  const [pending,start]=useTransition();
  const submitted=useRef(false);
  const [signatureOpen,setSignatureOpen]=useState(false);
  const [signatureData,setSignatureData]=useState("");
  const [withoutSignature,setWithoutSignature]=useState(allowDirectUnsigned);
  const [adjust,setAdjust]=useState(false);
  const [qty,setQty]=useState<Record<string,string>>(()=>Object.fromEntries(dispatch.dispatch_lines.map(l=>[l.id,String(n(l.required_qty))])));
  const [adjustmentReason,setAdjustmentReason]=useState("");
  const [partialCause,setPartialCause]=useState("");
  const [deliveryError,setDeliveryError]=useState("");
  const [carry,setCarry]=useState<Record<string,number>>({});
  const [useCarry,setUseCarry]=useState(false);
  const [carryReason,setCarryReason]=useState("");
  useEffect(()=>{
    if(!adjust)return;
    let current=true;
    listDeliveryCarryover(dispatch.id).then(available=>{if(current)setCarry(available)}).catch(()=>{if(current)setCarry({})});
    return()=>{current=false};
  },[adjust,dispatch.id]);
  // Entregado por: la cuenta de la sesión puede ser cualquiera (ej. Operaciones); quien entrega se identifica con su código.
  const [codeRequired,setCodeRequired]=useState(false);
  const [delivererCode,setDelivererCode]=useState("");
  const [deliverer,setDeliverer]=useState<{name:string;role?:string}|null>(null);
  const [codeMessage,setCodeMessage]=useState("");
  useEffect(()=>{let current=true;lookupDeliveryCode("").then(r=>{if(current)setCodeRequired(!!r.required)}).catch(()=>{});return()=>{current=false}},[]);
  const changeCode=(raw:string)=>{
    const digits=raw.replace(/\D/g,"").slice(0,4);
    setDelivererCode(digits);setDeliverer(null);setCodeMessage("");
    const code=normalizeDeliveryCode(digits);
    if(!code)return;
    lookupDeliveryCode(code).then(r=>{setCodeRequired(!!r.required);if(r.name)setDeliverer({name:r.name,role:r.role});else setCodeMessage(r.message||"Código no encontrado.")}).catch(()=>setCodeMessage("No se pudo validar el código. Intenta de nuevo."));
  };
  const maxFor=(l:DispatchLine)=>n(l.required_qty)+(useCarry?n(carry[l.id]):0);
  const canvas=useRef<HTMLCanvasElement>(null);
  const drawing=useRef(false);
  const hasInk=useRef(false);
  const partial=useMemo(()=>dispatch.dispatch_lines.some(l=>n(qty[l.id])<n(l.required_qty)),[dispatch.dispatch_lines,qty]);
  const excess=useMemo(()=>dispatch.dispatch_lines.some(l=>n(qty[l.id])>n(l.required_qty)),[dispatch.dispatch_lines,qty]);

  const pos=(e:any)=>{const r=canvas.current!.getBoundingClientRect();return{x:(e.clientX-r.left)*(canvas.current!.width/r.width),y:(e.clientY-r.top)*(canvas.current!.height/r.height)}};
  const begin=(e:any)=>{if(!canvas.current)return;drawing.current=true;hasInk.current=true;const p=pos(e),c=canvas.current.getContext("2d")!;c.beginPath();c.moveTo(p.x,p.y);canvas.current.setPointerCapture?.(e.pointerId);e.preventDefault()};
  const move=(e:any)=>{if(!drawing.current||!canvas.current)return;const p=pos(e),c=canvas.current.getContext("2d")!;c.lineWidth=4;c.lineCap="round";c.lineJoin="round";c.strokeStyle="#073b5c";c.lineTo(p.x,p.y);c.stroke();e.preventDefault()};
  const end=(e:any)=>{drawing.current=false;canvas.current?.releasePointerCapture?.(e.pointerId);e.preventDefault()};
  const clear=()=>{canvas.current?.getContext("2d")?.clearRect(0,0,1200,650);hasInk.current=false;setSignatureData("")};
  const registerSignature=()=>{if(!canvas.current||!hasInk.current){alert("Firma dentro del recuadro antes de registrarla.");return;}setSignatureData(canvas.current.toDataURL("image/png"));setWithoutSignature(false);setSignatureOpen(false)};
  const resetFull=()=>{setAdjust(false);setAdjustmentReason("");setPartialCause("");setDeliveryError("");setUseCarry(false);setCarryReason("");setQty(Object.fromEntries(dispatch.dispatch_lines.map(l=>[l.id,String(n(l.required_qty))])))};

  const submit=(form:FormData)=>{
    if(!signatureData&&!(optionalSignature&&withoutSignature)){alert(optionalSignature?"Registra la firma o elige «Registrar sin firma digital».":"Registra la firma de quien recibe antes de confirmar la entrega.");return;}
    if(partial&&(!partialCause||partialCause==="Dañado o en mal estado"&&!adjustmentReason.trim())){setDeliveryError("Indica el motivo de la entrega parcial; si hay daño, descríbelo.");return;}
    setDeliveryError("");
    const partialReason=[partialCause,adjustmentReason.trim()].filter(Boolean).join(": ");
    const ruleProblem=deliveryViolation(dispatch.dispatch_lines.map(l=>({pending:n(l.required_qty),delivered:Math.min(n(qty[l.id]),n(l.required_qty))})),partialReason);
    if(ruleProblem){alert(ruleProblem);return;}
    if(excess&&(!useCarry||!carryReason.trim())){alert("Indica el motivo interno del uso de sobrante.");return;}
    if(dispatch.dispatch_lines.some(l=>!String(qty[l.id]??"").trim()||!Number.isSafeInteger(Number(qty[l.id]))||Number(qty[l.id])<0||Number(qty[l.id])>maxFor(l))){alert("Entrega únicamente unidades comerciales completas sin superar lo disponible en la guía y el vehículo.");return;}
    if(codeRequired&&!deliverer){alert(codeMessage||"Ingresa el código de 4 dígitos de quien entrega.");return;}
    const lines=dispatch.dispatch_lines.map(l=>({line_id:l.id,delivered_qty:Number(qty[l.id])}));
    const baseObs=String(form.get("observations")||"").trim();
    const observations=[baseObs,partial?`AJUSTE DE ENTREGA: ${partialReason}`:""].filter(Boolean).join(" · ");
    if(submitted.current)return;submitted.current=true;
    start(async()=>{try{const result=await registerDeliveryWithEmail({dispatchId:dispatch.id,recipientName:String(form.get("recipient_name")||""),recipientRut:String(form.get("recipient_rut")||""),recipientRole:String(form.get("recipient_role")||""),recipientEmail:String(form.get("recipient_email")||""),observations,signature:withoutSignature?undefined:signatureData,withoutSignature:optionalSignature&&withoutSignature,lines,carryoverReason:excess?carryReason:undefined,delivererCode:deliverer?delivererCode:undefined});if(!result.ok){submitted.current=false;alert(result.message);return}if(result.alreadyRegistered&&result.message)alert(result.message);done()}catch(e:any){submitted.current=false;alert(e?.message||"No se pudo registrar la entrega. Revisa la conexión y vuelve a intentar.")}});
  };

  // Mientras el formulario está abierto se oculta la barra móvil fija de accesos, que tapaba el botón Confirmar.
  useEffect(()=>{document.body.classList.add("deliveryModalOpen");return()=>document.body.classList.remove("deliveryModalOpen")},[]);
  return <div className="modalBg deliveryModalBg"><div className="modal deliveryModal deliveryModalV3"><div className="modalHead"><div><h2>Registrar entrega</h2><p>{dispatch.internal_number||dispatch.guide_number} · {dispatch.installations?.name||"Instalación"}</p></div><button type="button" onClick={close}>Cerrar</button></div>
    <form action={submit} className="deliveryFormV3">
      <div className="deliveryFixedSummary"><b>Materiales de esta guía</b><p>Verifica la cantidad efectivamente entregada.</p><div style={{display:"flex",gap:8,marginTop:10,flexWrap:"wrap"}}><button type="button" onClick={resetFull} className={!adjust?"activeDeliveryMode":""}>Guía completa</button><button type="button" onClick={()=>setAdjust(true)} className={adjust?"activeDeliveryMode":""}>Ajustar cantidades</button></div></div>
      {adjust&&Object.values(carry).some(q=>q>0)&&<label className="deliveryAdjustmentReason"><span><input type="checkbox" checked={useCarry} onChange={e=>{setUseCarry(e.target.checked);if(!e.target.checked)setQty(v=>Object.fromEntries(dispatch.dispatch_lines.map(l=>[l.id,n(v[l.id])>n(l.required_qty)?String(n(l.required_qty)):v[l.id]])))}}/> Usar sobrante de una parada anterior</span>{useCarry&&<small>El motivo y el origen no aparecen en la guía del cliente.</small>}</label>}
      <div className="deliveryLines deliveryLinesReadOnly">{dispatch.dispatch_lines.map(l=><div className="deliveryReadOnlyLine" key={l.id}><span><b>{l.materials?.name||"Material"}</b><small>{l.materials?.unit||""} · Guía: {n(l.required_qty)}{useCarry&&carry[l.id]>0?(" · Sobrante: "+carry[l.id]):""}</small></span>{adjust?<input aria-label={`Cantidad entregada ${l.materials?.name||"material"}`} type="number" min="0" max={maxFor(l)} step="1" value={qty[l.id]??String(n(l.required_qty))} onChange={e=>setQty(v=>({...v,[l.id]:e.target.value}))}/>:<strong>{n(l.required_qty)} {l.materials?.unit||""}</strong>}</div>)}</div>
      {excess&&<label className="deliveryAdjustmentReason"><b>Justificación interna</b><textarea maxLength={500} value={carryReason} onChange={e=>setCarryReason(e.target.value)} placeholder="Ej.: sobrante de una entrega anterior" required/></label>}
      {adjust&&partial&&<div className="deliveryAdjustmentReason"><label><b>Motivo de la entrega parcial</b><select required value={partialCause} onChange={e=>{setPartialCause(e.target.value);setDeliveryError("");}}><option value="">Seleccionar motivo</option><option>Exceso de material en la instalación</option><option>No estaba todo el material previsto en la camioneta</option><option>Dañado o en mal estado</option></select></label><label><b>{partialCause==="Dañado o en mal estado"?"Describe el daño (obligatorio)":"Detalle (opcional)"}</b><textarea value={adjustmentReason} onChange={e=>setAdjustmentReason(e.target.value)} maxLength={500} required={partialCause==="Dañado o en mal estado"}/></label></div>}
      {partial&&<div className="deliveryPendingWarning"><b>La guía quedará como entrega parcial.</b><span>Registra el motivo. Lo no entregado queda como saldo pendiente de esta guía, por regularizar.</span></div>}
      <div className="deliveryFields"><input name="recipient_name" required placeholder="Nombre de quien recibe"/><input name="recipient_rut" required placeholder="RUT de quien recibe"/><input name="recipient_role" placeholder="Cargo / receptor"/><input type="email" name="recipient_email" required placeholder="Correo de quien recibe (para enviar respaldo)"/><textarea name="observations" placeholder="Observaciones generales de la entrega"/></div>
      <div className="signatureLaunch"><div><b>Firma de recepción</b><small>{signatureData?"Firma registrada.":"Firma de recepción."}</small></div><button type="button" onClick={()=>setSignatureOpen(true)}>{signatureData?"Ver / repetir firma":"Firmar en pantalla"}</button></div>
      {optionalSignature&&<label><input type="checkbox" checked={withoutSignature} onChange={e=>{setWithoutSignature(e.target.checked);if(e.target.checked)setSignatureData("");}}/> Registrar sin firma digital{allowDirectUnsigned&&<small style={{display:"block"}}>Conserva la guía firmada en papel como respaldo para digitalizar posteriormente.</small>}</label>}
      {signatureData&&!withoutSignature&&<div className="signaturePreview"><img src={signatureData} alt="Firma registrada"/><span>Firma registrada</span></div>}
      {codeRequired&&<label className="delivererCode"><span><b>Código de quien entrega</b><small>4 dígitos. Queda en la guía como «Entregado por».</small></span><input aria-label="Código de quien entrega" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} value={delivererCode} onChange={e=>changeCode(e.target.value)} placeholder="0000"/>{deliverer?<strong className="delivererFound">Entregado por: {deliverer.name}{deliverer.role?` · ${deliverer.role}`:""}</strong>:codeMessage?<em className="delivererMissing">{codeMessage}</em>:null}</label>}
      {deliveryError&&<p role="alert" className="deliveryPendingWarning">{deliveryError}</p>}
      <div className="deliveryStickyAction"><button className="deliveryConfirm" disabled={pending}>{pending?"Registrando...":partial?"Confirmar entrega parcial y guardar":"Confirmar entrega y guardar respaldo"}</button></div>
    </form>
    {signatureOpen&&<div className="signatureFullscreen"><div className="signatureFullscreenCard"><div className="signatureFullscreenHead"><div><b>Firma de quien recibe</b><small>Firme dentro del recuadro y luego pulse “Registrar firma”.</small></div><button type="button" onClick={()=>setSignatureOpen(false)}>Cancelar</button></div><canvas ref={canvas} width="1200" height="650" onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} className="signatureBigCanvas"/><div className="signatureFullscreenActions"><button type="button" onClick={clear}>Limpiar</button><button type="button" className="signatureSave" onClick={registerSignature}>Registrar firma</button></div></div></div>}
    <style jsx>{`.deliveryModalBg{align-items:center;z-index:90!important}.deliveryModalV3{display:flex;flex-direction:column;max-height:92dvh;overflow:hidden}.deliveryFormV3{overflow-y:auto;overscroll-behavior:contain;padding-bottom:0}.deliveryFixedSummary{padding:12px 14px;border:1px solid #c8dce8;border-radius:12px;background:#f7fbfc;margin-bottom:12px}.deliveryFixedSummary p{margin:5px 0 0;color:#607887}.activeDeliveryMode{background:#0b526f!important;color:#fff!important}.deliveryLinesReadOnly{display:grid;gap:7px;margin-bottom:14px}.deliveryReadOnlyLine{display:flex;justify-content:space-between;gap:16px;align-items:center;border:1px solid #dce8ed;border-radius:10px;padding:10px 12px}.deliveryReadOnlyLine span{display:grid}.deliveryReadOnlyLine small{color:#607887}.deliveryReadOnlyLine strong{white-space:nowrap}.deliveryReadOnlyLine input{width:90px;text-align:right}.deliveryAdjustmentReason{display:grid;gap:6px;border:1px solid #e8c995;background:#fffaf0;padding:12px;border-radius:12px;margin-bottom:10px}.deliveryAdjustmentReason textarea{min-height:76px}.deliveryPendingWarning{display:grid;gap:3px;border:1px solid #e8c995;background:#fff8e6;padding:10px 12px;border-radius:10px;margin-bottom:12px}.deliveryPendingWarning span{font-size:12px;color:#6b5a36}.signatureLaunch{display:flex;justify-content:space-between;gap:14px;align-items:center;border:1px dashed #7ea8b8;border-radius:12px;padding:14px;margin:14px 0}.signatureLaunch div{display:grid;gap:3px}.signatureLaunch small{color:#607887}.signaturePreview{display:flex;align-items:center;gap:12px;border:1px solid #c8dce8;border-radius:12px;padding:8px 12px;margin-bottom:12px;background:#f7fbfc}.signaturePreview img{width:150px;height:52px;object-fit:contain;background:#fff;border-radius:8px}.signaturePreview span{font-weight:700;color:#0b526f}.delivererCode{display:grid;grid-template-columns:1fr 110px;gap:6px 12px;align-items:center;border:1px solid #c8dce8;border-radius:12px;padding:12px;margin:0 0 12px;background:#f7fbfc}.delivererCode span{display:grid;gap:2px}.delivererCode small{color:#607887}.delivererCode input{font-size:22px;letter-spacing:6px;text-align:center;min-height:46px}.delivererFound{grid-column:1/-1;color:#07594f}.delivererMissing{grid-column:1/-1;color:#9a3412;font-style:normal}.deliveryStickyAction{position:sticky;bottom:0;z-index:5;background:#fff;padding:10px 0 calc(10px + env(safe-area-inset-bottom));box-shadow:0 -8px 16px rgba(255,255,255,.95)}.deliveryStickyAction .deliveryConfirm{width:100%;min-height:50px}.signatureFullscreen{position:fixed;inset:0;z-index:9999;background:rgba(8,29,43,.82);display:flex;align-items:center;justify-content:center;padding:3dvh 3vw}.signatureFullscreenCard{width:min(1200px,94vw);height:min(860px,92dvh);background:#fff;border-radius:16px;padding:14px;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:12px;box-sizing:border-box}.signatureFullscreenHead,.signatureFullscreenActions{display:flex;justify-content:space-between;gap:10px;align-items:center}.signatureFullscreenHead div{display:grid;gap:3px}.signatureFullscreenHead small{color:#607887}.signatureBigCanvas{width:100%;height:100%;min-height:0;border:2px dashed #7ea8b8;border-radius:12px;background:#fff;touch-action:none;box-sizing:border-box}.signatureFullscreenActions{justify-content:flex-end}.signatureSave{background:#0b526f!important;color:#fff!important}@media(max-width:700px){.deliveryModalBg{padding:0!important;align-items:stretch!important}.deliveryModalV3{width:100vw!important;max-width:none!important;height:100dvh!important;max-height:100dvh!important;border-radius:0!important;margin:0!important;padding:12px!important;box-sizing:border-box}.deliveryFormV3{padding-bottom:0}.signatureFullscreen{padding:0}.signatureFullscreenCard{width:100vw;height:100dvh;border-radius:0;padding:10px}.signatureFullscreenHead{align-items:flex-start}.signatureFullscreenHead b{font-size:18px}.signatureFullscreenActions{padding-bottom:calc(4px + env(safe-area-inset-bottom))}.signatureFullscreenActions button{min-height:50px;padding:0 18px}.signatureLaunch{align-items:stretch;flex-direction:column}.signatureLaunch button{min-height:46px}.signaturePreview img{width:120px}.deliveryStickyAction{padding-bottom:calc(12px + env(safe-area-inset-bottom))}}`}</style>
  </div></div>;
}