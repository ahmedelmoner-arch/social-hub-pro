import {useEffect,useId,useRef} from 'react';
import type {ReactNode} from 'react';
import {AtSign, Bot, Camera, Gamepad2, Ghost, Globe2, Mail, MessageCircle, Music2, Pin, Play, Send, X} from 'lucide-react';
import {platforms} from '../shared/model.mjs';
import type {LucideIcon} from 'lucide-react';
export type Text=(en:string,ar:string)=>string;
// Only decorate the original default glyph; custom account icons/colors stay intact.
const platformMarks:Record<string,LucideIcon>={
  Messenger:MessageCircle,Instagram:Camera,TikTok:Music2,'TikTok Studio':Music2,
  YouTube:Play,'YouTube Studio':Play,'WhatsApp Web':MessageCircle,'Telegram Web':Send,
  Threads:AtSign,Pinterest:Pin,'Snapchat Web':Ghost,Reddit:Bot,Discord:Gamepad2,Gmail:Mail
};
export function Badge({color,icon,platform}:{color:string;icon:string;platform?:string}){
  const defaults=platforms.find(item=>item.name===platform);
  const Mark=defaults?.icon===icon&&platform?platformMarks[platform]:undefined;
  return <span className="badge platform-badge" style={{color,background:'color-mix(in srgb, '+color+' 13%, white)'}} aria-hidden="true">
    {Mark?<Mark size={22} strokeWidth={2.2} fill={platform?.startsWith('YouTube')?'currentColor':'none'}/>:icon||<Globe2 size={20}/>}
  </span>;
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
