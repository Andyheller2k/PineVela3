-- Reviewed, targeted identity erasure. Applying this migration never erases an account.
create table private.account_erasures (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('self', 'admin')),
  target_context_id uuid,
  target_kind text not null,
  subjects uuid[] not null,
  contexts uuid[] not null,
  reason text not null check (length(btrim(reason)) between 3 and 500),
  state text not null check (state in ('review', 'scheduled', 'rejected', 'expired', 'reactivated', 'cleaning', 'deleted')),
  requested_at timestamptz not null default clock_timestamp(),
  deadline timestamptz not null,
  decided_at timestamptz,
  deleted_at timestamptz,
  roster_revision bigint,
  finalized_by uuid,
  execution_xid text,
  retry_at timestamptz,
  last_issue text
);
create index account_erasures_due on private.account_erasures(deadline) where state='scheduled';
create index account_erasures_subjects on private.account_erasures using gin(subjects) where state in ('scheduled','review');
create table private.account_erasure_votes (
  erasure_id uuid not null references private.account_erasures(id),
  administrator_id uuid not null,
  slot smallint not null,
  decision text not null check (decision in ('approved', 'rejected')),
  decided_at timestamptz not null default clock_timestamp(),
  primary key(erasure_id, administrator_id)
);
create table private.account_erasure_media (
  erasure_id uuid not null references private.account_erasures(id),
  path text not null unique,
  object_id uuid not null,
  retry_at timestamptz not null default clock_timestamp(),
  primary key(erasure_id, path)
);
alter table private.account_erasures enable row level security;
alter table private.account_erasure_votes enable row level security;
alter table private.account_erasure_media enable row level security;
revoke all on private.account_erasures, private.account_erasure_votes, private.account_erasure_media
  from public, anon, authenticated, pinevela_backend, pinevela_catalog;

create function private.account_erasure_due(subject uuid) returns timestamptz
language sql stable set search_path='' as $$
  select deadline from private.account_erasures where state='scheduled' and subjects @> array[subject] limit 1;
$$;

create function private.guard_erasure_session_binding() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if private.account_erasure_due(new.auth_user_id) is not null then
    raise exception using errcode='42501', message='Account deletion is scheduled';
  end if;
  return new;
end;
$$;
create trigger account_erasure_session_guard before insert or update on private.account_sessions
for each row execute function private.guard_erasure_session_binding();

-- Shared Auth subjects may carry several portals. Only saved ownership links
-- expand the scope. Housing assignments and employment never imply ownership.
create function private.account_erasure_scope(target uuid) returns table(subjects uuid[], contexts uuid[], kind text)
language sql stable set search_path='' as $$
  with recursive root as (
    select c.* from public.account_contexts c where c.id=target
  ), owned(id) as (
    select auth_user_id from root
    union
    select p.id from owned o join public.profiles p on p.primary_owner_id=o.id
  )
  select array(select id from owned order by id),
    array(select c.id from public.account_contexts c join owned o on o.id=c.auth_user_id order by c.id),
    root.kind from root;
$$;

