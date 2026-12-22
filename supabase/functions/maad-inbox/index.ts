import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
import {corsHeaders} from 'npm:@supabase/supabase-js@2.121.0/cors';
import {resolveInboxAddress} from './address.mjs';
const maxImage=8*1024*1024;
const images=new Set(['image/jpeg','image/png','image/webp','image/gif']);
const videos=new Set(['video/mp4','video/quicktime','video/webm']);
const maxVideo=25*1024*1024;
const cors={
  'access-control-allow-origin':'https://ahmedelmoner-arch.github.io',
  'access-control-allow-headers':new Headers(corsHeaders).get('access-control-allow-headers')+
    ',x-region',
  'access-control-allow-methods':'POST, OPTIONS',
  'cache-control':'no-store',
  'x-content-type-options':'nosniff'
};

Deno.serve(async request=>{
  const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:cors});
  if(request.method==='OPTIONS')return new Response(null,{headers:cors});
  if(request.method!=='POST')return reply({error:'method'},405);
  const auth=request.headers.get('authorization');
  if(!auth?.match(/^Bearer \S+$/i))return reply({error:'unauthorized'},401);
  const acting=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{
    auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:auth}}
  });
  const {data:owner}=await acting.rpc('hub_is_owner');
  if(owner!==true)return reply({error:'owner_required'},403);

  let input:{key?:unknown;address?:unknown;source?:unknown;action?:unknown;after?:unknown;mediaId?:unknown};
  try{input=await request.json();}catch{return reply({error:'invalid_request'},400);}
  if(typeof input?.key!=='string'||!/^[A-Za-z0-9_-]{32,160}$/.test(input.key))return reply({error:'invalid_key_format'},400);
  const legacy=input.source==='pages'?'nashra-inbox-c9c.pages.dev':
    input.source==='workers'||input.source===undefined?'maad-alnashr-inbox':null;
  const inbox=resolveInboxAddress(input.address??legacy);
  if(!inbox)return reply({error:'unknown_inbox'},400);
  let endpoint:string;
  if(input.action==='list'){
    if(typeof input.after!=='number'||!Number.isSafeInteger(input.after)||input.after<0||input.after>999999999999999)return reply({error:'invalid_cursor'},400);
    endpoint='/v1/inbox?after='+input.after;
  }else if((input.action==='image'||input.action==='media')&&typeof input.mediaId==='string'&&/^[0-9a-f]{64}$/.test(input.mediaId)){
    endpoint='/v1/media/'+input.mediaId;
  }else return reply({error:'invalid_request'},400);
  try{
    const upstream=await fetch(inbox+endpoint,{
      headers:{authorization:'Bearer '+input.key},redirect:'error',signal:AbortSignal.timeout(12000)
    });
    if([401,403].includes(upstream.status))return reply({error:'key_rejected_by_inbox'},422);
    if(!upstream.ok)return reply({error:'inbox_unavailable'},502);
    if(input.action==='list'){
      const data=await upstream.json();
      return Array.isArray(data.items)?reply({items:data.items,address:inbox}):reply({error:'invalid_inbox'},502);
    }
    const mime=upstream.headers.get('content-type')?.split(';')[0]??'';
    const size=Number(upstream.headers.get('content-length'));
    const limit=images.has(mime)?maxImage:input.action==='media'&&videos.has(mime)?maxVideo:0;
    if(!Number.isSafeInteger(size)||size<1||size>limit)return reply({error:'unsupported_media'},413);
    const bytes=await upstream.arrayBuffer();
    if(bytes.byteLength!==size)return reply({error:'invalid_image'},502);
    return new Response(bytes,{headers:{...cors,'content-type':'application/octet-stream'}});
  }catch{return reply({error:'inbox_unavailable'},502);}
});
