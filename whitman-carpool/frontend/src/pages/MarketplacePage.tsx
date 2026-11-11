import { CSSProperties, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Filter, Gift, LayoutGrid, PanelRightClose, Plus, Search, Store, X } from 'lucide-react';
import { api } from '../utils/api';
import { Item, ItemCategory, ItemCondition } from '../types';
import { plural } from '../utils/format';
import ItemCard, { CATEGORIES, CATEGORY_ICONS, CATEGORY_LABELS, CONDITIONS, CONDITION_LABELS } from '../components/ItemCard';
import { Alert, EmptyState, MoneyInput, PageHeader } from '../components/ui';
import PostItemPage from './PostItemPage';

interface Filters {
  q: string;
  minPrice: string;
  maxPrice: string;
  condition: '' | ItemCondition;
  sort: 'newest' | 'priceLow' | 'priceHigh';
}

const NO_FILTERS: Filters = { q: '', minPrice: '', maxPrice: '', condition: '', sort: 'newest' };

const wholeDollars = (raw: string) => (/^\d+$/.test(raw.trim()) ? raw.trim() : undefined);

export default function MarketplacePage() {
  // Category and "free" live in the URL so links like /marketplace?category=TEXTBOOKS open them directly.
  const [searchParams, setSearchParams] = useSearchParams();
  const rawCategory = searchParams.get('category');
  const category = CATEGORIES.includes(rawCategory as ItemCategory) ? (rawCategory as ItemCategory) : '';
  const free = searchParams.get('free') === 'true';
  const setChip = (next: { category?: ItemCategory | ''; free?: boolean }) => {
    const params: Record<string, string> = {};
    const c = next.category ?? category;
    const f = next.free ?? free;
    if (c) params.category = c;
    if (f) params.free = 'true';
    setSearchParams(params, { replace: true });
  };

  const [items, setItems] = useState<Item[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  // Reloads the list after a post from the side panel
  const [version, setVersion] = useState(0);

  // The post panel stays hidden until asked for. On wide screens it sits beside
  // the list; on phones it opens inline, so scroll it into view.
  const [panelOpen, setPanelOpen] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const openPanel = () => {
    setPanelOpen(true);
    if (!window.matchMedia('(min-width: 1024px)').matches) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  };
  // Cancel in the panel remounts the form empty, hides the panel and goes
  // back to the list.
  const [formKey, setFormKey] = useState(0);
  const cancelForm = () => {
    setFormKey((k) => k + 1);
    setPanelOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // The draft is what's typed; `filters` is what was searched.
  const [showFilters, setShowFilters] = useState(false);
  const [draft, setDraft] = useState<Filters>(NO_FILTERS);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const isSet = (f: Filters) => Boolean(f.q || f.minPrice || f.maxPrice || f.condition || f.sort !== 'newest');
  const applied = isSet(filters);
  const setField = (field: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setDraft((d) => ({ ...d, [field]: e.target.value }));

  const fetchItems = async () => {
    setIsLoading(true);
    setError('');
    try {
      const { items } = await api.getItems({
        category: category || undefined,
        free: free ? 'true' : undefined,
        q: filters.q.trim() || undefined,
        minPrice: free ? undefined : wholeDollars(filters.minPrice),
        maxPrice: free ? undefined : wholeDollars(filters.maxPrice),
        condition: filters.condition || undefined,
        sort: filters.sort,
      });
      setItems(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the marketplace');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, [category, free, filters, version]);

  const handleFilter = (e: React.FormEvent) => {
    e.preventDefault();
    setFilters(draft);
  };

  const clearFilters = () => {
    setDraft(NO_FILTERS);
    setFilters(NO_FILTERS);
  };

  const clearAll = () => {
    clearFilters();
    setSearchParams({}, { replace: true });
  };

  const chipClass = (active: boolean) =>
    `inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[0.9375rem] font-semibold transition-colors duration-fast ${
      active
        ? 'bg-whitman-fill text-white shadow-sm'
        : 'border border-line bg-surface text-ink-soft hover:border-whitman-blue hover:text-whitman-blue'
    }`;

  const heading = category ? CATEGORY_LABELS[category] : 'Marketplace';

  return (
    <div
      className={`grid items-start gap-x-8 lg:grid-rows-[auto_1fr] ${panelOpen ? 'lg:grid-cols-[minmax(0,1fr)_400px]' : ''}`}
    >
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
        <PageHeader
          title={heading}
          description="Textbooks, furniture, bikes, and more from Whitman students."
          actions={
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowFilters((s) => !s)}
                aria-pressed={showFilters}
                aria-controls={showFilters ? 'marketplace-filters' : undefined}
                className={showFilters ? 'btn-primary' : 'btn-secondary'}
              >
                <Filter size={18} aria-hidden="true" />
                Filters
                {applied && <span className="rounded-full bg-whitman-gold px-2 py-0.5 text-xs text-whitman-navy">Active</span>}
              </button>
              <button
                type="button"
                onClick={() => (panelOpen ? setPanelOpen(false) : openPanel())}
                aria-expanded={panelOpen}
                aria-controls="marketplace-panel"
                className={panelOpen ? 'btn-secondary' : 'btn-primary'}
              >
                {panelOpen ? (
                  <>
                    <PanelRightClose size={18} aria-hidden="true" />
                    Hide side panel
                  </>
                ) : (
                  <>
                    <Plus size={18} aria-hidden="true" />
                    Sell something
                  </>
                )}
              </button>
            </div>
          }
        />

        {/* Categories apply right away; they don't need Search. */}
        <div role="group" aria-label="Category" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          <button type="button" onClick={() => setChip({ category: '' })} aria-pressed={!category} className={chipClass(!category)}>
            <LayoutGrid size={16} aria-hidden="true" />
            All
          </button>
          {CATEGORIES.map((c) => {
            const Icon = CATEGORY_ICONS[c];
            return (
              <button key={c} type="button" onClick={() => setChip({ category: c })} aria-pressed={category === c} className={chipClass(category === c)}>
                <Icon size={16} aria-hidden="true" />
                {CATEGORY_LABELS[c]}
              </button>
            );
          })}
          <button type="button" onClick={() => setChip({ free: !free })} aria-pressed={free} className={chipClass(free)}>
            <Gift size={16} aria-hidden="true" />
            Free
          </button>
        </div>

        {showFilters && (
          <form
            id="marketplace-filters"
            onSubmit={handleFilter}
            role="search"
            aria-label="Filter items"
            className="card mb-8 grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-3"
          >
            <div>
              <label className="label" htmlFor="filter-q">
                Search
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint" size={18} aria-hidden="true" />
                <input
                  id="filter-q"
                  type="search"
                  value={draft.q}
                  onChange={setField('q')}
                  className="input pl-10"
                  placeholder="Desk lamp, BIOL 111, mini fridge…"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="filter-min">
                  Min price
                </label>
                <MoneyInput id="filter-min" value={draft.minPrice} onChange={(minPrice) => setDraft((d) => ({ ...d, minPrice }))} placeholder="0" disabled={free} />
              </div>
              <div>
                <label className="label" htmlFor="filter-max">
                  Max price
                </label>
                <MoneyInput id="filter-max" value={draft.maxPrice} onChange={(maxPrice) => setDraft((d) => ({ ...d, maxPrice }))} placeholder="Any" disabled={free} />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="filter-condition">
                Condition
              </label>
              <select id="filter-condition" value={draft.condition} onChange={setField('condition')} className="input">
                <option value="">Any</option>
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {CONDITION_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="filter-sort">
                Sort by
              </label>
              <select id="filter-sort" value={draft.sort} onChange={setField('sort')} className="input">
                <option value="newest">Newest</option>
                <option value="priceLow">Price: low to high</option>
                <option value="priceHigh">Price: high to low</option>
              </select>
            </div>
            <div className="flex items-end gap-2 sm:col-span-full sm:justify-end">
              {(isSet(draft) || applied) && (
                <button type="button" onClick={clearFilters} className="btn-ghost animate-pop">
                  <X size={18} aria-hidden="true" />
                  Clear
                </button>
              )}
              <button type="submit" className="btn-primary flex-1 sm:flex-none">
                Search
              </button>
            </div>
          </form>
        )}
      </div>

      <aside
        id="marketplace-panel"
        ref={panelRef}
        aria-labelledby="marketplace-panel-title"
        className={`${panelOpen ? 'block' : 'hidden'} mb-8 scroll-mt-24 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mb-0 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:rounded-panel lg:border lg:border-line lg:bg-surface/60 lg:p-4`}
      >
        <div className="mb-4">
          <h2 id="marketplace-panel-title" className="text-subhead">
            Sell or give something away
          </h2>
          <p className="mt-1 text-sm text-ink-soft">Post it and students can make an offer.</p>
        </div>
        <PostItemPage
          key={formKey}
          embedded
          defaultCategory={category || undefined}
          onCancel={cancelForm}
          onPosted={() => setVersion((v) => v + 1)}
        />
      </aside>

      <div className="min-w-0 lg:col-start-1 lg:row-start-2">
        {error && (
          <Alert className="mb-6" onRetry={fetchItems}>
            {error}
          </Alert>
        )}

        <p className="sr-only" aria-live="polite">
          {isLoading ? 'Loading items' : error ? '' : `${plural(items.length, 'item')} found`}
        </p>

        {isLoading ? (
          <div aria-hidden="true" className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] sm:gap-4">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="card overflow-hidden">
                <div className="skeleton aspect-[4/3] rounded-none" />
                <div className="p-4">
                  <div className="skeleton mb-3 h-6 w-16" />
                  <div className="skeleton mb-2 h-5 w-full" />
                  <div className="skeleton h-4 w-24" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? null : items.length === 0 ? (
          applied ? (
            <EmptyState
              icon={<Search size={22} />}
              title="Nothing matches those filters"
              action={
                <button type="button" onClick={clearFilters} className="btn-secondary">
                  Clear filters
                </button>
              }
            >
              Try a wider price range or a different search.
            </EmptyState>
          ) : category || free ? (
            <EmptyState
              icon={<Store size={22} />}
              title={free ? `Nothing free${category ? ` in ${CATEGORY_LABELS[category]}` : ''} right now` : `No ${CATEGORY_LABELS[category as ItemCategory].toLowerCase()} listed yet`}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={openPanel} className="btn-primary">
                    Sell something
                  </button>
                  <button type="button" onClick={clearAll} className="btn-secondary">
                    See everything
                  </button>
                </div>
              }
            >
              Have one to pass on? Post it so another student can use it.
            </EmptyState>
          ) : (
            <EmptyState
              icon={<Store size={22} />}
              title="Nothing for sale yet"
              action={
                <button type="button" onClick={openPanel} className="btn-primary">
                  Sell something
                </button>
              }
            >
              Moving out or done with a class? Post it so another student can use it.
            </EmptyState>
          )
        ) : (
          <div className="stagger grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] sm:gap-4">
            {items.map((item, i) => (
              <ItemCard key={item.id} item={item} style={{ '--i': i } as CSSProperties} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
