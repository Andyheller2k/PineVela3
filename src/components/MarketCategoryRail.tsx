import {
  Armchair, BookOpen, BriefcaseBusiness, CupSoda, Dumbbell, Palette, Shirt, Smartphone, Sparkles, Zap,
  type LucideIcon,
} from 'lucide-react';
import { STUDENT_MARKET_CATEGORIES, type StudentMarketCategory } from '../../catalogFilters';
import { MarketRailDots, useMarketRailPagination } from './MarketRailPagination';
import '../marketCategoryRail.css';

const icons: Record<StudentMarketCategory, LucideIcon> = {
  All: Zap,
  Services: BriefcaseBusiness,
  'Phones & Tech': Smartphone,
  'Books & Study': BookOpen,
  'Room & Kitchen': Armchair,
  'Fashion & Thrift': Shirt,
  'Beauty & Care': Sparkles,
  'Food & Drink': CupSoda,
  'Sports & Fitness': Dumbbell,
  'Campus Finds': Palette,
};

export default function MarketCategoryRail({ value, onChange }: {
  value: string;
  onChange: (category: StudentMarketCategory) => void;
}) {
  const pagination = useMarketRailPagination<HTMLDivElement>(STUDENT_MARKET_CATEGORIES.length);
  return <div className="user-market-category-picker">
    <div ref={pagination.track} onScroll={pagination.onScroll} className="user-market-category-rail" role="group" aria-label="Market categories">
      {STUDENT_MARKET_CATEGORIES.map(category => {
        const Icon = icons[category];
        return <button key={category} type="button" className="user-market-category" data-category={category}
          aria-pressed={category === 'Services' ? undefined : value === category}
          aria-controls={category === 'Services' ? 'user-market-services' : 'user-market-results'} onClick={() => onChange(category)}>
          <span className="user-market-category-icon"><Icon size={18} aria-hidden="true" /></span>
          <span>{category === 'All' ? 'All items' : category}</span>
        </button>;
      })}
    </div>
    <MarketRailDots label="Category" count={pagination.count} current={pagination.current} goToPage={pagination.goToPage} />
  </div>;
}
