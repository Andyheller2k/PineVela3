create table private.market_wishlist_requests (
  id uuid primary key default gen_random_uuid(),
  buyer_context_id uuid not null references public.account_contexts(id) on delete cascade,
  slot smallint not null check (slot between 1 and 5),
  request_key uuid not null,
  name text not null check (length(name) between 2 and 120),
  size text not null check (length(size) <= 80),
  photo bytea check (octet_length(photo) between 1 and 262144),
  created_at timestamptz not null default clock_timestamp(),
  unique(buyer_context_id,slot),
  unique(buyer_context_id,request_key)
);

create table private.market_wishlist_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references private.market_wishlist_requests(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  price numeric(10,2) not null check (price > 0 and price <= 1000000),
  details text not null check (length(details) <= 500),
  photo bytea check (octet_length(photo) between 1 and 262144),
  created_at timestamptz not null default clock_timestamp(),
  unique(request_id,store_id)
);

-- Daily counters retain no queries, accounts, addresses or device identifiers.
-- One rotating slot per day bounds the storage even without a cleanup worker.
create table private.market_search_counts (
  listing_id uuid not null references public.listings(id) on delete cascade,
  day date not null,
  slot smallint not null check (slot = (day-date '2020-01-01') % 31),
  hits integer not null check (hits between 1 and 1000000),
  primary key(listing_id,slot)
);

create index market_wishlist_recent on private.market_wishlist_requests(created_at desc,id desc);
create index market_wishlist_offer_recent on private.market_wishlist_offers(request_id,created_at desc,id desc);
create index market_wishlist_offer_store on private.market_wishlist_offers(store_id);
create index market_search_counts_day on private.market_search_counts(day desc,listing_id);
create index market_orders_verified_handover_insights on public.market_orders(handover_verified_at desc,listing_id)
  where status='completed' and handover_verified_at is not null;

alter table private.market_wishlist_requests enable row level security;
alter table private.market_wishlist_offers enable row level security;
alter table private.market_search_counts enable row level security;
revoke all on private.market_wishlist_requests,private.market_wishlist_offers,private.market_search_counts
  from public,anon,authenticated,pinevela_backend,pinevela_catalog;

-- A request and its offers (including both photos) are account-owned data.
-- The buyer context FK removes them in all account erasure modes.
create or replace function private.account_erasure_blockers(subjects uuid[], contexts uuid[], reviewed boolean) returns text[]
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
      'private.device_push_installations','private.device_push_bindings','public.notification_recipients',
      'private.market_wishlist_requests'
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
    elsif reviewed and edge.context_ref
      and (edge.schema_name,edge.table_name,edge.field_name)=('public','notifications','sender_context_id') then
      -- Ordinary alerts can lose their sender during the approved erasure.
      -- Immutable administrator announcements still require the governed route.
      select exists(select 1 from public.notifications n
        where n.sender_context_id=any(contexts) and n.admin_message_type is not null)
        into found_reference;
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
