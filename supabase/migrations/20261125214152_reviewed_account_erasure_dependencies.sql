-- Reconcile owned room records during approved account erasure.
-- Independent maintenance work, payments, and other retained records must still be reviewed.
alter table private.account_erasures drop constraint account_erasures_state_check,
  add constraint account_erasures_state_check check (
    state in ('review','scheduled','rejected','expired','reactivated','superseded','cleaning','deleted')
  );

create function private.account_erasure_own_draft(issue uuid, contexts uuid[]) returns boolean
language sql stable set search_path='' as $$
  select exists(select 1 from public.maintenance_issues i
    where i.id=issue and i.reporter_context_id=any(contexts)
      and i.status='reported' and i.assigned_staff_id is null and i.withdrawn_by_wipe_id is null
      and not exists(select 1 from public.maintenance_events e where e.issue_id=i.id and not(e.actor_context_id=any(contexts)))
      and not exists(select 1 from public.media_assets m where m.issue_id=i.id and not(m.owner_context_id=any(contexts))));
$$;

create function private.account_erasure_blockers(subjects uuid[], contexts uuid[], reviewed boolean) returns text[]
language plpgsql stable set search_path='' as $$
declare edge record; found_reference boolean; blockers text[] := '{}'; label text;
begin
  if reviewed then
    if exists(select 1 from public.allocations a where a.primary_owner_id=any(subjects)
      and not (a.resident_context_id=any(contexts))) then
      blockers := array_append(blockers,'A room allocation belongs to a separate resident portal');
    end if;
    if exists(select 1 from public.allocations a where a.resident_context_id=any(contexts) and a.ended_at is null
      and not exists(select 1 from private.room_activation_keys k join public.rooms r on r.id=k.room_id
        join public.floors f on f.id=r.floor_id join public.blocks b on b.id=f.block_id
        join public.residences h on h.id=b.residence_id and h.status='approved'
        where k.room_id=a.room_id and k.revoked_at is null and k.claimed_by=a.resident_context_id)) then
      blockers := array_append(blockers,'An active room needs its claimed key and approved residence reconciled before removal');
    end if;
    if exists(select 1 from public.maintenance_issues i where
      (i.reporter_context_id=any(contexts) or exists(select 1 from public.allocations a
        where a.id=i.allocation_id and a.resident_context_id=any(contexts)))
      and not private.account_erasure_own_draft(i.id,contexts)) then
      blockers := array_append(blockers,'A maintenance case has shared staff, management or retained repair records');
    end if;
  end if;
  if exists(select 1 from public.account_contexts c where c.id=any(contexts) and c.kind in ('admin','officer'))
      or exists(select 1 from private.support_memberships m where m.context_id=any(contexts)) then
    blockers := array_append(blockers,'Governed administrator, officer or support identity');
  end if;
  if exists(select 1 from public.media_assets m where m.owner_context_id=any(contexts)
      and (m.state not in ('ready','failed') or (m.purpose<>'avatar' and not (
        reviewed and m.purpose='maintenance' and exists(select 1 from public.allocations a
          where a.id=m.allocation_id and a.resident_context_id=any(contexts))
      ))))
      or exists(select 1 from public.profiles p join public.media_assets m on m.id=p.avatar_asset_id
        where m.owner_context_id=any(contexts) and not (p.id=any(subjects))) then
    blockers := array_append(blockers,'A photograph is shared with another account, belongs to retained evidence, or has an upload still in progress');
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

    if reviewed and (
      (edge.schema_name,edge.table_name,edge.field_name) in (
        ('public','allocations','resident_context_id'), ('public','allocations','primary_owner_id'),
        ('public','maintenance_issues','reporter_context_id'), ('public','repair_reviews','resident_context_id'),
        ('public','staff_reviews','resident_context_id'), ('private','resident_pin_credentials','primary_owner_id'),
        ('private','room_activation_keys','claimed_by'), ('private','room_key_deliveries','recipient_context_id')
      )
    ) then
      continue;
    elsif reviewed and edge.schema_name='public' and edge.table_name='maintenance_events' then
      select exists(select 1 from public.maintenance_events e where e.actor_context_id=any(contexts)
        and not private.account_erasure_own_draft(e.issue_id,contexts)) into found_reference;
    elsif edge.schema_name='private' and edge.table_name='audit_events' then
      select exists(select 1 from private.audit_events a where a.actor_context_id=any(contexts)
        and a.event_type not in ('own_profile_updated','market_chat_encryption_enabled','manager_secret_key_issued','manager_secret_key_rotated')
        and not (reviewed and a.event_type in ('maintenance_reported','maintenance_details_updated',
          'photograph_uploaded','resident_pin_activated','resident_room_self_released')))
        into found_reference;
    elsif edge.schema_name='private' and edge.table_name='account_enrollments' then
      select exists(select 1 from private.account_enrollments e
        where (e.initiator_context_id=any(contexts) or e.primary_owner_id=any(subjects)
          or e.auth_user_id=any(subjects) or e.linked_context_id=any(contexts))
        and not (reviewed and e.kind='resident'
          and (e.auth_user_id is null or e.auth_user_id=any(subjects))
          and (e.linked_context_id is null or e.linked_context_id=any(contexts)))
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
        when edge.table_name like '%payment%' then 'A retained payment or checkout references this account'
        when edge.table_name like '%order%' then 'A marketplace order or handover history references this account'
        when edge.table_name in ('market_messages','market_reviews') then 'A shared marketplace conversation or review references this account'
        when edge.table_name in ('stores','seller_applications') then 'An owned store or seller application requires separate review'
        when edge.table_name in ('manager_assignments','residences','residence_change_requests') then 'A property or management assignment requires separate review'
        when edge.table_name like '%staff%' then 'A staff assignment or employment record requires separate review'
        when edge.table_name='account_enrollments' then 'A linked enrollment or invitation belongs to an independent portal or shared record'
        when edge.table_name='room_key_deliveries' then 'The account sent room keys as a property manager'
        when edge.table_name='audit_events' then 'A retained operational audit event references this account'
        when edge.table_name like 'support_%' then 'A retained support case references this account'
        when edge.table_name like 'content_%' then 'A moderation case or retained safety evidence references this account'
        else format('A retained %s record references this account',replace(edge.table_name,'_',' '))
      end;
      if not (label=any(blockers)) then blockers := array_append(blockers,label); end if;
    end if;
  end loop;
  return blockers;
end;
$$;

create or replace function private.account_erasure_blockers(subjects uuid[], contexts uuid[]) returns text[]
language sql stable set search_path='' as $$
  select private.account_erasure_blockers(subjects,contexts,false);
$$;

create or replace function private.guard_room_key_delivery() returns trigger language plpgsql set search_path='' as $$
declare actor uuid;key_row record;recipient record;notice public.notifications;proof_version text;
begin
 if tg_op='DELETE' and private.account_erasure_writing(old.recipient_context_id,null) then return old;end if;
 if tg_op<>'INSERT' then raise exception using errcode='42501',message='Room-key delivery history is immutable';end if;
 if current_setting('transaction_isolation')<>'read committed' then raise exception using errcode='42501',message='Room-key delivery requires READ COMMITTED';end if;
 actor:=private.current_context_id();proof_version:=current_setting('pinevela.room_key_delivery_version',true);
 if actor is null or actor is distinct from new.actor_context_id or private.current_kind() is distinct from 'manager'
  or proof_version is distinct from new.manager_key_version::text or not private.account_feature_allowed(actor,'rooms')
  or not private.account_session_allowed(actor,(auth.jwt()->>'session_id')::uuid)
  or not private.platform_access_allowed() then
  raise exception using errcode='42501',message='Current assigned manager session and own operation key required';end if;
 if not exists(select 1 from private.manager_operation_keys m where m.manager_context_id=actor and m.version=new.manager_key_version
  and m.key_hash is not null and(m.locked_until is null or m.locked_until<=clock_timestamp())) then
  raise exception using errcode='42501',message='Current manager operation key required';end if;
 -- Lock current relationships in the same order as claim/release; guard direct trusted inserts too.
 perform id from public.account_contexts where id=actor and kind='manager'and status='active'for share;
 if not found then raise exception using errcode='42501',message='Current assigned manager session required';end if;
 perform manager_context_id from private.manager_operation_keys where manager_context_id=actor and version=new.manager_key_version
  and key_hash is not null and(locked_until is null or locked_until<=clock_timestamp())for share;
 if not found then raise exception using errcode='42501',message='Current manager operation key required';end if;
 perform id from public.residences where id=new.residence_id and status='approved'for update;
 if not found then raise exception using errcode='42501',message='Current approved residence required';end if;
 perform id from public.manager_assignments where manager_context_id=actor and residence_id=new.residence_id and ended_at is null for share;
 if not found then raise exception using errcode='42501',message='Current residence assignment required';end if;
 select k.*,b.residence_id,r.room_number,b.name as block_name,h.name as residence_name into key_row from private.room_activation_keys k join public.rooms r on r.id=k.room_id
  join public.floors f on f.id=r.floor_id join public.blocks b on b.id=f.block_id join public.residences h on h.id=b.residence_id where k.id=new.key_id for update of k,r;
 if key_row.id is null or key_row.revoked_at is not null or key_row.room_id is distinct from new.room_id
  or key_row.residence_id is distinct from new.residence_id or not private.residence_has_reviewed_setup(new.residence_id)
  or not exists(select 1 from public.residences where id=new.residence_id and status='approved')
  or not exists(select 1 from public.manager_assignments where manager_context_id=actor and residence_id=new.residence_id and ended_at is null) then
  raise exception using errcode='42501',message='Current key for assigned approved residence required';end if;
 perform id from public.account_contexts where id=new.recipient_context_id and kind='primary'and status='active'for share;
 if not found then raise exception using errcode='42501',message='Active verified primary recipient required';end if;
 select * into recipient from private.room_key_delivery_recipient(new.recipient_email);
 if recipient.context_id is null or recipient.context_id is distinct from new.recipient_context_id
  or(select count(*)from private.room_key_delivery_recipient(new.recipient_email))<>1 then
  raise exception using errcode='42501',message='One verified recipient with active primary account required';end if;
 if (key_row.claimed_by is null) is distinct from (key_row.claimed_at is null)
  or exists(select 1 from public.allocations where room_id=new.room_id and ended_at is null and primary_owner_id is distinct from recipient.auth_user_id)
  or key_row.claimed_by is not null and not exists(select 1 from public.allocations where room_id=new.room_id and ended_at is null
     and resident_context_id=key_row.claimed_by and primary_owner_id=recipient.auth_user_id)
  or key_row.claimed_by is null and exists(select 1 from public.allocations where room_id=new.room_id and ended_at is null) then
  raise exception using errcode='42501',message='Occupied room key belongs only to its current resident owner';end if;
 if private.system_wipe_row_paused('private','room_key_deliveries','{}'::jsonb,jsonb_build_object(
  'residence_id',new.residence_id,'room_id',new.room_id,'actor_context_id',actor,'context_id',new.recipient_context_id)) then
  raise exception using errcode='55000',message='Reviewed wipe records are paused for recovery verification';end if;
 select * into notice from public.notifications where id=new.notification_id;
 if notice.id is null or notice.sender_context_id is distinct from actor or notice.category is distinct from 'verification'
  or notice.title is distinct from 'Room activation key received' or notice.admin_message_type is not null
  or notice.link is distinct from '/user/dashboard?tab=login-room'
  or notice.message is distinct from ('Room '||key_row.room_number||' at "'||key_row.residence_name||'" ('||key_row.block_name||'). Your activation key is '||key_row.code||'. Use it when activating your separately verified resident account.'||case when new.custom_note=''then ''else E'\n\n'||new.custom_note end)
  or new.payload_digest is distinct from encode(sha256(convert_to(jsonb_build_array(new.key_id,new.recipient_email,new.custom_note)::text,'UTF8')),'hex')
  or (select count(*)from public.notification_recipients where notification_id=notice.id)<>1
  or not exists(select 1 from public.notification_recipients where notification_id=notice.id and context_id=new.recipient_context_id)
  or notice.created_at<transaction_timestamp() then
  raise exception using errcode='42501',message='Exact new recipient notification required';end if;
 new.created_at:=clock_timestamp();return new;
end;
$$;

create or replace function private.execute_account_erasure(request_id uuid) returns text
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
    issue:=array_to_string(private.account_erasure_blockers(request.subjects,request.contexts,request.mode='admin'),'; ');
  end if;
  if request.mode='admin' and coalesce(issue,'')='' and exists(
    select 1 from public.allocations where resident_context_id=any(request.contexts) and ended_at is null) then
    issue:='Release the reviewed digital room allocation before erasing its account';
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
  if request.mode='admin' then
    delete from public.repair_reviews where resident_context_id=any(request.contexts);
    delete from public.staff_reviews where resident_context_id=any(request.contexts);
    delete from public.maintenance_issues i
      where i.reporter_context_id=any(request.contexts) and private.account_erasure_own_draft(i.id,request.contexts);
    update private.room_activation_keys set claimed_by=null,claimed_at=null,
      revoked_at=coalesce(revoked_at,clock_timestamp()) where claimed_by=any(request.contexts);
    delete from public.allocations where resident_context_id=any(request.contexts);
    delete from private.room_key_deliveries where recipient_context_id=any(request.contexts);
    delete from private.resident_pin_credentials where primary_owner_id=any(request.subjects);
  end if;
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
  -- An existing self-service timer cannot veto an administrator review. When
  -- only a linked portal was removed, its owner's remaining timer stays active.
  if request.mode='admin' then
    update private.account_erasures e set state='superseded',decided_at=clock_timestamp(),
      target_context_id=null,subjects='{}',contexts='{}',last_issue=null
      where e.state='scheduled' and e.mode='self' and e.target_context_id=any(request.contexts);
    update private.account_erasures e
      set subjects=array(select s from unnest(e.subjects) s where not(s=any(request.subjects)) order by s),
          contexts=array(select x from unnest(e.contexts) x where not(x=any(request.contexts)) order by x)
      where e.state='scheduled' and e.mode='self' and e.subjects && request.subjects;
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

revoke all on function private.account_erasure_own_draft(uuid,uuid[]),
  private.account_erasure_blockers(uuid[],uuid[],boolean)
  from public,anon,authenticated,pinevela_backend,pinevela_catalog;