-- Blocking relationships are checked against the native schema, including
-- cascading foreign keys. A cascade does not make a shared row personal data.
create function private.account_erasure_blockers(subjects uuid[], contexts uuid[]) returns text[]
language plpgsql stable set search_path='' as $$
declare edge record; found_reference boolean; blockers text[] := '{}'; label text;
begin
  if exists(select 1 from public.account_contexts c where c.id=any(contexts) and c.kind in ('admin','officer'))
      or exists(select 1 from private.support_memberships m where m.context_id=any(contexts)) then
    blockers := array_append(blockers,'Governed administrator, officer or support identity');
  end if;
  if exists(select 1 from public.media_assets m where m.owner_context_id=any(contexts)
      and (m.purpose<>'avatar' or m.state not in ('ready','failed')))
      or exists(select 1 from public.profiles p join public.media_assets m on m.id=p.avatar_asset_id
        where m.owner_context_id=any(contexts) and not (p.id=any(subjects))) then
    blockers := array_append(blockers,'Shared media or a photograph upload still in progress');
  end if;
  if exists(select 1 from storage.objects o where
      to_jsonb(o)->>'owner_id'=any(array(select s::text from unnest(subjects) s))
      or to_jsonb(o)->>'owner'=any(array(select s::text from unnest(subjects) s))
      or (o.bucket_id='pinevela-media' and split_part(o.name,'/',2)=any(array(select x::text from unnest(contexts) x))
          and not exists(select 1 from public.media_assets m where m.object_path=o.name and m.owner_context_id=any(contexts)))) then
    blockers := array_append(blockers,'Unreconciled stored files');
  end if;
  if exists(select 1 from private.device_push_installations i join private.device_push_bindings b on b.installation_id=i.id
    where i.owner_auth_user_id=any(subjects) and not (b.auth_user_id=any(subjects))) then
    blockers := array_append(blockers,'A push installation shared with another account');
  end if;
  if exists(select 1 from public.account_contexts c where c.primary_owner_id=any(subjects) and not(c.id=any(contexts))) then
    blockers := array_append(blockers,'An independently owned linked portal');
  end if;

  for edge in
    select distinct ns.nspname as schema_name, t.relname as table_name, a.attname as field_name,
      f.confrelid='public.account_contexts'::regclass as context_ref, f.confdeltype as on_delete
    from pg_constraint f join pg_class t on t.oid=f.conrelid join pg_namespace ns on ns.oid=t.relnamespace
    cross join lateral unnest(f.conkey,f.confkey) pair(local_field,remote_field)
    join pg_attribute a on a.attrelid=f.conrelid and a.attnum=pair.local_field
    join pg_attribute r on r.attrelid=f.confrelid and r.attnum=pair.remote_field
    where f.contype='f' and r.attname='id'
      and f.confrelid in ('auth.users'::regclass,'public.profiles'::regclass,'public.account_contexts'::regclass)
  loop
    if edge.schema_name='auth' and edge.on_delete='c' then continue; end if;
    if edge.schema_name||'.'||edge.table_name = any(array[
      'public.profiles','public.account_contexts','public.media_assets',
      'private.account_sessions','private.account_appearance','private.account_access_epochs',
      'private.portal_access_keys','private.manager_operation_keys','private.manager_settings',
      'private.legal_acceptances','private.companion_preferences','private.companion_turns',
      'private.device_push_installations','private.device_push_bindings','public.notification_recipients'
    ]) then continue; end if;

    if edge.schema_name='private' and edge.table_name='audit_events' then
      select exists(select 1 from private.audit_events a where a.actor_context_id=any(contexts)
        and a.event_type not in ('own_profile_updated','market_chat_encryption_enabled','manager_secret_key_issued','manager_secret_key_rotated'))
        into found_reference;
    elsif edge.schema_name='private' and edge.table_name='account_enrollments' then
      select exists(select 1 from private.account_enrollments e
        where (e.initiator_context_id=any(contexts) or e.primary_owner_id=any(subjects)
          or e.auth_user_id=any(subjects) or e.linked_context_id=any(contexts))
        and (not(e.initiator_context_id=any(contexts)) or e.kind in ('staff','officer')
          or (e.auth_user_id is not null and not(e.auth_user_id=any(subjects)))
          or (e.linked_context_id is not null and not(e.linked_context_id=any(contexts)))
          or e.room_id is not null or e.residence_id is not null)) into found_reference;
    elsif edge.schema_name='private' and edge.table_name='market_chat_keys' then
      -- The private key backup is personal. Message references are checked separately.
      continue;
    elsif edge.schema_name='private' and edge.table_name='content_safety_checks' then
      select exists(select 1 from private.content_safety_checks m
        where (m.owner_context_id=any(contexts) or m.owner_auth_user_id=any(subjects))
          and (m.purpose<>'avatar' or m.verdict<>'approved' or m.ticket_id is not null))
        into found_reference;
    else
      execute format('select exists(select 1 from %I.%I where %I=any($1))',
        edge.schema_name,edge.table_name,edge.field_name)
        using case when edge.context_ref then contexts else subjects end into found_reference;
    end if;
    if found_reference then
      label := case
        when edge.table_name like '%order%' or edge.table_name like '%payment%' or edge.table_name like '%store%'
          or edge.table_name='market_messages' then 'Shared marketplace, order or payment records'
        when edge.table_name ~ 'residence|room|allocat|staff|maintenan|housing' then 'Linked housing or staff records'
        else 'Retained account, support or governance history'
      end;
      if not (label=any(blockers)) then blockers := array_append(blockers,label); end if;
    end if;
  end loop;
  return blockers;
end;
$$;

-- The narrowly scoped exception is valid only during the erasure transaction.
create function private.account_erasure_writing(context_id uuid, subject uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.account_erasures e
    where e.id::text=current_setting('pinevela.account_erasure_execution',true) and e.state='cleaning'
      and e.execution_xid=pg_current_xact_id_if_assigned()::text
      and (context_id is null or context_id=any(e.contexts))
      and (subject is null or subject=any(e.subjects)));
$$;

