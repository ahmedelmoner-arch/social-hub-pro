alter table public.hub_upgrade_requests
  add column receipt_path text unique,
  add column payment_verified boolean not null default false,
  add column review_note text check (review_note is null or length(trim(review_note)) between 1 and 500);

grant insert(id,receipt_path,price,currency), update(payment_verified,review_note)
  on public.hub_upgrade_requests to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('hub-payment-receipts','hub-payment-receipts',false,5242880,array['image/jpeg','image/png','image/webp']);

create policy hub_payment_receipt_read on storage.objects
for select to authenticated using (
  bucket_id='hub-payment-receipts'
  and (select hub_private.session_active())
  and exists (
    select 1 from public.hub_upgrade_requests r
    where r.receipt_path=storage.objects.name
      and (r.user_id=(select auth.uid()) or (select hub_private.is_owner()))
  )
);

create function hub_private.require_payment_receipt()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  plan_price numeric;
  plan_currency text;
begin
  if tg_op='INSERT' then
    if not hub_private.session_active() or new.user_id is distinct from auth.uid() then
      raise exception 'Invalid payment session';
    end if;
    if new.receipt_path is distinct from (new.user_id::text||'/'||new.id::text)
      or not exists(select 1 from storage.objects o where o.bucket_id='hub-payment-receipts' and o.name=new.receipt_path) then
      raise exception 'Payment receipt required';
    end if;
    select p.price,p.currency into plan_price,plan_currency from public.hub_plans p
      where p.id=new.plan_id and p.available and p.id<>'free' for share;
    if not found or plan_price is distinct from new.price or plan_currency is distinct from new.currency then
      raise exception 'Payment quote changed';
    end if;
  elsif old.status<>'pending' or not hub_private.is_owner() then
    raise exception 'Invalid payment review';
  elsif new.status='approved' then
    if not new.payment_verified or old.receipt_path is null or not exists (
      select 1 from storage.objects o where o.bucket_id='hub-payment-receipts' and o.name=old.receipt_path
    ) then raise exception 'Payment receipt and verification required'; end if;
  elsif new.status='rejected' then
    if new.review_note is null then raise exception 'Rejection reason required'; end if;
    new.payment_verified:=false;
  else
    raise exception 'Invalid payment review';
  end if;
  return new;
end;
$$;
revoke all on function hub_private.require_payment_receipt() from public;
create trigger hub_payment_receipt_guard before insert or update of status,payment_verified,review_note
on public.hub_upgrade_requests for each row execute function hub_private.require_payment_receipt();
