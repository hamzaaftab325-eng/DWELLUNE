"use client";
import {useId,useRef,type ReactNode} from "react";
export function ActionDialog({title,label,children,primary=false,drawer=false,description}:{title:string;label:string;children:ReactNode;primary?:boolean;drawer?:boolean;description?:string}){
 const id=useId(),dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
 return <><button ref={trigger} type="button" className={primary?"ow-primary ar-button":"ow-secondary ar-button"} aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>{label}</button><dialog ref={dialog} className={drawer?"ar-dialog ar-drawer":"ar-dialog"} aria-labelledby={id} onClose={()=>trigger.current?.focus()}><header className="ar-dialog-header"><div><h2 id={id}>{title}</h2>{description&&<p>{description}</p>}</div><button className="ar-close" type="button" aria-label="Close dialog" onClick={()=>dialog.current?.close()}>×</button></header><div className="ar-dialog-body">{children}</div></dialog></>;
}
