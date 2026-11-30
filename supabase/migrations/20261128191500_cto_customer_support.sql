-- Keep the existing operator helper for deployed moderation code while the
-- new support inbox and case RLS use the stricter role boundary.
create function private.support_case_operator() returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.admin_memberships m
    where m.context_id = private.current_context_id()
      and m.status = 'active' and m.slot in (1, 4)
  ) or exists (
    select 1 from private.support_memberships m
    where m.context_id = private.current_context_id() and m.status = 'active'
  );
$$;

revoke all on function private.support_case_operator() from public, anon, authenticated;
grant execute on function private.support_case_operator() to pinevela_backend;

alter policy support_ticket_read on private.support_tickets
  using (requester_context_id = private.current_context_id() or private.support_case_operator());
alter policy support_message_read on private.support_messages
  using ((not internal or private.support_case_operator())
    and exists (select 1 from private.support_tickets t where t.id = ticket_id));
