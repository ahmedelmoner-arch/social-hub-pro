insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('hub-draft-images','hub-draft-images',false,8388608,array['image/jpeg','image/png','image/webp','image/gif']);

create policy hub_draft_image_read on storage.objects for select to authenticated using (
  bucket_id='hub-draft-images' and (storage.foldername(name))[1]=(select auth.uid()::text)
  and (select hub_private.session_active())
  and exists(select 1 from public.hub_members where user_id=(select auth.uid()) and enabled)
);
create policy hub_draft_image_insert on storage.objects for insert to authenticated with check (
  bucket_id='hub-draft-images' and (storage.foldername(name))[1]=(select auth.uid()::text)
  and array_length(storage.foldername(name),1)=1
  and storage.filename(name) ~ '^[0-9a-f-]{36}$'
  and (select hub_private.session_active())
  and exists(select 1 from public.hub_members where user_id=(select auth.uid()) and enabled)
);
create policy hub_draft_image_delete on storage.objects for delete to authenticated using (
  bucket_id='hub-draft-images' and (storage.foldername(name))[1]=(select auth.uid()::text)
  and (select hub_private.session_active())
  and exists(select 1 from public.hub_members where user_id=(select auth.uid()) and enabled)
);
