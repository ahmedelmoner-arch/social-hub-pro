import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

Deno.serve(async request => {
  const headers = {
    'access-control-allow-origin': 'https://ahmedelmoner-arch.github.io',
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
    'access-control-allow-methods': 'POST, OPTIONS',
    'cache-control': 'no-store',
    'vary': 'Origin'
  };
  const reply = (data: Record<string, unknown>, status = 200) => Response.json(data, {status,headers});
  if(request.method==='OPTIONS') return new Response(null,{headers});
  if(request.method!=='POST') return reply({error:'Method not allowed'},405);
  let input: {code?:unknown; password?:unknown; action?:unknown};
  try { input=await request.json(); } catch { return reply({error:'Invalid request'},400); }
  if(!input || typeof input.code!=='string' || !/^[a-f0-9]{64}$/.test(input.code) ||
    typeof input.password!=='string' || input.password.length<12 || new TextEncoder().encode(input.password).length>72) {
    return reply({error:'Invalid setup code or password'},400);
  }
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input.code))))
    .map(byte=>byte.toString(16).padStart(2,'0')).join('');
  const service=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    {auth:{persistSession:false,autoRefreshToken:false}});
  if(input.action==='recover'){
    const {data:userId,error:claimError}=await service.rpc('hub_take_owner_recovery',{p_digest:digest});
    if(claimError||!userId)return reply({error:'Recovery code invalid or already used'},403);
    const reset=await service.auth.admin.updateUserById(userId,{password:input.password});
    if(reset.error)return reply({error:'Could not reset administrator password'},500);
    const revoked=await service.rpc('hub_revoke_user_sessions',{p_user_id:userId});
    return revoked.error?reply({error:'Password changed, but old sessions could not be revoked'},500):reply({success:true});
  }
  const {data:email,error:claimError}=await service.rpc('hub_claim_owner_setup',{p_digest:digest});
  if(claimError || !email) return reply({error:'Setup link expired or already used'},403);
  const {error}=await service.auth.admin.createUser({email,password:input.password,email_confirm:true});
  if(error) return reply({error:'Could not create administrator. Ask for a new setup link.'},409);
  return reply({email},201);
});
