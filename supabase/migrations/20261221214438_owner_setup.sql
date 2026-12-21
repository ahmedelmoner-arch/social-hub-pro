create table hub_private.owner_setup (
 digest text primary key check (digest ~ '^[0-9a-f]{64}$'),
 email text not null references hub_private.owner_email(email),
 expires_at timestamptz not null
);
create function public.hub_claim_owner_setup(p_digest text) returns text
language sql security definer set search_path = ''
as $$
 delete from hub_private.owner_setup where digest=p_digest and expires_at>now() returning email;
$$;
revoke all on function public.hub_claim_owner_setup(text) from public, anon, authenticated;
grant execute on function public.hub_claim_owner_setup(text) to service_role;