create or replace function private.primary_context_guard() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' then
    if new.kind='primary' and new.status<>'active' then raise exception using errcode='42501',message='New primary accounts must be active'; end if;
    return new;
  end if;
  if old.kind<>'primary' and (tg_op='DELETE' or new.kind<>'primary') then return case when tg_op='DELETE' then old else new end; end if;
  if tg_op='DELETE' then
    if private.account_erasure_writing(old.id,old.auth_user_id) then return old; end if;
    raise exception using errcode='42501',message='Retain verified primary account history';
  end if;
  if (old.id,old.kind,old.auth_user_id,old.primary_owner_id) is distinct from (new.id,new.kind,new.auth_user_id,new.primary_owner_id) then
    raise exception using errcode='42501',message='Primary identity and ownership are immutable';
  end if;
  if new.status is distinct from old.status and not private.primary_wipe_write_allowed('public','account_contexts','UPDATE',to_jsonb(old),to_jsonb(new)) then
    if old.status<>'closed' or new.status<>'active' or not exists(select 1 from private.primary_wipe_reentries r
      join private.primary_wipe_executions e on e.id=r.execution_id where r.context_id=old.id and r.auth_user_id=old.auth_user_id
        and r.transaction_id=pg_current_xact_id()::text and r.backend_pid=pg_backend_pid() and e.state='completed'
        and r.auth_user_id=auth.uid() and r.session_id::text=auth.jwt()->>'session_id') then
      raise exception using errcode='42501',message='Reviewed primary closure or verified retained re-entry required';
    end if;
  end if;
  return new;
end;
$$;

-- Detach only the target's own picture. The normal owner/settings-key checks
-- still apply to all ordinary photo edits.
create or replace function private.profile_avatar_guard() returns trigger
language plpgsql set search_path='' as $$
begin
  if (new.avatar_path,new.avatar_asset_id) is distinct from (old.avatar_path,old.avatar_asset_id) then
    if new.id=old.id and new.avatar_path is null and new.avatar_asset_id is null
      and private.account_erasure_writing(null,old.id) then return new; end if;
    if new.id is distinct from old.id or new.id is distinct from (select auth.uid()) or private.current_context_id() is null then
      raise exception using errcode='42501',message='Only the verified owner may change a profile picture';
    end if;
    if new.avatar_asset_id is not null then
      perform 1 from public.media_assets m where m.id=new.avatar_asset_id and m.owner_auth_user_id=new.id and m.purpose='avatar' and m.state='ready' for share;
      if not found then raise exception using errcode='23514',message='Use an owned ready profile image'; end if;
    end if;
  end if;
  if new.id=(select auth.uid()) and private.profile_requires_settings_key() and
    (new.display_name,new.phone,new.avatar_path,new.avatar_asset_id) is distinct from (old.display_name,old.phone,old.avatar_path,old.avatar_asset_id) then
    if private.current_kind()<>'admin' then raise exception using errcode='42501',message='Use the administrator portal and settings key for this profile'; end if;
    if private.settings_authorized_context() is null then raise exception using errcode='42501',message='Your settings key is required for administrator profile changes'; end if;
  end if;
  return new;
end;
$$;

create or replace function private.immutable_chat_identity() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='DELETE' and private.account_erasure_writing(old.context_id,null) then return old; end if;
  if tg_op<>'INSERT' then raise exception 'Chat encryption identities are immutable; a recovery phrase is required' using errcode='23514'; end if;
  if new.context_id is distinct from private.current_context_id() or private.current_kind() not in ('primary','seller') then
    raise exception 'Verified buyer or seller identity required' using errcode='23514';
  end if;
  return new;
end;
$$;

create or replace function private.retain_content_safety_history() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_table_name='content_safety_checks' and tg_op='DELETE' then
    if old.purpose='avatar' and old.verdict='approved' and old.ticket_id is null
      and private.account_erasure_writing(old.owner_context_id,old.owner_auth_user_id) then return old; end if;
  end if;
  raise exception using errcode='42501',message='Content safety evidence and decisions are retained';
end;
$$;

