import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, Car, Filter, Hand, PanelRightClose, Plus, Search, X } from 'lucide-react';
import { api } from '../utils/api';
import { Ride, RideRequest } from '../types';
import { dayKey, formatDayHeading, plural } from '../utils/format';
import RideCard from '../components/RideCard';
import RequestList, { RequestFilters } from '../components/RequestList';
import RequestRideForm, { RequestPrefill } from '../components/RequestRideForm';
import { Alert, EmptyState, PageHeader } from '../components/ui';
import PostRidePage from './PostRidePage';

type View = 'rides' | 'requests';

const NO_FILTERS: RequestFilters = { origin: '', destination: '', dateFrom: '', dateTo: '' };

/** A trip handed over from another service, e.g. "Get a ride" on an event: /rides?to=…&date=…&for=… */
interface Handoff {
  to: string;
  date: string;
  reason: string;
}

function readHandoff(params: URLSearchParams): Handoff | null {
  const to = params.get('to')?.trim();
  if (!to) return null;
  const date = params.get('date') ?? '';
  return { to, date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '', reason: params.get('for')?.trim() ?? '' };
}

/** Rides are posted to towns, so search by the town: "Toyota Center, Kennewick, WA" → "Kennewick". */
function handoffTown(to: string): string {
  const parts = to.split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length >= 3 ? parts[parts.length - 2] : parts[0];
}

const HEADERS = {
  rides: { title: 'Upcoming rides', description: 'Trips posted by Whitman students, soonest first.' },
  requests: { title: 'Ride requests', description: 'Students who still need a ride. If you’re driving their way, offer them a seat.' },
};

