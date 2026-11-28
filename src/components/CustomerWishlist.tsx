import { useRef, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MessageSquare, Plus, Trash2, X } from 'lucide-react';
import { WISHLIST_API, WISHLIST_LIMIT, type BuyerWish, type WishOffer, type WishlistPage } from '../../marketWishlist';
import { marketRequest } from '../lib/marketRequests';
import DashboardOverlay from './DashboardOverlay';
import { WishlistForm, WishlistPhoto, wishlistMoney } from './WishlistFields';

export default function CustomerWishlist({ account, initialWish, onClose, onChat }: {
  account: string; initialWish?: string; onClose: () => void; onChat: (storeId: string) => void;
}) {
  const client = useQueryClient();
  const myKey = ['market-wishlist', 'mine', account];
  const [adding, setAdding] = useState(false);
  const requestKey = useRef('');
  const [selected, setSelected] = useState(initialWish);
  const [removing, setRemoving] = useState(false), [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(''), [status, setStatus] = useState('');
  const mine = useQuery({ queryKey: myKey, retry: false, refetchInterval: 25000,
    queryFn: ({ signal }) => marketRequest<{ items: BuyerWish[] }>(account, `${WISHLIST_API}/mine`, { signal }) });
  const items = mine.data?.items ?? [];
  const current = items.find(wish => wish.id === selected);
  const offers = useInfiniteQuery({ queryKey: ['market-wishlist', 'offers', account, current?.id], enabled: !!current,
    initialPageParam: null as string | null, retry: false, refetchInterval: 25000,
    queryFn: ({ signal, pageParam }) => marketRequest<WishlistPage<WishOffer>>(account,
      `${WISHLIST_API}/mine/${current!.id}/offers?limit=8${pageParam ? '&before=' + encodeURIComponent(pageParam) : ''}`, { signal }),
    getNextPageParam: page => page.next || undefined,
  });
  const offerItems = offers.data?.pages.flatMap(page => page.items) ?? [];
  const back = () => { setSelected(undefined); setRemoving(false); setError(''); setStatus(''); };
  const remove = async () => {
    if (!current || deleting) return;
    setDeleting(true);
    setError('');
    try {
      await marketRequest(account, `${WISHLIST_API}/mine/${current.id}`, { method: 'DELETE' });
      await client.invalidateQueries({ queryKey: myKey });
      back();
      setStatus('Request removed. You can add another item.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not remove the request.'); }
    finally { setDeleting(false); }
  };
  const start = () => {
    requestKey.current = crypto.randomUUID();
    setStatus('');
    setAdding(true);
  };
  const add = async (body: Record<string, string>) => {
    await marketRequest(account, `${WISHLIST_API}/mine`, { method: 'POST', body: JSON.stringify({ ...body, requestKey: requestKey.current }) });
    setAdding(false);
    setStatus('Request added. PineVela merchants can now see it.');
    await client.invalidateQueries({ queryKey: myKey });
  };
  return <DashboardOverlay aria-label="Customer wishlist" onClose={onClose} className="wishlist-overlay">
    <section className="wishlist-panel" data-customer-wishlist>
      <header className="wishlist-heading">
        <div><h2>Customer wishlist</h2><p className="wishlist-caption">Ask PineVela merchants to find an item for you.</p></div>
        <button type="button" className="wishlist-action wishlist-icon" aria-label="Close wishlist" onClick={onClose}><X size={20} /></button>
      </header>
      {status && <p role="status">{status}</p>}
      {mine.isPending ? <p role="status">Loading your wishlist…</p>
        : mine.isError && !mine.data ? <p role="alert">Could not load your wishlist. <button type="button" className="wishlist-action" onClick={() => void mine.refetch()}>Try again</button></p>
        : selected ? <>
          <button type="button" onClick={back} className="wishlist-action"><ArrowLeft size={16} /> All requests</button>
          {!current ? <p>This request is no longer on your wishlist.</p> : <>
            <article className="wishlist-card">
              <h3>{current.name}</h3>
              {current.size && <p className="wishlist-caption">Size or model · {current.size}</p>}
              <p className="wishlist-state" data-found={!!current.foundBy}>{current.foundBy ? `Item found by ${current.foundBy}` : 'Looking for this item'}</p>
              {current.hasPhoto && <WishlistPhoto account={account} url={`${WISHLIST_API}/requests/${current.id}/photo`} alt={`Reference for ${current.name}`} />}
              {removing ? <div className="wishlist-actions">
                <p>Remove this request and its offers?</p>
                <button type="button" className="wishlist-action wishlist-danger" disabled={deleting} onClick={() => void remove()}>{deleting ? 'Removing…' : 'Remove request'}</button>
                <button type="button" className="wishlist-action" disabled={deleting} onClick={() => { setRemoving(false); setError(''); }}>Keep request</button>
              </div> : <button type="button" className="wishlist-action wishlist-danger" onClick={() => setRemoving(true)}><Trash2 size={16} /> Remove</button>}
              {error && <p role="alert" className="wishlist-error">{error}</p>}
            </article>
            <h3>Merchant offers</h3>
            {offers.isPending ? <p role="status">Loading offers…</p> : offers.isError && !offers.data
              ? <p role="alert">Could not load offers. <button type="button" className="wishlist-action" onClick={() => void offers.refetch()}>Try again</button></p>
              : !offerItems.length ? <p className="wishlist-caption">Offers will appear here when merchants find your item.</p> : offerItems.map(offer => <article className="wishlist-card" key={offer.id}>
                <div className="wishlist-heading"><h4>{offer.storeName}</h4><strong>{wishlistMoney.format(offer.price)}</strong></div>
                {offer.details && <p>{offer.details}</p>}
                {offer.hasPhoto && <WishlistPhoto account={account} url={`${WISHLIST_API}/offers/${offer.id}/photo`} alt={`Offer from ${offer.storeName}`} />}
                <button type="button" className="wishlist-action pv-primary-action" onClick={() => onChat(offer.storeId)}><MessageSquare size={16} /> Chat with merchant</button>
              </article>)}
            {offers.hasNextPage && <button type="button" className="wishlist-action" disabled={offers.isFetchingNextPage} onClick={() => void offers.fetchNextPage()}>{offers.isFetchingNextPage ? 'Loading…' : 'More offers'}</button>}
          </>}
        </> : <>
          <div className="wishlist-heading">
            <p className="wishlist-caption" aria-live="polite">{items.length} of {WISHLIST_LIMIT} requests</p>
            {!adding && <button type="button" className="wishlist-action pv-primary-action" disabled={items.length >= WISHLIST_LIMIT} onClick={start}><Plus size={16} /> Add an item</button>}
          </div>
          {adding && <><p className="wishlist-caption">Merchants can see these item details and any photo you include. Keep personal details out of both.</p><WishlistForm mode="request" onSave={add} onCancel={() => setAdding(false)} /></>}
          {!items.length && !adding && <p className="wishlist-caption">Add an item you’d like to see on PineMarket.</p>}
          {!!items.length && <ul className="wishlist-list">{items.map(wish => <li key={wish.id}>
            <button type="button" className="wishlist-card wishlist-request" onClick={() => setSelected(wish.id)}>
              <strong>{wish.name}</strong>
              {wish.size && <span className="wishlist-caption">Size or model · {wish.size}</span>}
              <span className="wishlist-state" data-found={!!wish.foundBy}>{wish.foundBy ? `Item found by ${wish.foundBy}` : 'Looking for this item'}</span>
            </button>
          </li>)}</ul>}
        </>}
    </section>
  </DashboardOverlay>;
}
