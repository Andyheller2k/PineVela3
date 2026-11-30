-- A job has no independent copy of the recipient's address or the announcement.
-- Deleting the notification or recovery recipient deletes its pending job.
create table private.notification_email_jobs (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid,
  recovery_notice_id uuid,
  context_id uuid not null,
  address_digest bytea not null check (octet_length(address_digest) = 32),
  maintenance_summary text check (length(maintenance_summary) between 1 and 500),
  attempts smallint not null default 0 check (attempts between 0 and 6),
  available_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp() + interval '24 hours'),
  foreign key (notification_id, context_id) references public.notification_recipients(notification_id, context_id) on delete cascade,
  foreign key (recovery_notice_id, context_id) references private.maintenance_recovery_recipients(notice_id, context_id) on delete cascade,
  unique (notification_id, address_digest),
  unique (recovery_notice_id, address_digest),
  check (num_nonnulls(notification_id, recovery_notice_id) = 1),
  check (maintenance_summary is null or notification_id is not null)
);
create index notification_email_jobs_recipient on private.notification_email_jobs(notification_id, context_id)
  where notification_id is not null;
create index notification_email_jobs_recovery_recipient on private.notification_email_jobs(recovery_notice_id, context_id)
  where recovery_notice_id is not null;
create index notification_email_jobs_due on private.notification_email_jobs(available_at, id) where attempts < 6;
create index notification_email_jobs_expiry on private.notification_email_jobs(expires_at);
alter table private.notification_email_jobs enable row level security;
revoke all on private.notification_email_jobs from public, anon, authenticated, pinevela_backend, pinevela_catalog, service_role;

-- A resident with a PIN uses an internal Auth alias. Resolve their verified
-- primary mailbox using the recorded PIN enrollment and ownership relationship.
create view private.notification_email_contacts with (security_invoker = true) as
select x.id as context_id, x.kind,
  lower(btrim(u.email)) as email,
  extensions.digest(lower(btrim(u.email)), 'sha256') as address_digest
from public.account_contexts x
join auth.users u on u.id = case
  when x.kind = 'resident' and exists (
    select 1 from private.resident_pin_credentials k
    join private.account_enrollments e on e.id = k.enrollment_id
    join public.profiles p on p.id = k.primary_owner_id and p.primary_owner_id is null
    where e.linked_context_id = x.id and e.auth_user_id = x.auth_user_id
      and k.primary_owner_id = x.primary_owner_id and e.primary_owner_id = x.primary_owner_id
      and e.enrollment_fields->>'authentication' = 'resident_pin'
  ) then x.primary_owner_id else x.auth_user_id end
where x.status = 'active' and u.email_confirmed_at is not null and not u.is_anonymous and u.deleted_at is null
  and length(btrim(u.email)) <= 254 and lower(btrim(u.email)) not like '%@accounts.pinevela.app'
  and btrim(u.email) ~ '^[^[:space:][:cntrl:]@<>,;]+@[^[:space:][:cntrl:]@<>,;]+[.][^[:space:][:cntrl:]@<>,;]+$';
revoke all on private.notification_email_contacts from public, anon, authenticated, pinevela_backend, pinevela_catalog, service_role;

-- Use the recorded audience and recovery message. The recovery popup is
-- independent of the email and existing announcements are never backfilled.
create function private.queue_maintenance_recovery_email() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into private.notification_email_jobs(recovery_notice_id, context_id, address_digest, expires_at)
  select distinct on (r.notice_id, c.address_digest) r.notice_id, r.context_id, c.address_digest, n.expires_at
  from recovery_recipients r
  join private.maintenance_recovery_notices n on n.id = r.notice_id
  join private.notification_email_contacts c on c.context_id = r.context_id
  order by r.notice_id, c.address_digest, r.context_id
  on conflict (recovery_notice_id, address_digest) do nothing;
  return null;
end;
$$;
revoke all on function private.queue_maintenance_recovery_email() from public, anon, authenticated, pinevela_backend, pinevela_catalog, service_role;
create trigger queue_maintenance_recovery_email after insert on private.maintenance_recovery_recipients
  referencing new table as recovery_recipients for each statement execute function private.queue_maintenance_recovery_email();
