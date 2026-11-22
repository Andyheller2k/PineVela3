-- Add the iPhone transport without changing grants, RLS, bindings or opt-ins.
-- Existing web/Android registrations satisfy the expanded constraint.
alter table private.device_push_installations
  drop constraint device_push_installations_platform_check;
alter table private.device_push_installations
  add constraint device_push_installations_platform_check
  check (platform in ('web','android','ios'));