create function private.execute_account_erasure(request_id uuid) returns text
language plpgsql set search_path='' as $$
declare request private.account_erasures%rowtype; current_scope record; founder uuid; issue text;
begin
  select * into request from private.account_erasures where id=request_id for update;
  if not found then raise exception using errcode='42501',message='Account deletion request not found'; end if;
  if request.mode='admin' then
    founder:=private.approval_authorized_context();
    if founder is null or not exists(select 1 from public.admin_memberships m where m.context_id=founder and m.slot=1 and m.status='active')
        or request.state<>'review' or request.deadline<=clock_timestamp()
        or request.roster_revision is distinct from (select roster_revision from private.admin_pricing_state where singleton)
        or (select count(*) from private.account_erasure_votes v where v.erasure_id=request.id
            and v.decision='approved' and private.recovery_roster() @> jsonb_build_array(jsonb_build_object('id',v.administrator_id)))<2
        or current_setting('pinevela.account_erasure_confirmation',true) is distinct from 'ERASE APPROVED ACCOUNT' then
      raise exception using errcode='42501',message='Two current approvals and founder confirmation are required';
    end if;
  elsif request.state<>'scheduled' or request.deadline>clock_timestamp() then
    raise exception using errcode='42501',message='The reactivation window has not ended';
  end if;

  -- Prevent concurrent FK references to the identities or a changed attachment
  -- after the final dependency check. The caller already holds admission locks.
  perform 1 from auth.users where id=any(request.subjects) order by id for update;
  perform 1 from public.profiles where id=any(request.subjects) order by id for update;
  perform 1 from public.account_contexts where id=any(request.contexts) order by id for update;
  perform 1 from public.media_assets where owner_context_id=any(request.contexts) order by id for update;
  select * into current_scope from private.account_erasure_scope(request.target_context_id);
  if (request.subjects,request.contexts,request.target_kind)
    is distinct from (current_scope.subjects,current_scope.contexts,current_scope.kind) then
    issue:='Linked account ownership changed';
  else
    issue:=array_to_string(private.account_erasure_blockers(request.subjects,request.contexts),'; ');
  end if;
  if coalesce(issue,'')<>'' then
    update private.account_erasures set last_issue=issue,
      retry_at=clock_timestamp()+interval '1 hour',
      state=case when request.mode='admin' then 'expired' else 'scheduled' end
      where id=request.id;
    return 'blocked';
  end if;

  update private.account_erasures set state='cleaning',decided_at=clock_timestamp(),finalized_by=founder,
    execution_xid=pg_current_xact_id()::text,last_issue=null where id=request.id;
  perform set_config('pinevela.account_erasure_execution',request.id::text,true);
  insert into private.account_erasure_media(erasure_id,path,object_id)
    select request.id,m.object_path,o.id from public.media_assets m join storage.objects o
      on o.name=m.object_path and o.bucket_id=m.bucket_id where m.owner_context_id=any(request.contexts);
  update public.profiles set avatar_asset_id=null,avatar_path=null
    where id=any(request.subjects) and (avatar_asset_id is not null or avatar_path is not null);
  delete from public.media_assets where owner_context_id=any(request.contexts);
  delete from private.content_safety_checks where owner_context_id=any(request.contexts)
    and owner_auth_user_id=any(request.subjects) and purpose='avatar' and verdict='approved' and ticket_id is null;
  delete from private.market_chat_keys where context_id=any(request.contexts);
  delete from private.companion_usage where bucket=any(array(select id::text from unnest(request.contexts||request.subjects) id));
  delete from private.companion_usage_windows where bucket=any(array(select id::text from unnest(request.contexts||request.subjects) id));
  delete from public.notifications n
    where n.market_order_id is null
      and exists(select 1 from public.notification_recipients r where r.notification_id=n.id and r.context_id=any(request.contexts))
      and not exists(select 1 from public.notification_recipients r where r.notification_id=n.id and not(r.context_id=any(request.contexts)))
      and not exists(select 1 from private.device_push_publications p where p.notification_id=n.id);
  delete from private.audit_events where actor_context_id=any(request.contexts)
    or (resource_type='auth_identity' and event_type='email_password_changed' and resource_id=any(request.subjects));
  delete from private.account_enrollments where initiator_context_id=any(request.contexts)
    or primary_owner_id=any(request.subjects) or auth_user_id=any(request.subjects) or linked_context_id=any(request.contexts);
  -- Clear same-account owner links before deleting the provider subjects. The
  -- profile FK is restrictive for separate owned sign-ins.
  -- Delete the leaves before their saved primary owner.
  loop
    delete from auth.users u where u.id=any(request.subjects) and not exists(
      select 1 from public.profiles child where child.primary_owner_id=u.id);
    exit when not found;
  end loop;
  if exists(select 1 from auth.users where id=any(request.subjects)) then
    raise exception using errcode='23514',message='Account ownership could not be erased together';
  end if;
  update private.account_erasures set target_context_id=null,subjects='{}',contexts='{}',execution_xid=null,
    state=case when exists(select 1 from private.account_erasure_media m where m.erasure_id=request.id) then 'cleaning' else 'deleted' end,
    deleted_at=case when not exists(select 1 from private.account_erasure_media m where m.erasure_id=request.id) then clock_timestamp() end
    where id=request.id returning state into issue;
  update private.account_erasures set target_context_id=null,subjects='{}',contexts='{}'
    where id<>request.id and subjects && request.subjects and state in ('expired','reactivated','rejected');
  return issue;
end;
$$;

revoke all on function private.account_erasure_due(uuid),private.guard_erasure_session_binding(),
  private.account_erasure_scope(uuid),private.account_erasure_blockers(uuid[],uuid[]),
  private.account_erasure_writing(uuid,uuid),private.execute_account_erasure(uuid)
  from public,anon,authenticated,pinevela_backend,pinevela_catalog;
-- Normal profile edits and trigger checks can ask only whether an exact record
-- belongs to the current transaction's erasure receipt.
grant execute on function private.account_erasure_writing(uuid,uuid) to pinevela_backend;
