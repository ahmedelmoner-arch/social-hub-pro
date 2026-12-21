create schema hub_private;
revoke all on schema hub_private from public;
grant usage on schema hub_private to authenticated;

create table hub_private.owner_email (email text primary key);
create function hub_private.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users u join hub_private.owner_email o on o.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;
revoke all on function hub_private.is_owner() from public;
grant execute on function hub_private.is_owner() to authenticated;

create table public.hub_plans (
  id text primary key check (id in ('free','bronze','silver','gold')),
  name text not null check (length(trim(name)) between 1 and 80),
  account_limit integer not null check (account_limit between 0 and 1000),
  platforms text[] not null default '{}',
  price numeric(12,2) check (price >= 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  days integer not null default 30 check (days between 1 and 3650),
  available boolean not null default false,
  check (not available or id = 'free' or (price is not null and currency is not null))
);
insert into public.hub_plans (id,name,account_limit,platforms,price,available) values
('free','Free',1,array['Facebook'],0,true),
('bronze','Bronze',0,'{}',null,false),
('silver','Silver',0,'{}',null,false),
('gold','Gold',0,'{}',null,false);

create table public.hub_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9_.-]{2,31}$'),
  plan_id text not null default 'free' references public.hub_plans(id),
  expires_at timestamptz,
  enabled boolean not null default true,
  check (plan_id = 'free' or expires_at is not null)
);

create table public.hub_workspaces (
  user_id uuid primary key references public.hub_members(user_id) on delete cascade default auth.uid(),
  state jsonb not null check (jsonb_typeof(state) = 'object' and jsonb_typeof(state->'accounts') = 'array'),
  check (octet_length(state::text) <= 2000000)
);

create table public.hub_payment_methods (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  instructions text not null check (length(trim(instructions)) between 1 and 2000),
  enabled boolean not null default true
);

create table public.hub_upgrade_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.hub_members(user_id) on delete cascade default auth.uid(),
  plan_id text not null references public.hub_plans(id),
  method_id uuid not null references public.hub_payment_methods(id),
  reference text not null check (length(trim(reference)) between 1 and 180),
  price numeric(12,2) not null,
  currency text not null,
  days integer not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);
create unique index hub_one_pending_request on public.hub_upgrade_requests (user_id) where status = 'pending';
create index hub_members_plan on public.hub_members(plan_id);
create index hub_requests_member on public.hub_upgrade_requests(user_id);
create index hub_requests_plan on public.hub_upgrade_requests(plan_id);
create index hub_requests_method on public.hub_upgrade_requests(method_id);

create function hub_private.limit_workspace() returns trigger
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
    if jsonb_array_length(new.state->'accounts') < jsonb_array_length(old.state->'accounts')
       and new.state->'accounts' <@ old.state->'accounts' then return new; end if;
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
create table hub_private.platform_catalog (name text primary key, url text not null unique);
create trigger hub_limit_workspace before insert or update on public.hub_workspaces for each row execute function hub_private.limit_workspace();

create function hub_private.review_upgrade() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  plan public.hub_plans;
  member public.hub_members;
begin
  if tg_op = 'INSERT' then
    select * into member from public.hub_members where user_id = new.user_id and enabled for share;
    if not found or new.user_id is distinct from auth.uid() then raise exception 'Membership is disabled'; end if;
    select * into plan from public.hub_plans where id = new.plan_id and available and id <> 'free' for share;
    if not found then raise exception 'Plan unavailable'; end if;
    perform 1 from public.hub_payment_methods where id = new.method_id and enabled for share;
    if not found then raise exception 'Payment method unavailable'; end if;
    new.price := plan.price;
    new.currency := plan.currency;
    new.days := plan.days;
    new.status := 'pending';
    return new;
  end if;
  if not hub_private.is_owner() or old.status <> 'pending' or new.status not in ('approved','rejected') then
    raise exception 'Invalid payment review';
  end if;
  if new.status = 'approved' then
    update public.hub_members set plan_id = old.plan_id, expires_at =
      case when plan_id = old.plan_id then greatest(now(),expires_at) else now() end + make_interval(days => old.days)
      where user_id = old.user_id and enabled;
    if not found then raise exception 'Membership is disabled'; end if;
  end if;
  return new;
end;
$$;
create trigger hub_review_upgrade before insert or update of status on public.hub_upgrade_requests
for each row execute function hub_private.review_upgrade();

