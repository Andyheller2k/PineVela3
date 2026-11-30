-- Administrative sessions are resolved by PineVela's server before any
-- domain access is granted. A browser JWT alone cannot assume this authority
-- through the Supabase Data or Storage API.
create function private.backend_administrator_connection() returns boolean
language sql stable security invoker set search_path = '' as $$
  select current_setting('role', true) in ('none', 'pinevela_backend')
    and pg_has_role(session_user, 'pinevela_backend', 'MEMBER');
$$;
revoke all on function private.backend_administrator_connection() from public, anon, authenticated, pinevela_backend;

create or replace function private.bound_context_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.active_context_id
  from private.account_sessions s
  join public.account_contexts c on c.id = s.active_context_id
  join auth.sessions live on live.id = s.session_id and live.user_id = s.auth_user_id
  where s.auth_user_id = (select auth.uid()) and c.auth_user_id = s.auth_user_id and c.status = 'active'
    and (live.not_after is null or live.not_after > now())
    and private.portal_session_allowed(c.id, s.portal_pin_version)
    and (c.kind <> 'admin' or (
      private.backend_administrator_connection()
      and private.administrator_session_allowed(c.id, s.session_id)
      and exists (select 1 from public.admin_memberships m where m.context_id = c.id and m.status = 'active')
    ))
    and (c.kind <> 'staff' or exists (select 1 from public.staff_assignments a where a.staff_context_id = c.id and a.status = 'active' and a.ended_at is null))
    and (c.kind <> 'resident' or exists (select 1 from public.allocations a where a.resident_context_id = c.id and a.ended_at is null))
    and s.session_id = case when (select auth.jwt()->>'session_id') ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
      then (select auth.jwt()->>'session_id')::uuid else null end
  limit 1;
$$;

create or replace function private.current_context_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.active_context_id
  from private.account_sessions s
  join public.account_contexts c on c.id = s.active_context_id
  join auth.sessions live on live.id = s.session_id and live.user_id = s.auth_user_id
  where s.auth_user_id = (select auth.uid()) and c.auth_user_id = s.auth_user_id and c.status = 'active'
    and (live.not_after is null or live.not_after > now())
    and private.portal_session_allowed(c.id, s.portal_pin_version)
    and private.account_session_allowed(c.id, s.session_id)
    and (c.kind <> 'admin' or (
      private.backend_administrator_connection()
      and private.administrator_session_allowed(c.id, s.session_id)
      and exists (select 1 from public.admin_memberships m where m.context_id = c.id and m.status = 'active')
    ))
    and (c.kind <> 'staff' or exists (select 1 from public.staff_assignments a where a.staff_context_id = c.id and a.status = 'active' and a.ended_at is null))
    and (c.kind <> 'resident' or exists (select 1 from public.allocations a where a.resident_context_id = c.id and a.ended_at is null))
    and s.session_id = case when (select auth.jwt()->>'session_id') ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
      then (select auth.jwt()->>'session_id')::uuid else null end
  limit 1;
$$;
