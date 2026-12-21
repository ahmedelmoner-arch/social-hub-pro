alter table public.hub_workspaces add column version bigint not null default 1;

create or replace function hub_private.limit_workspace() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  member public.hub_members;
  plan public.hub_plans;
  account jsonb;
  account_url text;
begin
  select * into member from public.hub_members where user_id = new.user_id for share;
  if not found or not member.enabled then raise exception 'Membership is disabled'; end if;
  select * into plan from public.hub_plans
    where id = case when member.expires_at <= now() then 'free' else member.plan_id end for share;
  if jsonb_typeof(new.state->'accounts') is distinct from 'array' then raise exception 'Invalid account list'; end if;
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
    if (new.state->'accounts') = (old.state->'accounts') then return new; end if;
    if jsonb_array_length(new.state->'accounts') < jsonb_array_length(old.state->'accounts')
       and (new.state->'accounts') <@ (old.state->'accounts') then return new; end if;
  end if;
  if jsonb_array_length(new.state->'accounts') > plan.account_limit then raise exception 'Plan account limit reached'; end if;
  for account in select value from jsonb_array_elements(new.state->'accounts') loop
    if not coalesce(account->>'platform' = any(plan.platforms),false) then raise exception 'Platform unavailable on your plan'; end if;
    account_url := account->>'url';
    if account_url is null or account_url !~* '^https?://[^/@?#]+([/?#]|$)' or length(account_url)>2048 then
      raise exception 'Invalid account URL';
    end if;
    -- Managed platforms use the catalog entry, so changing a Facebook profile URL cannot unlock another platform.
    if account->>'platform' <> 'Custom' and account_url is distinct from (
      select p.url from hub_private.platform_catalog p where p.name = account->>'platform'
    ) then raise exception 'Invalid platform URL'; end if;
  end loop;
  return new;
end;
$$;

alter table public.hub_upgrade_requests add column reviewed_at timestamptz,
  add column reviewed_by uuid references auth.users(id) on delete set null;
create unique index hub_one_approved_transfer
  on public.hub_upgrade_requests(method_id, lower(trim(reference))) where status='approved';

create function hub_private.audit_payment() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if exists(select 1 from public.hub_upgrade_requests r where r.method_id=new.method_id
      and lower(trim(r.reference))=lower(trim(new.reference)) and r.status='approved') then
      raise exception 'Transfer was already used';
    end if;
    return new;
  end if;
  new.reviewed_at:=statement_timestamp();
  new.reviewed_by:=auth.uid();
  return new;
end;
$$;
alter function hub_private.audit_payment() security definer;
revoke all on function hub_private.audit_payment() from public;
create trigger hub_audit_payment before insert or update of status on public.hub_upgrade_requests
for each row execute function hub_private.audit_payment();

grant select on public.hub_plans to anon;
create policy hub_public_plans on public.hub_plans for select to anon using (available);
create table public.hub_subscription_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 80),
  email text not null check (char_length(email)<=254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  plan_id text not null references public.hub_plans(id),
  status text not null default 'new' check(status in ('new','contacted','closed')),
  created_at timestamptz not null default now()
);
create unique index hub_lead_once_per_day on public.hub_subscription_leads
  (lower(trim(email)), ((created_at at time zone 'UTC')::date));
create index hub_lead_plan on public.hub_subscription_leads(plan_id);
alter table public.hub_subscription_leads enable row level security;
revoke all on public.hub_subscription_leads from anon, authenticated;
grant insert(name,email,plan_id) on public.hub_subscription_leads to anon, authenticated;
grant select, update(status) on public.hub_subscription_leads to authenticated;
create policy hub_lead_submit on public.hub_subscription_leads for insert to anon,authenticated
  with check (exists(select 1 from public.hub_plans p where p.id=plan_id and p.available));
create policy hub_lead_read on public.hub_subscription_leads for select to authenticated using ((select hub_private.is_owner()));
create policy hub_lead_review on public.hub_subscription_leads for update to authenticated
  using ((select hub_private.is_owner())) with check ((select hub_private.is_owner()));

create function hub_private.is_owner_identity() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.users u join hub_private.owner_email o on o.email=lower(u.email)
    where u.id=auth.uid() and u.email_confirmed_at is not null);
$$;
revoke all on function hub_private.is_owner_identity() from public;
grant execute on function hub_private.is_owner_identity() to authenticated;
create or replace function hub_private.is_owner() returns boolean
language sql stable security definer set search_path='' as $$
  select hub_private.is_owner_identity() and (
    auth.jwt()->>'aal'='aal2' or not exists(
      select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status='verified'
    )
  );
$$;
create function public.hub_owner_identity() returns boolean language sql stable security invoker set search_path=''
as $$ select hub_private.is_owner_identity(); $$;
revoke all on function public.hub_owner_identity() from public;
grant execute on function public.hub_owner_identity() to authenticated;

create table hub_private.owner_recovery (
  user_id uuid primary key references auth.users(id) on delete cascade,
  digest text not null unique check(digest ~ '^[0-9a-f]{64}$')
);
create function public.hub_set_owner_recovery(p_digest text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not hub_private.is_owner() then raise exception 'Administrator access required'; end if;
  insert into hub_private.owner_recovery values(auth.uid(),p_digest)
  on conflict(user_id) do update set digest=excluded.digest;
end;
$$;
revoke all on function public.hub_set_owner_recovery(text) from public,anon,authenticated;
grant execute on function public.hub_set_owner_recovery(text) to authenticated;
create function public.hub_take_owner_recovery(p_digest text) returns uuid
language sql security definer set search_path='' as $$
  delete from hub_private.owner_recovery r using auth.users u,hub_private.owner_email o
  where r.digest=p_digest and u.id=r.user_id and lower(u.email)=o.email returning r.user_id;
$$;
revoke all on function public.hub_take_owner_recovery(text) from public,anon,authenticated;
grant execute on function public.hub_take_owner_recovery(text) to service_role;
create function public.hub_revoke_user_sessions(p_user_id uuid) returns void
language sql security definer set search_path='' as $$ delete from auth.sessions where user_id=p_user_id; $$;
revoke all on function public.hub_revoke_user_sessions(uuid) from public,anon,authenticated;
grant execute on function public.hub_revoke_user_sessions(uuid) to service_role;
