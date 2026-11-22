export type MarketPriceOption = { id?: string; name: string; price: number; imageUrl?: string };

/** Compact options keep the name and amount in separate rows at every width. */
export default function MarketPriceOptions({ options, selectedIndex, onSelect }:
  { options: MarketPriceOption[]; selectedIndex: number; onSelect: (option: MarketPriceOption, index: number) => void }) {
  if (!options.length) return null;
  return <section data-market-price-options aria-label="Price options" className="space-y-2 rounded-2xl border border-blue-200/90 bg-blue-50/70 p-2 sm:p-3">
    <p className="text-xs font-black text-slate-900">Choose Price Category:</p>
    <div className="grid grid-cols-2 gap-2">{options.map((option, index) => {
      const selected = index === selectedIndex;
      return <button data-market-price-option key={option.id || index} type="button" aria-pressed={selected}
        onClick={() => onSelect(option, index)}
        className={`flex min-w-0 flex-col items-start justify-between gap-1.5 rounded-xl border p-2.5 text-left transition-colors ${selected
          ? 'border-blue-600 bg-blue-600 text-white shadow-sm ring-2 ring-blue-400/30'
          : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-slate-50'}`}>
        <span data-price-label className="w-full min-w-0 break-words text-xs font-bold [overflow-wrap:anywhere]">{option.name}</span>
        <span data-price-value className={`max-w-full break-words rounded-lg px-2 py-0.5 font-mono text-xs font-black [overflow-wrap:anywhere] ${selected
          ? 'text-current' : 'border border-emerald-100 bg-emerald-50 text-emerald-700'}`}>GHS {option.price}</span>
      </button>;
    })}</div>
  </section>;
}
