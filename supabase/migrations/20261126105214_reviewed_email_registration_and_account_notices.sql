-- Permanent email signup blocks use verified addresses and retain only a keyed digest.
create table private.email_registration_secret (
  singleton boolean primary key default true check (singleton),
  secret bytea not null check (octet_length(secret)=32)
);
insert into private.email_registration_secret (secret) values (extensions.gen_random_bytes(32));
create table private.email_registration_blocks (
  email_key bytea primary key check (octet_length(email_key)=32),
  proposal_id uuid not null unique references public.admin_proposals(id),
  created_at timestamptz not null default clock_timestamp()
);
create table private.account_action_email_outbox (
  id uuid primary key default gen_random_uuid(),
  reference uuid not null,
  recipient_email text not null check (length(recipient_email) between 3 and 254),
  kinds text[] not null check (cardinality(kinds)>0),
  action text not null check (action in ('delete','ban','restrict','restore','close-manager','block-email','allow-email')),
  reason text not null check (length(btrim(reason)) between 3 and 500),
  ban_until timestamptz,
  attempts smallint not null default 0 check (attempts between 0 and 6),
  available_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp()+interval '24 hours'),
  unique(reference,recipient_email),
  check ((action='ban')=(ban_until is not null))
);
create index account_action_email_outbox_due on private.account_action_email_outbox(available_at,id);
create index account_action_email_outbox_expiry on private.account_action_email_outbox(expires_at);
alter table private.email_registration_secret enable row level security;
alter table private.email_registration_blocks enable row level security;
alter table private.account_action_email_outbox enable row level security;
revoke all on private.email_registration_secret,private.email_registration_blocks,private.account_action_email_outbox
  from public,anon,authenticated,pinevela_backend,pinevela_catalog;

create function private.registration_email_key(address text) returns bytea
language sql stable strict set search_path='' as $$
  select extensions.hmac(convert_to(lower(btrim(address)),'UTF8'),secret,'sha256')
  from private.email_registration_secret where singleton;
$$;
create function private.email_registration_blocked(address text) returns boolean
language sql stable set search_path='' as $$
  select exists(select 1 from private.email_registration_blocks b where b.email_key=private.registration_email_key(address));
$$;

-- Auth signup executes under the provider role. The trigger can read one block
-- decision without giving that role access to the protected tables or digest key.
create function private.reject_blocked_email_registration() returns trigger
language plpgsql security definer set search_path='' as $$
declare address text;
begin
  if tg_relid='auth.users'::regclass then
    if tg_op='UPDATE' and lower(btrim(new.email)) is not distinct from lower(btrim(old.email))
      and (old.email_confirmed_at is not null or new.email_confirmed_at is null) then return new; end if;
    address:=new.email;
  elsif tg_relid='public.account_contexts'::regclass then
    if tg_op='UPDATE' and not (old.status='pending' and new.status='active') then return new; end if;
    select u.email into address from auth.users u where u.id=new.auth_user_id;
  else
    raise exception 'Unsupported registration guard source' using errcode='42501';
  end if;
  if private.email_registration_blocked(address) then
    raise exception 'PineVela email registration is blocked' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function private.registration_email_key(text),private.email_registration_blocked(text),
  private.reject_blocked_email_registration() from public,anon,authenticated,pinevela_backend,pinevela_catalog;
create trigger pinevela_blocked_email_auth_registration before insert or update of email,email_confirmed_at
  on auth.users for each row execute function private.reject_blocked_email_registration();
create trigger pinevela_blocked_email_portal_registration before insert or update of status
  on public.account_contexts for each row execute function private.reject_blocked_email_registration();

create function private.guard_email_registration_block() returns trigger
language plpgsql set search_path='' as $$
declare review_action text; reviewed_key bytea; expected_action text;
begin
  if tg_op='UPDATE' then raise exception 'Use a reviewed email registration decision' using errcode='42501'; end if;
  expected_action:=case when tg_op='INSERT' then 'block-email' else 'allow-email' end;
  select p.preview->>'action', decode(p.preview->>'registrationEmailKey','hex')
    into review_action,reviewed_key from public.admin_proposals p
    where p.id::text=current_setting('pinevela.account_action_proposal_id',true)
      and p.kind='account_action' and p.status='executed'
      and p.executed_by_context_id=private.approval_authorized_context()
      and current_setting('pinevela.account_action_confirmation',true)='APPLY ACCOUNT POLICY';
  if review_action is distinct from expected_action
    or reviewed_key is distinct from (case when tg_op='INSERT' then new.email_key else old.email_key end)
    or (tg_op='INSERT' and new.proposal_id::text is distinct from current_setting('pinevela.account_action_proposal_id',true)) then
    raise exception 'Use a reviewed email registration decision' using errcode='42501';
  end if;
  return case when tg_op='INSERT' then new else old end;
end;
$$;
revoke all on function private.guard_email_registration_block() from public,anon,authenticated,pinevela_backend,pinevela_catalog;
create trigger pinevela_email_registration_block_authority before insert or update or delete
  on private.email_registration_blocks for each row execute function private.guard_email_registration_block();

