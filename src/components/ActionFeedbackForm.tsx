"use client";

import {useRef,useState,type FormEvent,type ReactNode} from "react";

type Feedback = {kind:"idle"|"pending"|"success"|"error";message:string;recoveryHref?:string};

export default function ActionFeedbackForm({action,children,submitLabel,successMessage,errorMessage,onCancel,onSaved,variant="compact"}:{
 action:(data:FormData)=>Promise<unknown>;
 children:ReactNode;
 submitLabel:string;
 successMessage:string|((data:FormData)=>string);
 errorMessage:string;
 onCancel?:()=>void;
 onSaved?:(data:FormData)=>void;
 variant?:"compact"|"editor";
}){
 const [feedback,setFeedback]=useState<Feedback>({kind:"idle",message:""});
 const submitting=useRef(false);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(submitting.current)return;
  const data=new FormData(event.currentTarget);
  submitting.current=true;
  setFeedback({kind:"pending",message:"Guardando…"});
  try{
   const result=await action(data);
   if(result&&typeof result==="object"&&"ok" in result&&result.ok===false){
    const x=result as {ok:false;message?:unknown;recoveryHref?:unknown};
    const recoveryHref=typeof x.recoveryHref==="string"&&/^\/\?vista=clientes&cliente=[\w-]+$/.test(x.recoveryHref)?x.recoveryHref:undefined;
    setFeedback({kind:"error",message:typeof x.message==="string"?x.message:errorMessage,recoveryHref});return;
   }
   setFeedback({kind:"success",message:typeof successMessage==="function"?successMessage(data):successMessage});
   onSaved?.(data);
  }catch{
   setFeedback({kind:"error",message:errorMessage});
  }finally{
   submitting.current=false;
  }
 }
 const pending=feedback.kind==="pending";
 const controls=<>{onCancel&&<button type="button" className="secondary" onClick={onCancel}>Cancelar</button>}<button type="submit">{pending?"Guardando…":submitLabel}</button></>;
 return <form className={variant==="editor"?"supplierEditor sharedActionEditor":"actionFeedbackForm"} onSubmit={submit} onChange={()=>{if(!submitting.current)setFeedback({kind:"idle",message:""});}}>
  <fieldset disabled={pending}>{variant==="editor"?<>{children}<div className="supplierActions">{controls}</div></>:<><div className="actionFeedbackFields">{children}</div>{controls}</>}</fieldset>
  <span className="actionFeedbackMessage" role="status" aria-atomic="true">{feedback.kind==="success"?feedback.message:""}</span>
  {feedback.kind==="error"&&<span className="actionFeedbackMessage" role="alert">{feedback.message}{feedback.recoveryHref&&<> <a href={feedback.recoveryHref}>Abrir ficha existente</a></>}</span>}
 </form>;
}
