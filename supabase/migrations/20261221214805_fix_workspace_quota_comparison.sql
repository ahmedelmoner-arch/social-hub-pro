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