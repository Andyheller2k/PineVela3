-- Match the public catalog's newest-first cursor. The existing reviewed views
-- continue to decide publication and maintain their current grants.
create index listings_public_page_order_idx on public.listings(created_at desc, id desc)
  where is_published and retired_at is null;
create index residences_public_page_order_idx on public.residences(registered_at desc, id desc);
