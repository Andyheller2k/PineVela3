import { useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { WISHLIST_API, type SellerWish, type WishlistPage } from '../../marketWishlist';
import { marketRequest } from '../lib/marketRequests';
import { WishlistForm, WishlistPhoto, wishlistMoney } from './WishlistFields';

type MerchantPage = WishlistPage<SellerWish> & { canOffer: boolean };

export default function MerchantWishlist({ account }: { account: string }) {
  const client = useQueryClient();
  const queryKey = ['market-wishlist', 'merchant', account];
  const [replying, setReplying] = useState<string>();
  const [sent, setSent] = useState<string>();
  const feed = useInfiniteQuery({ queryKey, initialPageParam: null as string | null, retry: false,
    queryFn: ({ signal, pageParam }) => marketRequest<MerchantPage>(account,
      `${WISHLIST_API}/merchant?limit=12${pageParam ? '&before=' + encodeURIComponent(pageParam) : ''}`, { signal }),
    getNextPageParam: page => page.next || undefined });
  const items = feed.data?.pages.flatMap(page => page.items) ?? [];
  const canOffer = feed.data?.pages[0]?.canOffer === true;
  const send = async (id: string, body: Record<string, string>) => {
    await marketRequest(account, `${WISHLIST_API}/merchant/${id}/offers`, { method: 'POST', body: JSON.stringify(body) });
    setSent(id);
    setReplying(undefined);
    await client.invalidateQueries({ queryKey });
  };
  return <section className="wishlist-workspace" data-merchant-wishlist>
    <header className="wishlist-heading"><div><h2>Users’ wishlist</h2><p className="wishlist-caption">See what buyers are looking for and send an offer when you have it.</p></div>
      <button type="button" className="wishlist-action" disabled={feed.isFetching} onClick={() => void feed.refetch()}>Refresh</button>
    </header>
    {sent && <p role="status">Offer sent. The buyer was notified.</p>}
    {feed.isPending ? <p role="status">Loading customer requests…</p> : feed.isError && !feed.data
      ? <p role="alert">Could not load customer requests. <button type="button" className="wishlist-action" onClick={() => void feed.refetch()}>Try again</button></p>
      : !items.length ? <p className="wishlist-caption">There are no customer requests right now.</p> : <>
        {!canOffer && <p className="wishlist-caption">Activate your store to send offers.</p>}
        <ul className="wishlist-list">{items.map(wish => <li key={wish.id} className="wishlist-card">
          <div className="wishlist-heading">
            <div><h3>{wish.name}</h3>{wish.size && <p className="wishlist-caption">Size or model · {wish.size}</p>}</div>
            {wish.offerId || sent === wish.id ? <span className="wishlist-state" data-found="true">Offer sent{wish.offerPrice !== null ? ` · ${wishlistMoney.format(wish.offerPrice)}` : ''}</span>
              : canOffer && replying !== wish.id && <button type="button" className="wishlist-action pv-primary-action" onClick={() => { setSent(undefined); setReplying(wish.id); }}>I have this item</button>}
          </div>
          {wish.hasPhoto && <WishlistPhoto account={account} url={`${WISHLIST_API}/requests/${wish.id}/photo`} alt={`Reference for ${wish.name}`} />}
          {replying === wish.id && canOffer && <WishlistForm mode="offer" onSave={body => send(wish.id, body)} onCancel={() => setReplying(undefined)} />}
        </li>)}</ul>
        {feed.hasNextPage && <button type="button" className="wishlist-action" disabled={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>{feed.isFetchingNextPage ? 'Loading…' : 'More requests'}</button>}
      </>}
  </section>;
}
