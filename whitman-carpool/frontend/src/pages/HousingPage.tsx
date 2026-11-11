import { CSSProperties, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Filter, House, List, Map as MapIcon, PanelRightClose, Plus, Search, UserSearch, X } from 'lucide-react';
import { api } from '../utils/api';
import { Listing } from '../types';
import { formatMoveInHeading, localDate, plural } from '../utils/format';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useReducedMotion } from '../hooks/useReducedMotion';
import ListingCard from '../components/ListingCard';
import { Alert, EmptyState, MoneyInput, PageHeader } from '../components/ui';
import PostListingPage from './PostListingPage';

const HousingMap = lazy(() => import('../components/HousingMap'));

type View = 'places' | 'wanted';

interface Filters {
  type: '' | 'ROOM' | 'SUBLET';
  maxRent: string;
  moveIn: string;
  moveOut: string;
  q: string;
  sort: 'newest' | 'rent' | 'distance' | 'moveIn';
}

const NO_FILTERS: Filters = { type: '', maxRent: '', moveIn: '', moveOut: '', q: '', sort: 'newest' };

const HEADERS = {
  places: { title: 'Places to live', description: 'Rooms and sublets posted by Whitman students.' },
  wanted: { title: 'Looking for housing', description: 'Students who need a room or a roommate. Have space? Reach out.' },
};

