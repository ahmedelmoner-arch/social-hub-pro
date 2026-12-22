import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
import {corsHeaders} from 'npm:@supabase/supabase-js@2.121.0/cors';
import {encodeBase64,decodeBase64} from 'jsr:@std/encoding@1/base64';

const cors={
  ...Object.fromEntries(new Headers(corsHeaders)),
  'access-control-allow-origin':'https://ahmedelmoner-arch.github.io',
  'access-control-allow-methods':'POST, OPTIONS',
  'access-control-expose-headers':'x-localai-media-type',
  'cache-control':'no-store',
  'x-content-type-options':'nosniff'
};
const modes=['text','vision','image','edit','speech','transcribe','music','video'] as const;
type Mode=typeof modes[number];
const imageTypes=['image/jpeg','image/png','image/webp'];
const audioTypes=['audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/mp4','audio/webm','audio/flac'];
const mediaLimit=25*1024*1024;
const inputLimit=8*1024*1024;
const jsonLimit=12*1024*1024;

function config(){
  try {
    const url=new URL(Deno.env.get('LOCALAI_URL')??'');
    const key=Deno.env.get('LOCALAI_API_KEY')?.trim();
    if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!key)return null;
    const mapping=JSON.parse(Deno.env.get('LOCALAI_MODELS')??'{}');
    const models=new Map<Mode,string>();
    for(const mode of modes){
      const model=mapping[mode];
      if(typeof model==='string'&&model.trim()&&model.length<=160)models.set(mode,model.trim());
    }
    return {url,key,models};
  }catch{return null;}
}

async function bounded(body:ReadableStream<Uint8Array>|null,limit:number){
  if(!body)throw new Error('empty');
  const reader=body.getReader();
  const chunks:Uint8Array[]=[];
  let size=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>limit){
        await reader.cancel();
        throw new Error('size');
      }
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return bytes;
}

async function requestBody(request:Request){
  const type=request.headers.get('content-type')??'';
  if(type.startsWith('multipart/form-data')){
    const bytes=await bounded(request.body,inputLimit+16*1024);
    return new Response(bytes,{headers:{'content-type':type}}).formData();
  }
  const json=JSON.parse(new TextDecoder().decode(await bounded(request.body,24*1024)));
  const form=new FormData();
  for(const name of ['mode','prompt']){
    if(typeof json?.[name]==='string')form.set(name,json[name]);
  }
  return form;
}

const textField=(form:FormData,name:string)=>String(form.get(name)??'').trim();
const jsonBody=(data:unknown)=>JSON.stringify(data);

