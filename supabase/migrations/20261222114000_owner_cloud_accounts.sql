alter table public.hub_owner_studio
  add column accounts jsonb not null default '[]'::jsonb
  check (jsonb_typeof(accounts)='array' and octet_length(accounts::text)<=500000);

grant insert(accounts), update(accounts) on public.hub_owner_studio to authenticated;
