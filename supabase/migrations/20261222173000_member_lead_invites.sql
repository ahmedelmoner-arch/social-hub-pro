alter table public.hub_subscription_leads
  add column invited_user_id uuid unique references public.hub_members(user_id) on delete set null,
  add column invite_accepted_at timestamptz;

create function hub_private.finish_member_invite()
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not hub_private.session_active() then return false; end if;
  update public.hub_subscription_leads
  set invite_accepted_at=coalesce(invite_accepted_at,statement_timestamp())
  where invited_user_id=auth.uid();
  return found;
end;
$$;
revoke all on function hub_private.finish_member_invite() from public;
grant execute on function hub_private.finish_member_invite() to authenticated;

create function public.hub_finish_member_invite()
returns boolean language sql security invoker set search_path='' as $$
  select hub_private.finish_member_invite();
$$;
revoke all on function public.hub_finish_member_invite() from public,anon;
grant execute on function public.hub_finish_member_invite() to authenticated;