create or replace function private.valid_account_review(action text,features jsonb,duration jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare amount numeric; multiplier numeric;
begin
  if action in ('close-manager','block-email','allow-email') then return features='[]'::jsonb and duration='null'::jsonb;end if;
  if action is null or action not in('ban','restrict','restore') or jsonb_typeof(features) is distinct from 'array' then return false;end if;
  if action='restrict' then
    return duration='null'::jsonb and jsonb_array_length(features) between 1 and 6
      and not exists(select 1 from jsonb_array_elements(features) f where jsonb_typeof(f)<>'string'
        or f#>>'{}' not in('subaccounts','rooms','orders','publishing','messaging','maintenance'))
      and (select count(distinct f)=count(*) from jsonb_array_elements(features) f);
  end if;
  if features<>'[]'::jsonb then return false;end if;
  if action='restore' then return duration='null'::jsonb;end if;
  if jsonb_typeof(duration) is distinct from 'object' or not duration ?& array['amount','unit']
    or (select count(*) from jsonb_object_keys(duration))<>2 or jsonb_typeof(duration->'amount') is distinct from 'number' then return false;end if;
  amount:=(duration->>'amount')::numeric;
  multiplier:=case duration->>'unit' when 'hours' then 3600000 when 'days' then 86400000
    when 'weeks' then 604800000 when 'months' then 2592000000 when 'years' then 31536000000 else null end;
  return multiplier is not null and amount>=1 and amount=trunc(amount) and amount*multiplier<=3153600000000;
end;
$$;

create or replace function private.account_review_preview(target uuid,action text,features jsonb,duration jsonb) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('version',2,'action',action,'features',features,'duration',duration,
    'target',jsonb_build_object('id',c.id,'kind',c.kind,'status',c.status,'authUserId',c.auth_user_id,
      'primaryOwnerId',coalesce(c.primary_owner_id,c.auth_user_id),'name',p.display_name),
    'scope',case when action in ('block-email','allow-email') then
      jsonb_set(private.account_review_scope(c.id),'{affected}',jsonb_build_array(c.id))
      else private.account_review_scope(c.id) end,'roster',private.recovery_roster())
    || case when action in ('block-email','allow-email') then
      jsonb_build_object('registrationEmailKey',encode(private.registration_email_key(u.email),'hex')) else '{}'::jsonb end
    || case when action='close-manager' then jsonb_build_object('closureRequest',
      (select jsonb_build_object('id',q.id,'reason',q.reason,'requestWaiver',q.request_waiver,'createdAt',q.created_at)
       from private.manager_closure_requests q where q.manager_context_id=c.id and q.state in('pending','reviewing')),
      'managerKeyVersion',(select k.version from private.manager_operation_keys k where k.manager_context_id=c.id and k.key_hash is not null),
      'retainedRestrictions',coalesce((select jsonb_agg(to_jsonb(b) order by b.id) from public.registration_bans b
       where b.account_context_id=c.id or b.account_context_id in(select id from public.account_contexts root
        where root.kind='primary' and root.auth_user_id=coalesce(c.primary_owner_id,c.auth_user_id))),'[]'::jsonb),
      'identityRetained',true,'historyRetained',true,'otherPortalsRetained',true) else '{}'::jsonb end
  from public.account_contexts c join public.profiles p on p.id=c.auth_user_id
  left join auth.users u on u.id=c.auth_user_id and action in ('block-email','allow-email')
  where c.id=target and c.kind<>'admin' and c.status<>'closed'
    and (action not in ('block-email','allow-email') or (u.email_confirmed_at is not null and not u.is_anonymous
      and nullif(btrim(u.email),'') is not null
      and private.email_registration_blocked(u.email)=(action='allow-email')))
    and (action<>'close-manager' or (private.unassigned_manager_closable(c.id)
      and exists(select 1 from private.manager_closure_requests q where q.manager_context_id=c.id and q.state in('pending','reviewing'))));
$$;

create or replace function private.account_policy_executed() returns trigger
language plpgsql set search_path='' as $$
declare ms numeric;until_at timestamptz;old_policy private.account_policies;selected_features text[];
begin
 if new.preview->>'action'='close-manager' then return new;end if;
 if new.kind<>'account_action' or new.status<>'executed' or old.status='executed' then return new;end if;
 if new.preview->>'action'='block-email' then
  insert into private.email_registration_blocks(email_key,proposal_id)
    values(decode(new.preview->>'registrationEmailKey','hex'),new.id);
  return new;
 elsif new.preview->>'action'='allow-email' then
  delete from private.email_registration_blocks where email_key=decode(new.preview->>'registrationEmailKey','hex');
  return new;
 end if;
 select * into old_policy from private.account_policies where context_id=new.target_context_id for update;
 selected_features:=case new.preview->>'action' when 'restore' then '{}'::text[]
   when 'restrict' then array(select jsonb_array_elements_text(new.preview->'features')) else coalesce(old_policy.features,'{}') end;
 until_at:=old_policy.ban_until;
 if new.preview->>'action'='restore' then until_at:=null;
 elsif new.preview->>'action'='ban' then
  ms:=(new.preview#>>'{duration,amount}')::numeric*case new.preview#>>'{duration,unit}'
    when 'hours' then 3600000 when 'days' then 86400000 when 'weeks' then 604800000
    when 'months' then 2592000000 when 'years' then 31536000000 end;
  until_at:=new.executed_at+ms*interval '1 millisecond';
 end if;
 insert into private.account_policies(context_id,revision,proposal_id,applied_by,applied_at,reason,features,ban_until)
  values(new.target_context_id,coalesce(old_policy.revision,0)+1,new.id,new.executed_by_context_id,new.executed_at,new.reason,selected_features,until_at)
  on conflict(context_id) do update set revision=excluded.revision,proposal_id=excluded.proposal_id,
   applied_by=excluded.applied_by,applied_at=excluded.applied_at,reason=excluded.reason,features=excluded.features,ban_until=excluded.ban_until;
 if new.preview->>'action' in('ban','restore') then
  insert into private.account_access_epochs(context_id,valid_after,proposal_id)
    select x::uuid,new.executed_at,new.id from jsonb_array_elements_text(new.preview#>'{scope,affected}') x
    on conflict(context_id) do update set valid_after=excluded.valid_after,proposal_id=excluded.proposal_id;
 end if;
 return new;
end;
$$;
