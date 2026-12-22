import {createClient} from '@supabase/supabase-js';
import type {State} from './types';
import {createAuthSessionStorage} from '../shared/auth-session.mjs';

const authKey='sb-lpvcmqagvoakigszdnvg-auth-token';
const projectUrl='https://lpvcmqagvoakigszdnvg.supabase.co';
const publishableKey='sb_publishable_-1xuQUqOAt6RTQYTj_8skw_HdM-Q6KV';
export const authStorage=createAuthSessionStorage(localStorage,sessionStorage,authKey);
export const cloud=createClient(
  projectUrl,
  publishableKey,
  {auth:{storage:authStorage,storageKey:authKey,experimental:{passkey:true}}}
);
export function createInviteClient(){
  return createClient(projectUrl,publishableKey,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:authKey+'-invite'}
  });
}
export type Plan={id:string;name:string;account_limit:number;platforms:string[];price:number|null;currency:string|null;days:number;available:boolean;localai_enabled:boolean};
export type Member={user_id:string;username:string;plan_id:string;expires_at:string|null;enabled:boolean};
export type Payment={id:string;name:string;instructions:string;enabled:boolean};
export type Upgrade={id:string;user_id:string;plan_id:string;method_id:string;reference:string;price:number;currency:string;days:number;status:string;reviewed_at?:string|null;
  receipt_path:string|null;payment_verified:boolean;review_note:string|null};
export type Lead={id:string;name:string;email:string;plan_id:string;status:'new'|'contacted'|'closed';created_at:string;invited_user_id:string|null;invite_accepted_at:string|null};
export type ManagedWorkspace={
  userId:string;plan:Plan;
  read:()=>Promise<State|null>;
  save:(state:State)=>Promise<void>;
  controls:React.ReactNode;
};
export type OwnerWorkspace={
  userId:string;
  panel:React.ReactNode;
  controls:React.ReactNode;
  readWorkspace:(legacy:OwnerData)=>Promise<OwnerData>;
  saveWorkspace:(data:OwnerData)=>Promise<void>;
};
export type OwnerData=Pick<State,'accounts'|'content'>;
export function checked<T>({data,error}:{data:T;error:{message:string}|null}):T{
  if(error)throw new Error(error.message);
  return data;
}
