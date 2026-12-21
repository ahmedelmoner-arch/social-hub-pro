import {useEffect,useId,useRef} from 'react';
import type {ReactNode} from 'react';
import {Globe2,X} from 'lucide-react';
export type Text=(en:string,ar:string)=>string;
export function Badge({color,icon}:{color:string;icon:string}){
  return <span className="badge" style={{color,background:color+'19'}} aria-hidden="true">{icon||<Globe2 size={20}/>}</span>;
}
export function IconButton({label,click,children,pressed}:{label:string;click:()=>void;children:ReactNode;pressed?:boolean}){
  return <button type="button" aria-label={label} title={label} aria-pressed={pressed} className="icon-button" onClick={click}>{children}</button>;
}
export function Modal({title,close,children,className}:{title:string;close:()=>void;children:ReactNode;className?:string}){
  const ref=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  useEffect(()=>ref.current?.showModal(),[]);
  return <dialog ref={ref} className={className} aria-labelledby={titleId} onCancel={event=>{event.preventDefault();close();}}>
    <div className="section-head"><h2 id={titleId}>{title}</h2><IconButton label="Close / إغلاق" click={close}><X size={20}/></IconButton></div>{children}
  </dialog>;
}
