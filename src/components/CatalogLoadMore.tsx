import '../marketPages.css';

type Props = {
  label: string;
  query: { hasNextPage: boolean; isFetchNextPageError: boolean; isFetching: boolean; fetchNextPage: () => Promise<unknown> };
};

export default function CatalogLoadMore({ label, query }: Props) {
  if (!query.hasNextPage && !query.isFetchNextPageError) return null;
  return <button type="button" disabled={query.isFetching} onClick={() => void query.fetchNextPage()}
    className="market-load-more disabled:opacity-60">
    {query.isFetching ? 'Loading…' : query.isFetchNextPageError ? 'Try loading more again' : label}
  </button>;
}

