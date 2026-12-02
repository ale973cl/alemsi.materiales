"use client";
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {guideSteps,readGuidePreference,recordGuidePreference,shouldShowGuide,tourStage,tourVisitKey,spotlightLayout,type GuideStep,type TourRect} from "@/lib/operational-induction";
function browserStore(){try{return window.localStorage}catch{return undefined}}
function targetFor(selector:string):HTMLElement|null{
 for(const node of document.querySelectorAll<HTMLElement>(selector)){
  const box=node.getBoundingClientRect(),style=getComputedStyle(node);
  if(box.width>0&&box.height>0&&style.visibility==="visible"&&style.display!=="none"&&!node.closest("[hidden], [inert]"))return node;
 }
 return null;
}
function continuationKey(account:string){return "alemsi:tour-continuation:"+account}
function takeContinuation(account:string,view:string){try{if(sessionStorage.getItem(continuationKey(account))!==view)return false;sessionStorage.removeItem(continuationKey(account));return true}catch{return false}}
export default function OperationalInduction({account,view,onNavigate}:{account:string;view:string;onNavigate?:(view:string)=>void}){
 const [stage,setStage]=useState(""),[ready,setReady]=useState(false),[visible,setVisible]=useState(false),[index,setIndex]=useState(0),[available,setAvailable]=useState<GuideStep[]>([]),[rect,setRect]=useState<TourRect|null>(null),[viewport,setViewport]=useState({w:0,h:0}),[panelHeight,setPanelHeight]=useState(230),[currentValue,setCurrentValue]=useState("");
 const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null),activeTarget=useRef<HTMLElement|null>(null),lastStage=useRef<string|null>(null),manual=useRef(false),wasVisible=useRef(false),continueStage=useRef(false);
 const key=tourVisitKey(view,stage);
 // Observe actual rendered controls, including pages opened within a module.
 useEffect(()=>{
  let frame=0;const refresh=()=>{const next=tourStage(view,s=>Boolean(targetFor(s))),list=guideSteps(view,next).filter(s=>targetFor(s.target));setStage(next);setAvailable(old=>old.length===list.length&&old.every((x,i)=>x.target===list[i].target)?old:list);setReady(true);};
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(refresh)};
  refresh();const observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class","hidden","style","open"]});window.addEventListener("resize",schedule);
  return()=>{observer.disconnect();window.removeEventListener("resize",schedule);cancelAnimationFrame(frame)};
 },[view]);
 useEffect(()=>{
  if(!ready||!account)return;
  const prior=lastStage.current;if(prior===key)return;
  if(prior&&(manual.current||wasVisible.current))recordGuidePreference(account,prior,false,browserStore());
  const continuing=continueStage.current||Boolean(prior&&manual.current&&wasVisible.current)||takeContinuation(account,view);continueStage.current=false;
  lastStage.current=key;manual.current=continuing;setIndex(0);setRect(null);setCurrentValue("");setVisible(Boolean(available.length&&(continuing||shouldShowGuide(readGuidePreference(account,browserStore()),key))));
 },[ready,key,account,available.length]);
 useEffect(()=>{wasVisible.current=visible},[visible]);
 useEffect(()=>{if(view!=="inicio"||!visible)return;window.dispatchEvent(new CustomEvent("alemsi:tour-graphs",{detail:true}));return()=>{window.dispatchEvent(new CustomEvent("alemsi:tour-graphs",{detail:false}));};},[view,visible]);
 const item=available[Math.min(index,Math.max(0,available.length-1))];
 const finish=useCallback((disable=false)=>{recordGuidePreference(account,key,disable,browserStore());manual.current=false;setVisible(false);setRect(null);trigger.current?.focus({preventScroll:true});},[account,key]);
 useLayoutEffect(()=>{
  if(!visible||!item)return;
  let frame=0,first=true;const measure=()=>{
   const node=targetFor(item.target);if(!node){setRect(null);return;}
   if(node!==activeTarget.current||first){activeTarget.current=node;node.scrollIntoView({block:"center",inline:"nearest",behavior:"auto"});first=false;}
   const b=node.getBoundingClientRect(),w=window.innerWidth,h=window.innerHeight;
   setCurrentValue(item.showValue?(node.getAttribute("data-tour-value")||""):"");
   const next={left:b.left,top:b.top,width:b.width,height:b.height};
   setRect(old=>old&&old.left===next.left&&old.top===next.top&&old.width===next.width&&old.height===next.height?old:next);
   setViewport(old=>old.w===w&&old.h===h?old:{w,h});
   if(panel.current)setPanelHeight(panel.current.offsetHeight);
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure)};
  measure();window.addEventListener("scroll",schedule,true);window.addEventListener("resize",schedule);window.visualViewport?.addEventListener("resize",schedule);
  const observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class","hidden","open","data-tour-value"]});
  const resize=new ResizeObserver(schedule);if(activeTarget.current)resize.observe(activeTarget.current);if(panel.current)resize.observe(panel.current);
  return()=>{window.removeEventListener("scroll",schedule,true);window.removeEventListener("resize",schedule);window.visualViewport?.removeEventListener("resize",schedule);observer.disconnect();resize.disconnect();cancelAnimationFrame(frame);activeTarget.current=null};
 },[visible,item?.target,item?.showValue]);
 useLayoutEffect(()=>{if(!visible||!panel.current)return;const node=panel.current,measure=()=>setPanelHeight(node.offsetHeight);measure();const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect()},[visible,Boolean(rect),item?.target]);
 useEffect(()=>{if(!visible)return;const escape=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.preventDefault();finish()}};window.addEventListener("keydown",escape);return()=>window.removeEventListener("keydown",escape)},[visible,finish]);
 // Late-loaded controls can start the first tour when the module becomes usable.
 useEffect(()=>{if(!ready||visible||!account||!available.length)return;if(shouldShowGuide(readGuidePreference(account,browserStore()),key)){setIndex(0);setVisible(true)}},[ready,available.length,key,visible,account]);
 const open=()=>{if(!available.length)return;manual.current=true;setIndex(0);setVisible(true)};
 const next=()=>{if(!item)return;if(item.nextView&&onNavigate){try{sessionStorage.setItem(continuationKey(account),item.nextView)}catch{}finish();onNavigate(item.nextView);return;}if(item.action==="open-campaign"){continueStage.current=true;window.dispatchEvent(new Event("alemsi:tour-new-campaign"));return;}if(index+1>=available.length)finish();else setIndex(i=>i+1);};
 if(!account||(!guideSteps(view).length&&!available.length))return null;
 const layout=rect&&viewport.w?spotlightLayout(rect,viewport.w,viewport.h,panelHeight):null;
 const h=layout?.hole;
 return <><button ref={trigger} type="button" className="inductionTrigger" aria-label="Abrir guía de este módulo" disabled={!available.length} onClick={open}><span aria-hidden="true">?</span> Guía</button>{visible&&item&&layout&&h&&createPortal(<div className="tourLayer" aria-label="Recorrido de capacitación">
  <div className="tourMask" style={{left:0,top:0,width:viewport.w,height:h.top}}/>
  <div className="tourMask" style={{left:0,top:h.top,width:h.left,height:h.height}}/>
  <div className="tourMask" style={{left:h.left+h.width,top:h.top,width:Math.max(0,viewport.w-h.left-h.width),height:h.height}}/>
  <div className="tourMask" style={{left:0,top:h.top+h.height,width:viewport.w,height:Math.max(0,viewport.h-h.top-h.height)}}/>
  <div className="tourSpotlight" style={{...h,pointerEvents:item.interactive?"none":"auto"}} aria-hidden="true"/>
  <div ref={panel} role="dialog" aria-modal="false" aria-labelledby="tour-title" className="tourPopover" style={layout.panel}>
   <div className="tourTop"><span>Guía · {Math.min(index+1,available.length)}/{available.length}</span><button type="button" aria-label="Cerrar guía" onClick={()=>finish()}>×</button></div>
   <h2 id="tour-title">{item.title}</h2><p aria-live="polite">{item.instruction}</p>{item.showValue&&currentValue&&<p className="tourCurrentValue"><strong>Valor actual: {currentValue}</strong></p>}
   <div className="tourActions"><button type="button" disabled={index===0} onClick={()=>setIndex(i=>Math.max(0,i-1))}>Anterior</button><button type="button" className="tourNext" onClick={next}>{item.nextView&&onNavigate?"Ir a Planificación":item.action==="open-campaign"?"Abrir nueva campaña":index+1>=available.length?"Finalizar":"Siguiente"}</button></div>
   <button type="button" className="tourDisable" onClick={()=>finish(true)}>No volver a mostrar</button>
  </div>
 </div>,document.body)}</>;
}