export default function HomePage() {
  // The view lives in the URL so links like /rides?view=requests open it directly.
  const [searchParams, setSearchParams] = useSearchParams();
  // Read once: switching views rewrites the URL, but the handoff should stay.
  const [handoff, setHandoff] = useState<Handoff | null>(() => readHandoff(searchParams));
  const view: View = searchParams.get('view') === 'requests' ? 'requests' : 'rides';
  const setView = (next: View) => {
    setOfferFor(null);
    setSearchParams(next === 'requests' ? { view: 'requests' } : {}, { replace: true });
  };

  const [rides, setRides] = useState<Ride[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  // The request being answered when "Offer a ride" was clicked on a request card
  const [offerFor, setOfferFor] = useState<RideRequest | null>(null);
  // Reloads the request list after a new request is posted from the panel
  const [requestsVersion, setRequestsVersion] = useState(0);
  // The add/request panel stays hidden until asked for. On wide screens it sits
  // beside the list; on phones it opens inline, so scroll it into view.
  const [panelOpen, setPanelOpen] = useState(false);
  const panelRef = useRef<HTMLElement>(null);

  const openPanel = () => {
    setPanelOpen(true);
    if (!window.matchMedia('(min-width: 1024px)').matches) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  };

  // Filters, shared by both views. The draft is what's typed; `filters` is what was searched.
  const handoffFilters: RequestFilters = handoff
    ? { ...NO_FILTERS, destination: handoffTown(handoff.to), dateFrom: handoff.date, dateTo: handoff.date }
    : NO_FILTERS;
  const [showFilters, setShowFilters] = useState(Boolean(handoff));
  const [draft, setDraft] = useState<RequestFilters>(handoffFilters);
  const [filters, setFilters] = useState<RequestFilters>(handoffFilters);
  // Cancel in the panel remounts the form empty, dropping any prefill, then
  // hides the panel and goes back to the list.
  const [formKey, setFormKey] = useState(0);
  const [prefillCleared, setPrefillCleared] = useState(false);
  const cancelForm = () => {
    setOfferFor(null);
    setPrefillCleared(true);
    setFormKey((k) => k + 1);
    setPanelOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const requestPrefill: RequestPrefill | null = handoff && !prefillCleared
    ? {
        destination: handoff.to,
        preferredDate: handoff.date,
        notes: handoff.reason ? `Going to ${handoff.reason}.` : undefined,
      }
    : null;
  const requestSeat = () => {
    setView('requests');
    openPanel();
  };
  const applied = Boolean(filters.origin || filters.destination || filters.dateFrom || filters.dateTo);
  const hasFilterInput = Boolean(draft.origin || draft.destination || draft.dateFrom || draft.dateTo);
  const setField = (field: keyof RequestFilters) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((d) => ({ ...d, [field]: e.target.value }));

  const fetchRides = async () => {
    setIsLoading(true);
    setError('');
    try {
      const { rides } = await api.getRides({
        origin: filters.origin || undefined,
        destination: filters.destination || undefined,
        dateFrom: filters.dateFrom || undefined,
        dateTo: filters.dateTo || undefined,
      });
      setRides(rides);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load rides');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (view === 'rides') fetchRides();
  }, [view, filters]);

  const handleFilter = (e: React.FormEvent) => {
    e.preventDefault();
    setFilters(draft);
  };

  const clearFilters = () => {
    setDraft(NO_FILTERS);
    setFilters(NO_FILTERS);
  };

  // The API returns rides soonest first; group them into departure days.
  const days = useMemo(() => {
    const groups: { key: string; heading: string; rides: Ride[] }[] = [];
    for (const ride of rides) {
      const key = dayKey(ride.departureDate);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.rides.push(ride);
      else groups.push({ key, heading: formatDayHeading(ride.departureDate), rides: [ride] });
    }
    return groups;
  }, [rides]);

  const header = HEADERS[view];
  const panel = offerFor
    ? {
        title: `Offer ${offerFor.requester.name.split(' ')[0]} a ride`,
        description: 'Post a trip that covers their request.',
      }
    : view === 'rides'
      ? { title: 'Add a ride', description: 'Post your trip and students heading the same way can request a seat.' }
      : { title: 'Request a ride', description: 'Drivers will see where you’re headed and when.' };
  const panelLabel = view === 'rides' ? 'Add ride' : 'Request a ride';

  const tabClass = (active: boolean) =>
    `flex min-h-[40px] items-center gap-2 rounded-control px-4 text-[0.9375rem] font-semibold transition-colors duration-fast ${
      active ? 'bg-whitman-fill text-white shadow-sm' : 'text-ink-soft hover:text-whitman-blue'
    }`;

  return (
    <div
      className={`grid items-start gap-x-8 lg:grid-rows-[auto_1fr] ${panelOpen ? 'lg:grid-cols-[minmax(0,1fr)_400px]' : ''}`}
    >
      <div className="lg:col-start-1 lg:row-start-1">
        <PageHeader
          title={header.title}
          description={header.description}
          actions={
            <div className="flex flex-col gap-2 sm:items-end">
              <div role="group" aria-label="Show" className="inline-flex w-fit rounded-[12px] border border-line bg-surface p-1">
                <button type="button" onClick={() => setView('rides')} aria-pressed={view === 'rides'} className={tabClass(view === 'rides')}>
                  <Car size={18} aria-hidden="true" />
                  Rides
                </button>
                <button
                  type="button"
                  onClick={() => setView('requests')}
                  aria-pressed={view === 'requests'}
                  className={tabClass(view === 'requests')}
                >
                  <Hand size={18} aria-hidden="true" />
                  Requests
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowFilters((s) => !s)}
                  aria-pressed={showFilters}
                  aria-controls={showFilters ? 'home-filters' : undefined}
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
                  aria-controls="home-panel"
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
                      {panelLabel}
                    </>
                  )}
                </button>
              </div>
            </div>
          }
        />

        {handoff && (
          <Alert
            tone="info"
            className="mb-6"
            onDismiss={() => setHandoff(null)}
            action={
              view === 'rides' ? (
                <button type="button" onClick={requestSeat} className="btn-secondary -my-1 min-h-[36px] shrink-0 px-3 text-sm">
                  <Hand size={15} aria-hidden="true" />
                  Request a seat
                </button>
              ) : undefined
            }
          >
            <span className="flex items-start gap-2">
              <CalendarDays size={16} className="mt-0.5 hidden shrink-0 sm:block" aria-hidden="true" />
              <span>
                {handoff.reason ? (
                  <>
                    Heading to <span className="font-semibold">{handoff.reason}</span>?{' '}
                  </>
                ) : null}
                {view === 'rides'
                  ? `Showing rides to ${handoffTown(handoff.to)}${handoff.date ? ' that day' : ''}. No luck? Ask for a seat and drivers will see it.`
                  : `Your request to ${handoff.to} is filled in. Check it and post.`}
              </span>
            </span>
          </Alert>
        )}

        {showFilters && (
          <form
            id="home-filters"
            onSubmit={handleFilter}
            role="search"
            aria-label={view === 'rides' ? 'Filter rides' : 'Filter requests'}
            className="card mb-8 grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-4"
          >
            <div>
              <label className="label" htmlFor="filter-origin">
                Leaving from
              </label>
              <input
                id="filter-origin"
                type="search"
                value={draft.origin}
                onChange={setField('origin')}
                className="input"
                placeholder="Walla Walla, Pasco…"
              />
            </div>
            <div>
              <label className="label" htmlFor="filter-destination">
                Where to?
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint"
                  size={18}
                  aria-hidden="true"
                />
                <input
                  id="filter-destination"
                  type="search"
                  value={draft.destination}
                  onChange={setField('destination')}
                  className="input pl-10"
                  placeholder="Seattle, PDX, Spokane…"
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="filter-from">
                Leaving after
              </label>
              <input id="filter-from" type="date" value={draft.dateFrom} onChange={setField('dateFrom')} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="filter-to">
                Leaving before
              </label>
              <input
                id="filter-to"
                type="date"
                value={draft.dateTo}
                min={draft.dateFrom || undefined}
                onChange={setField('dateTo')}
                className="input"
              />
            </div>
            <div className="flex items-end gap-2 sm:col-span-full sm:justify-end">
              {(hasFilterInput || applied) && (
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

      {/* Add ride / Request a ride, depending on the view */}
      <aside
        id="home-panel"
        ref={panelRef}
        aria-labelledby="home-panel-title"
        className={`${panelOpen ? 'block' : 'hidden'} mb-8 scroll-mt-24 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mb-0 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:rounded-panel lg:border lg:border-line lg:bg-surface/60 lg:p-4`}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="home-panel-title" className="text-subhead">
              {panel.title}
            </h2>
            <p className="mt-1 text-sm text-ink-soft">{panel.description}</p>
          </div>
          {offerFor && (
            <button type="button" onClick={cancelForm} className="btn-ghost shrink-0 px-3 text-sm">
              Cancel
            </button>
          )}
        </div>

        {offerFor || view === 'rides' ? (
          <PostRidePage key={`${offerFor?.id ?? 'new'}-${formKey}`} embedded forRequest={offerFor} onCancel={cancelForm} />
        ) : (
          <RequestRideForm
            key={formKey}
            prefill={requestPrefill}
            onCancel={cancelForm}
            onPosted={() => setRequestsVersion((v) => v + 1)}
          />
        )}
      </aside>

      <div className="lg:col-start-1 lg:row-start-2">
        {view === 'requests' ? (
          <RequestList
            filters={filters}
            refreshKey={requestsVersion}
            onOfferRide={(request) => {
              setOfferFor(request);
              openPanel();
            }}
            onClearFilters={clearFilters}
          />
        ) : (
          <>
            {error && (
              <Alert className="mb-6" onRetry={fetchRides}>
                {error}
              </Alert>
            )}

            <p className="sr-only" aria-live="polite">
              {isLoading ? 'Loading rides' : error ? '' : `${plural(rides.length, 'ride')} found`}
            </p>

            {isLoading ? (
              <div aria-hidden="true">
                <div className="skeleton mb-4 h-6 w-40" />
                <div className="grid gap-4 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="card p-5">
                      <div className="mb-5 flex justify-between">
                        <div className="skeleton h-6 w-20" />
                        <div className="skeleton h-5 w-24" />
                      </div>
                      <div className="skeleton mb-3 h-4 w-32" />
                      <div className="skeleton h-6 w-56" />
                      <div className="mt-5 flex items-center gap-3 border-t border-line pt-4">
                        <div className="skeleton h-8 w-8 rounded-full" />
                        <div className="skeleton h-4 w-28" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : error ? null : rides.length === 0 ? (
              applied ? (
                <EmptyState
                  icon={<Search size={22} />}
                  title="No rides match those filters"
                  action={
                    <button type="button" onClick={clearFilters} className="btn-secondary">
                      Clear filters
                    </button>
                  }
                >
                  Try a wider date range, or post a request so drivers know you need a seat.
                </EmptyState>
              ) : (
                <EmptyState
                  icon={<Car size={22} />}
                  title="No upcoming rides yet"
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <button type="button" onClick={openPanel} className="btn-primary">
                        Add a ride
                      </button>
                      <button type="button" onClick={() => setView('requests')} className="btn-secondary">
                        Browse requests
                      </button>
                    </div>
                  }
                >
                  Driving somewhere? Post your trip so other students can join.
                </EmptyState>
              )
            ) : (
              <div className="space-y-10">
                {days.map((day) => (
                  <section key={day.key} aria-labelledby={`day-${day.key}`}>
                    <div className="mb-4 flex items-baseline gap-3">
                      <h2 id={`day-${day.key}`} className="text-subhead">
                        {day.heading}
                      </h2>
                      <span className="text-sm text-ink-soft">{plural(day.rides.length, 'ride')}</span>
                    </div>
                    <div className="stagger grid gap-4 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
                      {day.rides.map((ride, i) => (
                        <RideCard key={ride.id} ride={ride} style={{ '--i': i } as React.CSSProperties} />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
