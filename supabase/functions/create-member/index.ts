import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const origin = 'https://ahmedelmoner-arch.github.io';
const cors = {
  'access-control-allow-origin': origin,
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
  'cache-control': 'no-store',
  'vary': 'Origin'
};

Deno.serve(async request => {
  const reply = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: cors });
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply({ error: 'Unauthorized' }, 401);

  const url = Deno.env.get('SUPABASE_URL')!;
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, options);
  const { data: identity, error: authError } = await service.auth.getUser(token);
  if (authError || !identity.user) return reply({ error: 'Unauthorized' }, 401);

  const acting = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    ...options, global: { headers: { Authorization: 'Bearer ' + token } }
  });
  const { data: owner, error: ownerError } = await acting.rpc('hub_is_owner');
  if (ownerError || owner !== true) return reply({ error: 'Administrator access required' }, 403);

  let input: { username?: unknown; password?: unknown; action?: unknown; userId?: unknown };
  try { input = await request.json(); } catch { return reply({ error: 'Invalid request' }, 400); }
  if (!input || typeof input.password !== 'string' ||
      input.password.length < 12 || new TextEncoder().encode(input.password).length > 72) {
    return reply({ error: 'Use a valid username and a password of at least 12 characters and at most 72 bytes.' }, 400);
  }
  if (input.action === 'reset') {
    if (typeof input.userId !== 'string' || !/^[a-f0-9-]{36}$/i.test(input.userId)) return reply({error:'Invalid member'},400);
    const member = await service.from('hub_members').select('user_id').eq('user_id',input.userId).maybeSingle();
    if (member.error || !member.data) return reply({error:'Member not found'},404);
    const reset = await service.auth.admin.updateUserById(input.userId,{password:input.password});
    if (reset.error) return reply({error:'Password reset failed'},500);
    const revoked = await service.rpc('hub_revoke_user_sessions',{p_user_id:input.userId});
    return revoked.error?reply({error:'Password changed, but old sessions could not be revoked'},500):reply({success:true});
  }
  const username = typeof input.username==='string'?input.username.trim().toLowerCase():'';
  if (!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(username)) return reply({error:'Invalid username'},400);
  const { data, error } = await service.auth.admin.createUser({
    email: username + '@members.socialhub.invalid', password: input.password, email_confirm: true
  });
  if (error || !data.user) return reply({ error: 'Could not create account. Check that the username is available.' }, 409);
  const { error: memberError } = await service.from('hub_members').insert({ user_id: data.user.id, username });
  if (memberError) {
    await service.auth.admin.deleteUser(data.user.id);
    return reply({ error: 'Could not create membership.' }, 500);
  }
  return reply({ username, user_id: data.user.id }, 201);
});
