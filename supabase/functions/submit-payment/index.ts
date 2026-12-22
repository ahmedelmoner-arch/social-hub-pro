import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
import {corsHeaders} from 'npm:@supabase/supabase-js@2.121.0/cors';

const cors={
  ...Object.fromEntries(new Headers(corsHeaders)),
  'access-control-allow-origin':'https://ahmedelmoner-arch.github.io',
  'access-control-allow-methods':'POST, OPTIONS',
  'cache-control':'no-store',
  'x-content-type-options':'nosniff'
};
const bucket='hub-payment-receipts';
const maxFile=5*1024*1024;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const options={auth:{persistSession:false,autoRefreshToken:false}};

async function parseForm(request:Request){
  const type=request.headers.get('content-type')??'';
  if(!type.startsWith('multipart/form-data;')||!request.body)throw new Error('form');
  const reader=request.body.getReader();
  const chunks:Uint8Array[]=[];
  let size=0;
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>maxFile+16*1024){await reader.cancel();throw new Error('size');}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  return new Response(new Blob(chunks),{headers:{'content-type':type}}).formData();
}

async function receiptType(file:File){
  const header=new Uint8Array(await file.slice(0,12).arrayBuffer());
  if(header.length<12)return null;
  if([137,80,78,71,13,10,26,10].every((byte,index)=>header[index]===byte))return 'image/png';
  if(header[0]===255&&header[1]===216&&header[2]===255)return 'image/jpeg';
  const label=new TextDecoder().decode(header);
  if(label.startsWith('RIFF')&&label.endsWith('WEBP'))return 'image/webp';
  return null;
}

Deno.serve(async request=>{
  const reply=(body:Record<string,unknown>,status=200)=>Response.json(body,{status,headers:cors});
  if(request.method==='OPTIONS')return new Response(null,{headers:cors});
  if(request.method!=='POST')return reply({error:'method'},405);
  const token=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return reply({error:'unauthorized'},401);
  const url=Deno.env.get('SUPABASE_URL')!;
  const acting=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{
    ...options,global:{headers:{Authorization:'Bearer '+token}}
  });
  const {data:identity,error:authError}=await acting.auth.getUser(token);
  if(authError||!identity.user)return reply({error:'unauthorized'},401);
  const id=identity.user.id;
  const member=await acting.from('hub_members').select('enabled').eq('user_id',id).maybeSingle();
  if(member.error||!member.data?.enabled)return reply({error:'membership_required'},403);
  let form:FormData;
  try{form=await parseForm(request);}catch{return reply({error:'invalid_receipt'},400);}
  const planId=String(form.get('plan')??'');
  const methodId=String(form.get('method')??'');
  const reference=String(form.get('reference')??'').trim();
  const price=String(form.get('price')??'');
  const currency=String(form.get('currency')??'');
  const file=form.get('receipt');
  if(!['bronze','silver','gold'].includes(planId)||!uuid.test(methodId)||
    !reference||reference.length>180||!/^\d{1,10}(?:\.\d{1,2})?$/.test(price)||!/^[A-Z]{3}$/.test(currency)){
    return reply({error:'invalid_payment'},400);
  }
  if(!(file instanceof File)||file.size>maxFile)return reply({error:'invalid_receipt'},400);
  const contentType=await receiptType(file);
  if(!contentType)return reply({error:'invalid_receipt'},400);
  const [plan,method,pending]=await Promise.all([
    acting.from('hub_plans').select('price,currency').eq('id',planId).eq('available',true).maybeSingle(),
    acting.from('hub_payment_methods').select('id').eq('id',methodId).eq('enabled',true).maybeSingle(),
    acting.from('hub_upgrade_requests').select('id').eq('user_id',id).eq('status','pending').maybeSingle()
  ]);
  if(plan.error||method.error||pending.error)return reply({error:'submission_failed'},502);
  if(pending.data)return reply({error:'pending_request'},409);
  if(!method.data)return reply({error:'method_unavailable'},409);
  if(!plan.data||Number(plan.data.price)!==Number(price)||plan.data.currency!==currency)return reply({error:'quote_changed'},409);

  const requestId=crypto.randomUUID();
  const path=id+'/'+requestId;
  const service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,options);
  const storage=service.storage.from(bucket);
  const upload=await storage.upload(path,file,{contentType,upsert:false,cacheControl:'0'});
  if(upload.error)return reply({error:'upload_failed'},502);
  const inserted=await acting.from('hub_upgrade_requests').insert({
    id:requestId,plan_id:planId,method_id:methodId,reference,price,currency,receipt_path:path
  });
  if(inserted.error){
    // A gateway error can arrive after a committed insert. Keep the private object in that case.
    if(inserted.status>=400&&inserted.status<500&&inserted.error.code){
      const linked=await service.from('hub_upgrade_requests').select('id').eq('receipt_path',path).maybeSingle();
      if(!linked.error&&!linked.data)await storage.remove([path]);
    }
    if(inserted.error.message.includes('Transfer was already used'))return reply({error:'reference_used'},409);
    if(inserted.error.message.includes('Payment quote changed'))return reply({error:'quote_changed'},409);
    if(inserted.error.code==='23505')return reply({error:'pending_request'},409);
    return reply({error:'submission_failed'},502);
  }
  return reply({id:requestId},201);
});
