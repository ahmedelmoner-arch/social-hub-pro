create table public.hub_owner_studio (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  content jsonb not null check (jsonb_typeof(content)='array' and octet_length(content::text)<=2000000),
  version bigint not null default 1
);
alter table public.hub_owner_studio enable row level security;
revoke all on public.hub_owner_studio from anon,authenticated;
grant select,insert(user_id,content),update(content) on public.hub_owner_studio to authenticated;
create policy hub_owner_studio_read on public.hub_owner_studio for select to authenticated
  using (user_id=(select auth.uid()) and (select hub_private.is_owner()));
create policy hub_owner_studio_add on public.hub_owner_studio for insert to authenticated
  with check (user_id=(select auth.uid()) and (select hub_private.is_owner()));
create policy hub_owner_studio_edit on public.hub_owner_studio for update to authenticated
  using (user_id=(select auth.uid()) and (select hub_private.is_owner()))
  with check (user_id=(select auth.uid()) and (select hub_private.is_owner()));
create function hub_private.advance_owner_studio_version() returns trigger
language plpgsql set search_path='' as $$
begin
  new.version:=old.version+1;
  return new;
end;
$$;
revoke all on function hub_private.advance_owner_studio_version() from public;
create trigger hub_owner_studio_revision before update on public.hub_owner_studio
for each row execute function hub_private.advance_owner_studio_version();

create function hub_private.draft_image_access() returns boolean
language sql stable set search_path='' as $$
  select hub_private.session_active() and (
    hub_private.is_owner() or exists(select 1 from public.hub_members where user_id=auth.uid() and enabled)
  );
$$;
revoke all on function hub_private.draft_image_access() from public;
grant execute on function hub_private.draft_image_access() to authenticated;
alter policy hub_draft_image_read on storage.objects using (
  bucket_id='hub-draft-images' and (storage.foldername(name))[1]=(select auth.uid()::text)
  and (select hub_private.draft_image_access())
);
alter policy hub_draft_image_insert on storage.objects with check (
  bucket_id='hub-draft-images' and (storage.foldername(name))[1]=(select auth.uid()::text)
  and array_length(storage.foldername(name),1)=1
  and storage.filename(name) ~ '^[0-9a-f-]{36}$'
  and (select hub_private.draft_image_access())
);
alter policy hub_draft_image_delete on storage.objects using (
  bucket_id='hub-draft-images' and (storage.foldername(name))[1]=(select auth.uid()::text)
  and (select hub_private.draft_image_access())
);
