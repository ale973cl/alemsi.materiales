"use client";
import {cloneElement,createContext,useContext,type ReactElement} from "react";
import {createPortal} from "react-dom";

// Use the shell's single back location; standalone pages keep their fallback.
export const OperationalBackContext=createContext<HTMLSpanElement|null>(null);

export function OperationalBack({children,depth}:{children:ReactElement<{className?:string}>;depth:1|2|3}){
 const slot=useContext(OperationalBackContext);
 if(!slot)return children;
 return createPortal(<span data-back-depth={depth}>{cloneElement(children,{className:"simpleBack"})}</span>,slot);
}