Deno.serve(async request=>{
  const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:cors});
  if(request.method==='OPTIONS')return new Response(null,{headers:cors});
  if(request.method!=='POST')return reply({error:'method'},405);
  const authorization=request.headers.get('authorization');
  if(!authorization?.match(/^Bearer \S+$/i))return reply({error:'unauthorized'},401);
  const client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{
    auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:authorization}}
  });
  async function access(reserve:boolean){
    const {data,error}=await client.rpc('hub_localai_access',{reserve});
    if(error)return reply({error:'unauthorized'},401);
    if(data==='allowed')return null;
    if(data==='daily_limit')return reply({error:data},429);
    return reply({error:data==='plan_required'?data:'unauthorized'},403);
  }
  const denied=await access(false);
  if(denied)return denied;
  let form:FormData;
  try{form=await requestBody(request);}catch{return reply({error:'invalid_input'},400);}
  const mode=textField(form,'mode') as Mode|'status';
  const settings=config();
  if(mode==='status')return reply({modes:settings?[...settings.models.keys()]:[]});
  if(!settings)return reply({error:'not_configured'},503);
  const model=settings.models.get(mode);
  if(!model)return reply({error:'model_unavailable'},503);
  const prompt=textField(form,'prompt');
  const attachment=form.get('file');
  const file=attachment instanceof File?attachment:null;
  if((mode!=='transcribe'&&!prompt)||prompt.length>4000||
    (file&&(file.size<1||file.size>inputLimit)))return reply({error:'invalid_input'},400);
  if((mode==='vision'||mode==='edit')&&(!file||!imageTypes.includes(file.type))||
     mode==='transcribe'&&(!file||!audioTypes.includes(file.type))||
     mode==='video'&&file&&!imageTypes.includes(file.type))return reply({error:'invalid_input'},400);

  const quota=await access(true);
  if(quota)return quota;
  const headers={authorization:'Bearer '+settings.key};
  const signal=AbortSignal.timeout(105000);
  const send=(path:string,body?:string|FormData)=>fetch(new URL(path,settings.url),{
    method:body?'POST':'GET',body,redirect:'error',signal,
    headers:typeof body==='string'?{...headers,'content-type':'application/json'}:headers
  });
  const parseJson=async (response:Response,limit=256*1024)=>{
    if(!response.ok)throw new Error('upstream');
    return JSON.parse(new TextDecoder().decode(await bounded(response.body,limit)));
  };
  const mediaResponse=(bytes:Uint8Array,type:string)=>new Response(bytes,{
    headers:{...cors,'content-type':'application/octet-stream','x-localai-media-type':type}
  });
  const output=async(response:Response,types:string[])=>{
    const type=response.headers.get('content-type')?.split(';')[0].trim()??'';
    if(!response.ok||!types.includes(type))throw new Error('output');
    return mediaResponse(await bounded(response.body,mediaLimit),type);
  };
  const dataUri=async(file:File)=>'data:'+file.type+';base64,'+encodeBase64(await file.arrayBuffer());
  try{
    if(mode==='text'||mode==='vision'){
      const content=mode==='vision'&&file?[{type:'text',text:prompt},{type:'image_url',image_url:{url:await dataUri(file)}}]:prompt;
      const result=await parseJson(await send('/v1/chat/completions',jsonBody({model,messages:[{role:'user',content}],stream:false,max_tokens:800})));
      const text=result.choices?.[0]?.message?.content;
      if(typeof text!=='string'||!text.trim())throw new Error('output');
      return reply({text:text.slice(0,24000)});
    }
    if(mode==='transcribe'&&file){
      const form=new FormData();
      form.set('model',model);form.set('file',file,'audio');form.set('response_format','json');
      const result=await parseJson(await send('/v1/audio/transcriptions',form));
      if(typeof result.text!=='string')throw new Error('output');
      return reply({text:result.text.slice(0,24000)});
    }
    if(mode==='speech'||mode==='music'){
      const body=mode==='speech'?{model,input:prompt,voice:Deno.env.get('LOCALAI_VOICE')||'alloy',response_format:'wav'}:
        {model,prompt,duration:8};
      return await output(await send(mode==='speech'?'/v1/audio/speech':'/v1/sound-generation',jsonBody(body)),audioTypes);
    }
    if(mode==='image'||mode==='edit'){
      const form=new FormData();
      form.set('model',model);form.set('prompt',prompt);form.set('response_format','b64_json');
      if(mode==='edit'&&file)form.set('image',file);
      const body=mode==='edit'?form:jsonBody({model,prompt,size:'512x512',n:1,response_format:'b64_json'});
      const result=await parseJson(await send(mode==='edit'?'/v1/images/edits':'/v1/images/generations',body),jsonLimit);
      const encoded=result.data?.[0]?.b64_json;
      if(typeof encoded!=='string'||encoded.length>jsonLimit)throw new Error('output');
      const data=decodeBase64(encoded);
      if(data.length>inputLimit||data.length<12)throw new Error('size');
      const type=data[0]===137&&data[1]===80?'image/png':data[0]===255&&data[1]===216?'image/jpeg':null;
      if(!type)throw new Error('output');
      return mediaResponse(data,type);
    }
    if(mode==='video'){
      const body={model,prompt,width:288,height:512,num_frames:33,fps:12,
        ...(file?{start_image:await dataUri(file)}:{})};
      const result=await parseJson(await send('/video',jsonBody(body)));
      const videoUrl=new URL(result.data?.[0]?.url??'',settings.url);
      if(videoUrl.origin!==settings.url.origin||!/^\/generated-videos\/[\w.-]+\.mp4$/.test(videoUrl.pathname)||
         videoUrl.search||videoUrl.hash)throw new Error('output');
      return await output(await send(videoUrl.pathname),['video/mp4']);
    }
    return reply({error:'invalid_input'},400);
  }catch(error){
    return reply({error:signal.aborted?'generation_timeout':error instanceof Error&&error.message==='size'?'result_too_large':'generation_failed'},502);
  }
});
