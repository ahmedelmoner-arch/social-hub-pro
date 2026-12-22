import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
import {corsHeaders} from 'npm:@supabase/supabase-js@2.121.0/cors';

const origin='https://ahmedelmoner-arch.github.io';
const cors={
  ...Object.fromEntries(new Headers(corsHeaders)),
  'access-control-allow-origin':origin,
  'access-control-allow-methods':'POST, OPTIONS',
  'cache-control':'no-store'
};
const options={auth:{persistSession:false,autoRefreshToken:false}};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

Deno.serve(async request=>{
  const reply=(body:Record<string,unknown>,status=200)=>Response.json(body,{status,headers:cors});
  if(request.method==='OPTIONS')return new Response(null,{headers:cors});
  if(request.method!=='POST')return reply({error:'method'},405);
  const authorization=request.headers.get('authorization');
  if(!authorization?.match(/^Bearer \S+$/i))return reply({error:'unauthorized'},401);
  const project=Deno.env.get('SUPABASE_URL')!;
  const acting=createClient(project,Deno.env.get('SUPABASE_ANON_KEY')!,{...options,global:{headers:{Authorization:authorization}}});
  const {data:owner,error:ownerError}=await acting.rpc('hub_is_owner');
  if(ownerError||owner!==true)return reply({error:'owner_required'},403);

  let input;
  try{input=await request.json();}catch{return reply({error:'invalid_request'},400);}
  const leadId=input?.leadId;
  const username=typeof input?.username==='string'?input.username.trim().toLowerCase():'';
  if(typeof leadId!=='string'||!uuid.test(leadId))return reply({error:'invalid_request'},400);
  const service=createClient(project,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,options);
  const lead=await service.from('hub_subscription_leads').select('status,invited_user_id,invite_accepted_at').eq('id',leadId).maybeSingle();
  if(lead.error||!lead.data||lead.data.status==='closed'||lead.data.invite_accepted_at)return reply({error:'lead_unavailable'},409);

  let email:string;
  if(lead.data.invited_user_id){
    const member=await service.from('hub_members').select('username,enabled').eq('user_id',lead.data.invited_user_id).maybeSingle();
    if(member.error||!member.data?.enabled)return reply({error:'lead_unavailable'},409);
    email=member.data.username+'@members.socialhub.invalid';
  }else{
    if(!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(username))return reply({error:'invalid_username'},400);
    email=username+'@members.socialhub.invalid';
    const password=crypto.randomUUID()+crypto.randomUUID().slice(0,16);
    const account=await service.auth.admin.createUser({email,password,email_confirm:true});
    if(account.error||!account.data.user)return reply({error:'username_unavailable'},409);
    const id=account.data.user.id;
    const member=await service.from('hub_members').insert({user_id:id,username});
    if(member.error){
      await service.auth.admin.deleteUser(id);
      return reply({error:'membership_failed'},502);
    }
    const linkLead=await service.from('hub_subscription_leads').update({invited_user_id:id,status:'contacted'})
      .eq('id',leadId).is('invited_user_id',null).neq('status','closed').select('id').maybeSingle();
    if(linkLead.error||!linkLead.data){
      // On an ambiguous response, keep the account until its link can be checked.
      const linked=await service.from('hub_subscription_leads').select('invited_user_id').eq('id',leadId).maybeSingle();
      if(linked.error)return reply({error:'membership_failed'},502);
      if(linked.data?.invited_user_id!==id){
        await service.auth.admin.deleteUser(id);
        return reply({error:'lead_unavailable'},409);
      }
    }
  }
  const generated=await service.auth.admin.generateLink({type:'recovery',email});
  const token=generated.data?.properties.hashed_token;
  if(generated.error||!token)return reply({error:'link_failed'},502);
  const actualUsername=email.split('@')[0];
  const link=new URL(origin+'/social-hub-pro/');
  link.searchParams.set('username',actualUsername);
  link.hash=new URLSearchParams({'member-invite':token}).toString();
  return reply({username:actualUsername,url:link.href});
});
