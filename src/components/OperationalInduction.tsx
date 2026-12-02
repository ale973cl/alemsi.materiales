"use client";
import {useEffect,useRef,useState} from "react";
import {guideSteps,readGuidePreference,recordGuidePreference,shouldShowGuide} from "@/lib/operational-induction";
function browserStore(){try{return window.localStorage}catch{return undefined}}
export default function OperationalInduction({account,view}:{account:string;view:string}){
 const steps=guideSteps(view),[visible,setVisible]=useState(false),[index,setIndex]=useState(0);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{setIndex(0);setVisible(Boolean(account&&guideSteps(view).length&&shouldShowGuide(readGuidePreference(account,browserStore()),view)));},[account,view]);
 useEffect(()=>{if(visible&&!dialog.current?.open)dialog.current?.showModal();},[visible]);
 function finish(disable=false){recordGuidePreference(account,view,disable,browserStore());dialog.current?.close();setVisible(false);}
 if(!account||!steps.length)return null;
 const item=steps[Math.min(index,steps.length-1)];
 return <><button type="button" className="inductionTrigger" aria-label="Abrir guía de este módulo" onClick={()=>{setIndex(0);setVisible(true)}}><span aria-hidden="true">?</span> Guía</button>{visible&&<dialog ref={dialog} className="inductionDialog" aria-labelledby="induction-title" onCancel={e=>{e.preventDefault();finish()}}><div className="inductionTop"><span>Inducción · {index+1}/{steps.length}</span><button type="button" aria-label="Cerrar guía" onClick={()=>finish()}>×</button></div><h2 id="induction-title">{item.title}</h2><p>{item.instruction}</p><progress aria-label="Avance de la guía" max={steps.length} value={index+1}/><div className="inductionActions"><button type="button" disabled={index===0} onClick={()=>setIndex(i=>Math.max(0,i-1))}>Anterior</button><button type="button" className="inductionNext" onClick={()=>index+1===steps.length?finish():setIndex(i=>i+1)}>{index+1===steps.length?"Finalizar":"Siguiente"}</button></div><button type="button" className="inductionDisable" onClick={()=>finish(true)}>No volver a mostrar</button></dialog>}</>;
}