export default function HousingPage() {
  const navigate = useNavigate();
  const wide = useMediaQuery('(min-width: 1024px)');
  const reduced = useReducedMotion();
  // The view lives in the URL so links like /housing?view=wanted open it directly.
  const [searchParams, setSearchParams] = useSearchParams();
  const view: View = searchParams.get('view') === 'wanted' ? 'wanted' : 'places';
  const setView = (next: View) => setSearchParams(next === 'wanted' ? { view: 'wanted' } : {}, { replace: true });

  const [listings, setListings] = useState<Listing[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  // Reloads the list after a post from the side panel
  const [version, setVersion] = useState(0);

  // Places get a map beside the list on wide screens, and a List/Map switch on phones.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');
  const hasMap = view === 'places';

  // The post panel stays hidden until asked for. On wide screens it takes the
  // map's place beside the list; on phones it opens inline, so scroll it into view.
  const [panelOpen, setPanelOpen] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const openPanel = () => {
    setPanelOpen(true);
    if (!wide) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }));
    }
  };
  // Cancel in the panel remounts the form empty, hides the panel and goes
  // back to the list.
  const [formKey, setFormKey] = useState(0);
  const cancelForm = () => {
    setFormKey((k) => k + 1);
    setPanelOpen(false);
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  };

  const selectFromMap = (id: string | null) => {
    setSelectedId(id);
    if (id && wide) {
      document.getElementById(`listing-${id}`)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
    }
  };

  // The draft is what's typed; `filters` is what was searched.
  const [showFilters, setShowFilters] = useState(false);
  const [draft, setDraft] = useState<Filters>(NO_FILTERS);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const isSet = (f: Filters) => Boolean(f.type || f.maxRent || f.moveIn || f.moveOut || f.q || f.sort !== 'newest');
  const applied = isSet(filters);
  const setField = (field: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setDraft((d) => ({ ...d, [field]: e.target.value }));

  const fetchListings = async () => {
    setIsLoading(true);
    setError('');
    try {
      const { listings } = await api.getListings({
        view,
        type: view === 'places' ? filters.type || undefined : undefined,
        maxRent: /^\d+$/.test(filters.maxRent.trim()) ? filters.maxRent.trim() : undefined,
        moveIn: filters.moveIn || undefined,
        moveOut: filters.moveOut || undefined,
        q: filters.q.trim() || undefined,
        sort: filters.sort,
      });
      setListings(listings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load housing');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchListings();
  }, [view, filters, version]);

  const handleFilter = (e: React.FormEvent) => {
    e.preventDefault();
    setFilters(draft);
  };

  const clearFilters = () => {
    setDraft(NO_FILTERS);
    setFilters(NO_FILTERS);
  };

  // Newest-first lists read best as one grid; sorted by move-in, group by month.
  const groups = useMemo(() => {
    if (filters.sort !== 'moveIn') return [{ key: 'all', heading: '', listings }];
    const out: { key: string; heading: string; listings: Listing[] }[] = [];
    for (const listing of listings) {
      const heading = formatMoveInHeading(listing.availableFrom);
      const last = out[out.length - 1];
      if (last && last.heading === heading) last.listings.push(listing);
      else out.push({ key: localDate(listing.availableFrom).toISOString(), heading, listings: [listing] });
    }
    return out;
  }, [listings, filters.sort]);

  const header = HEADERS[view];
  const panel =
    view === 'places'
      ? { title: 'List a place', description: 'Post a room or sublet and students can ask about it.' }
      : { title: 'Post what you’re looking for', description: 'People with a room to fill will see your post and can reach out.' };
  const noun = view === 'places' ? 'place' : 'post';

  // List a place / Post what you're looking for, depending on the view
  const panelEl = (
    <aside
      id="housing-panel"
      ref={panelRef}
      aria-labelledby="housing-panel-title"
      className="mb-8 scroll-mt-24 lg:mb-0 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:rounded-panel lg:border lg:border-line lg:bg-surface/60 lg:p-4"
    >
      <div className="mb-4">
        <h2 id="housing-panel-title" className="text-subhead">
          {panel.title}
        </h2>
        <p className="mt-1 text-sm text-ink-soft">{panel.description}</p>
      </div>
      {view === 'places' ? (
        <PostListingPage key={`places-${formKey}`} embedded onCancel={cancelForm} />
      ) : (
        <PostListingPage
          key={`wanted-${formKey}`}
          embedded
          kind="ROOMMATE_WANTED"
          onCancel={cancelForm}
          onPosted={() => setVersion((v) => v + 1)}
        />
      )}
    </aside>
  );

  const map = (className: string) => (
    <Suspense fallback={<div className={`skeleton rounded-panel ${className}`} aria-hidden="true" />}>
      <HousingMap
        listings={listings}
        selectedId={selectedId}
        hoveredId={hoveredId}
        onSelect={selectFromMap}
        className={className}
      />
    </Suspense>
  );

  const segment = (active: boolean) =>
    `flex min-h-[40px] items-center gap-2 rounded-[9px] px-3 text-[0.9375rem] font-semibold transition-colors duration-fast ${
      active ? 'bg-whitman-fill text-white shadow-sm' : 'text-ink-soft hover:text-whitman-blue'
    }`;

  const tabClass = (active: boolean) =>
    `flex min-h-[40px] items-center gap-2 rounded-control px-4 text-[0.9375rem] font-semibold transition-colors duration-fast ${
      active ? 'bg-whitman-fill text-white shadow-sm' : 'text-ink-soft hover:text-whitman-blue'
    }`;

  return (
    <div
      className={`grid items-start gap-x-8 ${
        wide && hasMap ? 'grid-cols-[minmax(0,1fr)_minmax(380px,42%)]' : wide && panelOpen ? 'grid-cols-[minmax(0,1fr)_400px]' : ''
      }`}
    >
      <div className="min-w-0">
        <PageHeader
          title={header.title}
          description={header.description}
          actions={
            <div className="flex flex-col gap-2 sm:items-end">
              <div role="group" aria-label="Show" className="inline-flex w-fit rounded-[12px] border border-line bg-surface p-1">
                <button type="button" onClick={() => setView('places')} aria-pressed={view === 'places'} className={tabClass(view === 'places')}>
                  <House size={18} aria-hidden="true" />
                  Places
                </button>
                <button type="button" onClick={() => setView('wanted')} aria-pressed={view === 'wanted'} className={tabClass(view === 'wanted')}>
                  <UserSearch size={18} aria-hidden="true" />
                  Looking
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {!wide && hasMap && (
                  <div role="group" aria-label="View" className="inline-flex rounded-[12px] border border-line bg-surface p-1">
                    <button type="button" onClick={() => setMobileView('list')} aria-pressed={mobileView === 'list'} className={segment(mobileView === 'list')}>
                      <List size={17} aria-hidden="true" />
                      List
                    </button>
                    <button type="button" onClick={() => setMobileView('map')} aria-pressed={mobileView === 'map'} className={segment(mobileView === 'map')}>
                      <MapIcon size={17} aria-hidden="true" />
                      Map
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setShowFilters((s) => !s)}
                  aria-pressed={showFilters}
                  aria-controls={showFilters ? 'housing-filters' : undefined}
                  className={showFilters ? 'btn-primary' : 'btn-secondary'}
                >
                  <Filter size={18} aria-hidden="true" />
                  Filters
                  {applied && (
                    <span className="rounded-full bg-whitman-gold px-2 py-0.5 text-xs text-whitman-navy">Active</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => (panelOpen ? setPanelOpen(false) : openPanel())}
                  aria-expanded={panelOpen}
                  aria-controls="housing-panel"
                  className={panelOpen ? 'btn-secondary' : 'btn-primary'}
                >
                  {panelOpen ? (
                    <>
                      <PanelRightClose size={18} aria-hidden="true" />
                      {wide && hasMap ? 'Back to map' : 'Hide side panel'}
                    </>
                  ) : (
                    <>
                      <Plus size={18} aria-hidden="true" />
                      {view === 'places' ? 'List a place' : 'Post a request'}
                    </>
                  )}
                </button>
              </div>
            </div>
          }
        />

        {showFilters && (
          <form
            id="housing-filters"
            onSubmit={handleFilter}
            role="search"
            aria-label={view === 'places' ? 'Filter places' : 'Filter posts'}
            className="card mb-8 grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-3"
          >
            <div>
              <label className="label" htmlFor="filter-q">
                Search
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint"
                  size={18}
                  aria-hidden="true"
                />
                <input
                  id="filter-q"
                  type="search"
                  value={draft.q}
                  onChange={setField('q')}
                  className="input pl-10"
                  placeholder="Pioneer Park, furnished…"
                />
              </div>
            </div>
            {view === 'places' && (
              <div>
                <label className="label" htmlFor="filter-type">
                  Type
                </label>
                <select id="filter-type" value={draft.type} onChange={setField('type')} className="input">
                  <option value="">Rooms and sublets</option>
                  <option value="ROOM">Rooms</option>
                  <option value="SUBLET">Sublets</option>
                </select>
              </div>
            )}
            <div>
              <label className="label" htmlFor="filter-rent">
                {view === 'places' ? 'Max rent' : 'Budget up to'}
              </label>
              <MoneyInput
                id="filter-rent"
                value={draft.maxRent}
                onChange={(maxRent) => setDraft((d) => ({ ...d, maxRent }))}
                placeholder="Any"
              />
            </div>
            <div>
              <label className="label" htmlFor="filter-move-in">
                Move in by
              </label>
              <input id="filter-move-in" type="date" value={draft.moveIn} onChange={setField('moveIn')} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="filter-move-out">
                Stay through
              </label>
              <input
                id="filter-move-out"
                type="date"
                value={draft.moveOut}
                min={draft.moveIn || undefined}
                onChange={setField('moveOut')}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="filter-sort">
                Sort by
              </label>
              <select id="filter-sort" value={draft.sort} onChange={setField('sort')} className="input">
                <option value="newest">Newest</option>
                <option value="rent">{view === 'places' ? 'Lowest rent' : 'Lowest budget'}</option>
                {view === 'places' && <option value="distance">Closest to campus</option>}
                <option value="moveIn">Move-in date</option>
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

        {!wide && panelOpen && panelEl}

        {error && (
          <Alert className="mb-6" onRetry={fetchListings}>
            {error}
          </Alert>
        )}

        <p className="sr-only" aria-live="polite">
          {isLoading ? 'Loading housing' : error ? '' : `${plural(listings.length, noun)} found`}
        </p>

        {!wide && hasMap && mobileView === 'map' && !isLoading && !error ? (
          <div className="space-y-3">
            {map('h-[60vh] min-h-[360px]')}
            {!selectedId && <p className="text-center text-sm text-ink-soft">Tap a dot to see the photos.</p>}
          </div>
        ) : isLoading ? (
          <div aria-hidden="true" className="grid gap-4 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="card p-5">
                <div className="mb-4 flex justify-between">
                  <div className="skeleton h-6 w-20" />
                  <div className="skeleton h-5 w-16" />
                </div>
                <div className="skeleton mb-3 h-6 w-56" />
                <div className="skeleton mb-2 h-4 w-40" />
                <div className="skeleton h-4 w-32" />
                <div className="mt-5 flex items-center gap-3 border-t border-line pt-4">
                  <div className="skeleton h-8 w-8 rounded-full" />
                  <div className="skeleton h-4 w-28" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? null : listings.length === 0 ? (
          applied ? (
            <EmptyState
              icon={<Search size={22} />}
              title={view === 'places' ? 'No places match those filters' : 'No posts match those filters'}
              action={
                <button type="button" onClick={clearFilters} className="btn-secondary">
                  Clear filters
                </button>
              }
            >
              Try a higher rent or wider dates.
            </EmptyState>
          ) : view === 'places' ? (
            <EmptyState
              icon={<House size={22} />}
              title="No places listed yet"
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={openPanel} className="btn-primary">
                    List a place
                  </button>
                  <button type="button" onClick={() => setView('wanted')} className="btn-secondary">
                    See who’s looking
                  </button>
                </div>
              }
            >
              Have a room to fill or a place to sublet? Post it so other students can find it.
            </EmptyState>
          ) : (
            <EmptyState
              icon={<UserSearch size={22} />}
              title="Nobody’s looking right now"
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={openPanel} className="btn-primary">
                    Post a request
                  </button>
                  <button type="button" onClick={() => navigate('/housing')} className="btn-secondary">
                    Browse places
                  </button>
                </div>
              }
            >
              Need a room or a roommate? Post what you’re looking for.
            </EmptyState>
          )
        ) : (
          <div className="space-y-10">
            {groups.map((group) => (
              <section key={group.key} aria-labelledby={group.heading ? `group-${group.key}` : undefined}>
                {group.heading && (
                  <div className="mb-4 flex items-baseline gap-3">
                    <h2 id={`group-${group.key}`} className="text-subhead">
                      {group.heading}
                    </h2>
                    <span className="text-sm text-ink-soft">{plural(group.listings.length, noun)}</span>
                  </div>
                )}
                <div className="stagger grid gap-4 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
                  {group.listings.map((listing, i) => (
                    <ListingCard
                      key={listing.id}
                      listing={listing}
                      selected={hasMap && listing.id === selectedId}
                      onHover={wide && hasMap ? setHoveredId : undefined}
                      style={{ '--i': i } as CSSProperties}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {wide && (panelOpen || hasMap) && (
        <div className="sticky top-24">{panelOpen ? panelEl : map('h-[calc(100vh-7rem)]')}</div>
      )}
    </div>
  );
}
