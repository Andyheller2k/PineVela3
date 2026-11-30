create table private.market_offers (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  photo_id uuid not null references public.media_assets(id) on delete cascade,
  kind text not null check (kind in ('discount', 'special', 'spotlight')),
  title text not null check (length(btrim(title)) between 3 and 64),
  details text not null check (length(btrim(details)) between 10 and 200),
  option_id uuid,
  option_label text,
  price numeric(12,2) not null check (price >= 0),
  regular_price numeric(12,2),
  days smallint not null check (days in (7, 14, 30)),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  submitted_at timestamptz not null default clock_timestamp(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.admin_memberships(context_id) on delete set null,
  review_note text check (length(review_note) <= 300),
  expires_at timestamptz,
  check ((option_id is null) = (option_label is null)),
  check ((kind = 'discount' and regular_price is not null and regular_price > price)
    or (kind <> 'discount' and regular_price is null)),
  check (status <> 'approved' or (reviewed_at is not null and expires_at is not null and expires_at > reviewed_at))
);

alter table private.market_offers enable row level security;
revoke all on private.market_offers from public, anon, authenticated, pinevela_backend, pinevela_catalog, service_role;
create index market_offers_listing_idx on private.market_offers(listing_id, submitted_at desc);
create index market_offers_photo_idx on private.market_offers(photo_id);
create index market_offers_review_idx on private.market_offers(status, submitted_at);
create index market_offers_live_idx on private.market_offers(expires_at) where status = 'approved';

-- Expose reviewed copy and the exact bookable price through the same public
-- listing and store projections used by the catalogue.
create view private.active_market_offers with (security_barrier = true) as
select o.id, o.listing_id, o.photo_id, o.kind, o.title, o.details, o.option_id, o.option_label,
  o.price, o.regular_price, o.expires_at, o.reviewed_at, l.currency, l.kind as listing_kind, s.name as store_name
from private.market_offers o
join private.listing_catalog l on l.id = o.listing_id
join private.store_catalog s on s.id = l.store_id
join public.stores owner on owner.id = s.id
join public.media_assets m on m.id = o.photo_id and m.owner_context_id = owner.seller_context_id
  and m.state = 'ready' and m.purpose = 'market'
left join private.listing_price_options_public p on p.id = o.option_id and p.listing_id = l.id
where o.status = 'approved' and o.expires_at > statement_timestamp() and l.is_available
  and (o.kind <> 'spotlight' or s.plan in ('pine_star', 'pine_pro'))
  and private.media_content_approved(m.id)
  and private.content_safety_approved(m.owner_context_id, 'listing_text',
    pg_catalog.encode(extensions.digest(pg_catalog.array_to_json(array[o.title, o.details])::text, 'sha256'), 'hex'))
  and ((o.option_id is not null and p.price = o.price and p.label = o.option_label)
    or (o.option_id is null and l.price = o.price and not exists (
      select 1 from private.listing_price_options_public prices where prices.listing_id = l.id)));

revoke all on private.active_market_offers from public, anon, authenticated, pinevela_backend, service_role;
grant select on private.active_market_offers to pinevela_catalog;

-- Offer-only photographs use the same private Storage bucket. The normal image
-- handler can expose one only for a currently visible offer.
create or replace function private.media_asset_is_public(asset uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.media_assets m where m.id=asset and m.state='ready' and private.media_content_approved(m.id) and (
  (m.purpose='hostel' and exists(select 1 from private.residence_catalog r where r.cover_path='/api/media/'||m.id::text or '/api/media/'||m.id::text=any(r.gallery_paths))) or
  (m.purpose='market' and (
   exists(select 1 from public.listing_media lm join public.listings l on l.id=lm.listing_id where lm.storage_path='/api/media/'||m.id::text and l.is_published and private.listing_content_approved(l.id) and private.store_is_public(l.store_id)) or
   exists(select 1 from public.listing_price_options o join public.listings l on l.id=o.listing_id where o.image_path='/api/media/'||m.id::text and l.is_published and private.listing_content_approved(l.id) and private.store_is_public(l.store_id)) or
   exists(select 1 from private.store_catalog s where s.logo_path='/api/media/'||m.id::text or s.cover_path='/api/media/'||m.id::text) or
   exists(select 1 from private.active_market_offers o where o.photo_id=m.id)))))
$$;
