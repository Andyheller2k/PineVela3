-- Preserve concluded and unresolved records for reviewed recovery and audit.
-- The prior server still calls this private projection during a rolling deploy.
-- Keep its column types with no underlying data so it can safely return no rows.
do $$
declare columns text;
begin
  select string_agg(format('null::%s as %I', format_type(atttypid, atttypmod), attname), ', ' order by attnum)
  into columns from pg_attribute
  where attrelid = 'private.housing_bargain_details'::regclass and attnum > 0 and not attisdropped;
  execute 'create or replace view private.housing_bargain_details with (security_invoker = true) as select ' || columns || ' where false';
end $$;

-- Remove ordinary account access and the staff assignment's negotiation trigger.
drop trigger staff_bargains_employment_end on public.staff_assignments;
drop function private.cancel_ended_staff_bargains();
drop policy staff_bargains_related_read on public.staff_bargains;
revoke all on public.staff_bargains from public, anon, authenticated, pinevela_backend, pinevela_catalog, service_role;
comment on table public.staff_bargains is 'Archived resignation and retention proposals. Retained for approved recovery and historical records.';

-- Retain old notices in storage while removing them from account inboxes.
create policy retired_staff_notices_hidden on public.notifications
  as restrictive for select to authenticated, pinevela_backend using (
    category <> 'staff_bargain' and not (category = 'staff' and title = 'Staff Resignation')
  );

update private.device_push_jobs j
  set state = 'cancelled', lease_id = null, lease_until = null
  from public.notifications n
  where j.notification_id = n.id and j.state in ('pending', 'processing')
    and (n.category = 'staff_bargain' or (n.category = 'staff' and n.title = 'Staff Resignation'));
