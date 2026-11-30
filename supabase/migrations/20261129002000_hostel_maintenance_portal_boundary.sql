-- Repair records belong to their housing relationship. Broader administrator
-- access to properties, media and platform announcements does not grant it.
alter policy maintenance_related_read on public.maintenance_issues using (
  case private.current_kind()
    when 'resident' then reporter_context_id = private.current_context_id()
    when 'manager' then private.can_manage_residence(residence_id)
    when 'staff' then exists (select 1 from public.staff_assignments s where s.id = assigned_staff_id
      and s.staff_context_id = private.current_context_id() and s.status = 'active' and s.ended_at is null)
    else false
  end
);

-- Event access already follows maintenance_issues. Also scope repair ratings,
-- historical notices and maintenance photos owned by former admin reporters.
alter policy repair_reviews_related_read on public.repair_reviews using (
  private.current_kind() in ('resident', 'manager', 'staff')
  and (resident_context_id = private.current_context_id()
    or exists (select 1 from public.maintenance_issues i where i.id = issue_id))
);

create policy maintenance_media_housing_scope on public.media_assets as restrictive for select to authenticated
  using (purpose not in ('maintenance', 'repair') or private.current_kind() is distinct from 'admin');
create policy maintenance_notice_housing_scope on public.notifications as restrictive for select to authenticated
  using (category is distinct from 'issue_report' or private.current_kind() is distinct from 'admin');

-- This private projection has owner privileges and independently checks the
-- verified portal before selecting any report details or related attachments.
create or replace view private.housing_issue_details with (security_barrier = true) as
select i.id, i.residence_id, i.room_id, i.reporter_context_id, i.assigned_staff_id,
  i.title, i.details, i.category, i.urgency, i.photo_paths, i.status, i.created_at, i.updated_at, i.closed_at,
  h.name as residence_name, r.room_number, b.name as block_name, p.display_name as reporter_name,
  sp.display_name as staff_name, i.allocation_id, i.location_tag, i.visit_window, i.contact_phone, i.contact_method,
  i.deadline, i.timeframe, i.assigned_at, i.accepted_at, i.declined_at, i.decline_reason,
  i.reschedule_previous_status, i.requested_deadline, i.requested_timeframe, i.reschedule_reason,
  i.completion_notes, i.completion_paths, i.completed_at, i.confirmed_at, i.resident_feedback, i.manager_close_notes,
  s.staff_context_id, sp.email as staff_email, sp.phone as staff_phone,
  (select jsonb_agg(jsonb_build_object('action', e.event_type, 'actorId', e.actor_context_id,
    'timestamp', e.occurred_at, 'note', e.notes, 'photos', e.photo_paths) order by e.occurred_at, e.id)
    from public.maintenance_events e where e.issue_id = i.id) as history_logs,
  (select rating from public.repair_reviews rr where rr.issue_id = i.id) as repair_rating,
  i.withdrawn_by_wipe_id
from public.maintenance_issues i
join public.residences h on h.id = i.residence_id
join public.account_contexts c on c.id = i.reporter_context_id
join public.profiles p on p.id = c.auth_user_id
left join public.rooms r on r.id = i.room_id
left join public.floors f on f.id = r.floor_id
left join public.blocks b on b.id = f.block_id
left join public.staff_assignments s on s.id = i.assigned_staff_id
left join public.account_contexts sc on sc.id = s.staff_context_id
left join public.profiles sp on sp.id = sc.auth_user_id
where private.platform_access_allowed()
  and case private.current_kind()
    when 'resident' then i.reporter_context_id = private.current_context_id()
    when 'manager' then private.can_manage_residence(i.residence_id)
    when 'staff' then s.staff_context_id = private.current_context_id() and s.status = 'active' and s.ended_at is null
    else false
  end;

create or replace view private.account_activity_feed with (security_barrier = true) as
select a.id, a.event_type, a.resource_type, a.resource_id, a.occurred_at
from private.audit_events a
where private.platform_access_allowed() and private.current_context_id() is not null
  and (private.current_kind() is distinct from 'admin' or a.resource_type is distinct from 'maintenance_issue')
  and (a.actor_context_id = private.current_context_id() or private.current_kind() = 'admin');