alter table public.hub_plans enable row level security;
alter table public.hub_members enable row level security;
alter table public.hub_workspaces enable row level security;
alter table public.hub_payment_methods enable row level security;
alter table public.hub_upgrade_requests enable row level security;
revoke all on public.hub_plans,public.hub_members,public.hub_workspaces,public.hub_payment_methods,public.hub_upgrade_requests from anon,authenticated;
grant select on public.hub_plans,public.hub_members,public.hub_workspaces,public.hub_payment_methods,public.hub_upgrade_requests to authenticated;
grant update (name,account_limit,platforms,price,currency,days,available) on public.hub_plans to authenticated;
grant update (plan_id,expires_at,enabled) on public.hub_members to authenticated;
grant insert (user_id,state), update (state) on public.hub_workspaces to authenticated;
grant insert (name,instructions,enabled), update (name,instructions,enabled) on public.hub_payment_methods to authenticated;
grant insert (plan_id,method_id,reference), update (status) on public.hub_upgrade_requests to authenticated;

create policy hub_plan_read on public.hub_plans for select to authenticated using (true);
create policy hub_plan_edit on public.hub_plans for update to authenticated
  using ((select hub_private.is_owner())) with check ((select hub_private.is_owner()));
create policy hub_member_read on public.hub_members for select to authenticated
  using (user_id = (select auth.uid()) or (select hub_private.is_owner()));
create policy hub_member_edit on public.hub_members for update to authenticated
  using ((select hub_private.is_owner())) with check ((select hub_private.is_owner()));
create policy hub_workspace_read on public.hub_workspaces for select to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.hub_members m where m.user_id = hub_workspaces.user_id and m.enabled));
create policy hub_workspace_create on public.hub_workspaces for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.hub_members m where m.user_id = hub_workspaces.user_id and m.enabled));
create policy hub_workspace_edit on public.hub_workspaces for update to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.hub_members m where m.user_id = hub_workspaces.user_id and m.enabled))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.hub_members m where m.user_id = hub_workspaces.user_id and m.enabled));
create policy hub_payment_read on public.hub_payment_methods for select to authenticated
  using ((select hub_private.is_owner()) or (enabled and exists (select 1 from public.hub_members m where m.user_id = (select auth.uid()) and m.enabled)));
create policy hub_payment_add on public.hub_payment_methods for insert to authenticated
  with check ((select hub_private.is_owner()));
create policy hub_payment_edit on public.hub_payment_methods for update to authenticated
  using ((select hub_private.is_owner())) with check ((select hub_private.is_owner()));
create policy hub_request_read on public.hub_upgrade_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select hub_private.is_owner()));
create policy hub_request_create on public.hub_upgrade_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and exists (select 1 from public.hub_members m where m.user_id = hub_upgrade_requests.user_id and m.enabled));
create policy hub_request_review on public.hub_upgrade_requests for update to authenticated
  using ((select hub_private.is_owner())) with check ((select hub_private.is_owner()));

create function public.hub_is_owner() returns boolean language sql stable security invoker set search_path = ''
as $$ select hub_private.is_owner(); $$;
revoke all on function public.hub_is_owner() from public;
grant execute on function public.hub_is_owner() to authenticated;
revoke all on function hub_private.limit_workspace(),hub_private.review_upgrade() from public;


insert into hub_private.platform_catalog (name,url) select name,url from jsonb_to_recordset('[{"name":"Facebook","url":"https://facebook.com"},{"name":"Facebook Pages","url":"https://facebook.com/pages"},{"name":"Messenger","url":"https://messenger.com"},{"name":"Meta Business Suite","url":"https://business.facebook.com"},{"name":"Instagram","url":"https://instagram.com"},{"name":"TikTok","url":"https://tiktok.com"},{"name":"TikTok Studio","url":"https://tiktok.com/tiktokstudio"},{"name":"YouTube","url":"https://youtube.com"},{"name":"YouTube Studio","url":"https://studio.youtube.com"},{"name":"LinkedIn","url":"https://linkedin.com"},{"name":"LinkedIn Company Pages","url":"https://linkedin.com/company/setup/new/"},{"name":"X (Twitter)","url":"https://x.com"},{"name":"WhatsApp Web","url":"https://web.whatsapp.com"},{"name":"Telegram Web","url":"https://web.telegram.org"},{"name":"Threads","url":"https://threads.com"},{"name":"Pinterest","url":"https://pinterest.com"},{"name":"Snapchat Web","url":"https://web.snapchat.com"},{"name":"Reddit","url":"https://reddit.com"},{"name":"Discord","url":"https://discord.com/app"},{"name":"Gmail","url":"https://mail.google.com"}]'::jsonb) as catalog(name text,url text);
grant select, insert on public.hub_members to service_role;
