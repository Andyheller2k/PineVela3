create table private.landing_partners (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80 and name=btrim(name) and name !~ '[[:cntrl:]]'),
  logo_bytes bytea,
  logo_version uuid not null default gen_random_uuid(),
  created_at timestamptz not null default clock_timestamp(),
  check (
    (logo_bytes is null and id='dba1ce53-5acf-4a80-ae5a-8e42bb5254fb')
    or (logo_bytes is not null and octet_length(logo_bytes) between 1 and 131072)
  )
);
create unique index landing_partner_name on private.landing_partners (lower(name));

alter table private.landing_partners enable row level security;
revoke all on private.landing_partners from public, anon, authenticated, pinevela_backend, pinevela_catalog;
grant select on private.landing_partners to pinevela_catalog;
create policy landing_partners_catalog_read on private.landing_partners
  for select to pinevela_catalog using (true);

-- The original partner uses its separately packaged, transparent public asset.
insert into private.landing_partners (id, name)
  values ('dba1ce53-5acf-4a80-ae5a-8e42bb5254fb', 'Alphatradehub');

create function private.require_landing_partner_settings_grant() returns trigger
language plpgsql set search_path='' as $$
begin
  if private.settings_authorized_context() is null then
    raise exception using errcode='42501', message='A current administrator settings grant is required to change landing page partners.';
  end if;
  return null;
end;
$$;
revoke all on function private.require_landing_partner_settings_grant() from public, anon, authenticated, pinevela_backend, pinevela_catalog;
create trigger landing_partner_settings_grant
  before insert or update or delete on private.landing_partners
  for each statement execute function private.require_landing_partner_settings_grant();
