-- An enrolled, active manager may request inspection of their own residence.
-- This application still needs inspection, approval and the full setup review.
alter table public.verification_cases add column submitted_from_manager_portal boolean not null default false;

create or replace function private.guard_manager_registration_generation()
returns trigger language plpgsql set search_path='' as $$
declare generation integer;
begin
  if tg_op='UPDATE' then
    if new.submitted_from_manager_portal is distinct from old.submitted_from_manager_portal then
      raise exception using errcode='42501',message='Registration submission origin is immutable';
    end if;
    if private.operational_wipe_write_allowed(tg_table_schema,tg_table_name,tg_op,to_jsonb(old),to_jsonb(new)) then return new; end if;
    if new.manager_generation is distinct from old.manager_generation then
      raise exception using errcode='42501',message='Inspection generation is immutable';
    end if;
    return new;
  end if;
  new.submitted_from_manager_portal := false;
  if new.kind<>'manager_registration' then return new; end if;
  if private.current_kind()='manager' then
    select e.manager_generation into generation
      from private.account_enrollments e
      join public.account_contexts c on c.id=e.linked_context_id
      join public.profiles p on p.id=c.auth_user_id and p.primary_owner_id=c.primary_owner_id
      join auth.users u on u.id=p.id and lower(u.email)=e.invited_email
      join public.residences r on r.id=new.residence_id and r.primary_owner_id=c.primary_owner_id
      join public.manager_assignments a on a.residence_id=r.id and a.manager_context_id=c.id and a.ended_at is null
      where c.id=new.applicant_context_id and c.id=private.current_context_id()
        and c.kind='manager' and c.status='active' and c.auth_user_id=auth.uid()
        and e.kind='manager' and e.status='completed' and e.auth_user_id=auth.uid()
        and e.primary_owner_id=c.primary_owner_id and e.verified_at is not null
        and r.status='inspection' and new.status='inspection_pending'
        and u.email_confirmed_at is not null and not u.is_anonymous
        and private.account_feature_allowed(c.id,'subaccounts')
        and not exists(select 1 from public.manager_assignments other
          where other.manager_context_id=c.id and other.ended_at is null and other.residence_id<>r.id)
        and not exists(select 1 from public.verification_cases v where v.residence_id=r.id and v.kind='manager_registration');
    new.submitted_from_manager_portal := true;
  else
    select e.manager_generation into generation from private.account_enrollments e
      join public.account_contexts c on c.id=e.linked_context_id
      where c.id=new.applicant_context_id and c.kind='manager' and c.status='pending' and e.kind='manager'
        and e.verified_at is not null and e.status='pending_review' and e.primary_owner_id=auth.uid()
        and e.initiator_context_id=private.current_context_id() and private.current_kind()='primary';
  end if;
  if generation is null then raise exception using errcode='42501',message='Current verified manager enrollment required'; end if;
  new.manager_generation:=generation;
  return new;
end;
$$;
