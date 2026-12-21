create function hub_private.session_active() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.sessions s
    where s.id=nullif(auth.jwt()->>'session_id','')::uuid and s.user_id=auth.uid());
$$;
revoke all on function hub_private.session_active() from public;
grant execute on function hub_private.session_active() to authenticated;
create or replace function hub_private.is_owner_identity() returns boolean
language sql stable security definer set search_path='' as $$
  select hub_private.session_active() and exists(
    select 1 from auth.users u join hub_private.owner_email o on o.email=lower(u.email)
    where u.id=auth.uid() and u.email_confirmed_at is not null
  );
$$;
create policy hub_member_session on public.hub_members as restrictive for all to authenticated
  using ((select hub_private.session_active())) with check ((select hub_private.session_active()));
create policy hub_workspace_session on public.hub_workspaces as restrictive for all to authenticated
  using ((select hub_private.session_active())) with check ((select hub_private.session_active()));
create policy hub_upgrade_session on public.hub_upgrade_requests as restrictive for all to authenticated
  using ((select hub_private.session_active())) with check ((select hub_private.session_active()));
create policy hub_lead_session on public.hub_subscription_leads as restrictive for all to authenticated
  using ((select hub_private.session_active())) with check ((select hub_private.session_active()));
