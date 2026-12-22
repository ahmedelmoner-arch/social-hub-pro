alter table public.hub_plans add column localai_enabled boolean not null default false;
alter table public.hub_plans add constraint hub_localai_paid_plan
  check (not localai_enabled or (id <> 'free' and price is not null and price > 0));
grant update(localai_enabled) on public.hub_plans to authenticated;

create table hub_private.localai_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  usage_day date not null,
  requests integer not null check (requests between 1 and 30)
);
alter table hub_private.localai_usage enable row level security;
revoke all on hub_private.localai_usage from public,anon,authenticated;

create function hub_private.localai_access(reserve boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'UTC')::date;
  owner boolean := hub_private.is_owner();
  used integer;
  request_limit integer;
begin
  if uid is null or not hub_private.session_active() then return 'unauthorized'; end if;
  if not owner and not exists(
    select 1 from public.hub_members m join public.hub_plans p on p.id=m.plan_id
    where m.user_id=uid and m.enabled and m.expires_at > now()
      and p.localai_enabled and p.id <> 'free' and p.price > 0
  ) then return 'plan_required'; end if;
  if not reserve then return 'allowed'; end if;
  request_limit := case when owner then 30 else 12 end;
  insert into hub_private.localai_usage (user_id,usage_day,requests) values (uid,today,1)
  on conflict (user_id) do update
    set usage_day=today,
        requests=case when localai_usage.usage_day=today then localai_usage.requests+1 else 1 end
    where localai_usage.usage_day<>today or localai_usage.requests<request_limit
  returning requests into used;
  return case when used is null then 'daily_limit' else 'allowed' end;
end;
$$;
revoke all on function hub_private.localai_access(boolean) from public;
grant execute on function hub_private.localai_access(boolean) to authenticated;

create function public.hub_localai_access(reserve boolean default false)
returns text language sql security invoker set search_path = '' as $$
  select hub_private.localai_access(reserve);
$$;
revoke all on function public.hub_localai_access(boolean) from public,anon;
grant execute on function public.hub_localai_access(boolean) to authenticated;
