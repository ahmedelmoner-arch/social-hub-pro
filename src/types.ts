import type {z} from 'zod';
import type {accountSchema,contentSchema,stateSchema} from '../shared/model.mjs';
export type Account = z.infer<typeof accountSchema>;
export type Entry = z.infer<typeof contentSchema>;
export type State = z.infer<typeof stateSchema>;
export type Pane = {id:string;x:number;y:number;width:number;height:number};
export type BrowserAction = 'back'|'forward'|'reload'|'home'|'zoomIn'|'zoomOut'|'external'|'fullscreen';
export type Notice = {id:string; account:string; title:string; body:string; at:number; draftId?:string};
export type ViewStatus = { id:string; kind:'loading'|'loaded'|'failed'|'external'; url?:string };
declare global {
  interface Window {
    hub?: {
      read():Promise<State>; save(state:State):Promise<void>; remove(id:string):Promise<State>;
      panes(panes:Pane[]):Promise<void>; action(id:string,action:BrowserAction):Promise<void>;
      maintenance(action:'cache'|'downloads'|'updates'|'metrics'):Promise<string>;
      onStatus(fn:(status:ViewStatus)=>void):()=>void;
      onNotice(fn:(notice:Notice)=>void):()=>void;
    };
  }
}
