import { useEffect, useMemo, useState } from 'react';
import { Car, Filter, Hand, Plus, Search, X } from 'lucide-react';
import { api } from '../utils/api';
import { Ride, RideRequest } from '../types';
import { dayKey, formatDayHeading, plural } from '../utils/format';
import RideCard from '../components/RideCard';
import { Alert, EmptyState, PageHeader } from '../components/ui';
import RideRequestsPage from './RideRequestsPage';
import PostRidePage from './PostRidePage';

type Panel = 'filters' | 'requests' | 'add' | null;

const HEADERS = {
  browse: { title: 'Browse', description: 'Upcoming trips posted by Whitman students, soonest first.' },
  requests: { title: 'Ride requests', description: 'Students who still need a ride. If you’re driving their way, offer them a seat.' },
  add: { title: 'Offer a ride', description: 'Post your trip and students heading the same way can request a seat.' },
};

export default function BrowseRidesPage() {
  const [rides, setRides] = useState<Ride[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  // Only one of Filters / Requests / Add ride is open at a time; clicking the
  // active button again returns to the plain Browse view.
  const [activePanel, setActivePanel] = useState<Panel>(null);
  // The request being answered when Add ride was opened from a request's "Offer a ride"
  const [offerFor, setOfferFor] = useState<RideRequest | null>(null);
  const togglePanel = (panel: Exclude<Panel, null>) => {
    setOfferFor(null);
    setActivePanel((current) => (current === panel ? null : panel));
  };

  // Filters
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  // The filters the current results were fetched with, so the empty state
  // reflects what was searched rather than what's half-typed.
  const [applied, setApplied] = useState(false);

  const fetchRides = async (filters: { origin?: string; destination?: string; dateFrom?: string; dateTo?: string } = {}) => {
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
      setApplied(Boolean(filters.origin || filters.destination || filters.dateFrom || filters.dateTo));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load rides');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRides();
  }, []);

  const handleFilter = (e: React.FormEvent) => {
    e.preventDefault();
    fetchRides({ origin, destination, dateFrom, dateTo });
  };

  const clearFilters = () => {
    setOrigin('');
    setDestination('');
    setDateFrom('');
    setDateTo('');
    fetchRides();
  };

  const hasFilterInput = Boolean(origin || destination || dateFrom || dateTo);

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

  const header =
    activePanel === 'requests' ? HEADERS.requests : activePanel === 'add' ? HEADERS.add : HEADERS.browse;

  return (
    <div>
      <PageHeader
        title={header.title}
        description={header.description}
        actions={
          <>
            <button
              type="button"
              onClick={() => togglePanel('filters')}
              aria-pressed={activePanel === 'filters'}
              className={activePanel === 'filters' ? 'btn-primary' : 'btn-secondary'}
            >
              <Filter size={18} aria-hidden="true" />
              Filters
              {applied && (
                <span className="rounded-full bg-whitman-gold px-2 py-0.5 text-xs text-whitman-navy">Active</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => togglePanel('requests')}
              aria-pressed={activePanel === 'requests'}
              className={activePanel === 'requests' ? 'btn-primary' : 'btn-secondary'}
            >
              <Hand size={18} aria-hidden="true" />
              Requests
            </button>
            <button
              type="button"
              onClick={() => togglePanel('add')}
              aria-pressed={activePanel === 'add'}
              className={activePanel === 'add' ? 'btn-primary' : 'btn-secondary'}
            >
              <Plus size={18} aria-hidden="true" />
              Add ride
            </button>
          </>
        }
      />

      {activePanel === 'requests' ? (
        <RideRequestsPage
          embedded
          onOfferRide={(request) => {
            setOfferFor(request);
            setActivePanel('add');
          }}
        />
      ) : activePanel === 'add' ? (
        <PostRidePage key={offerFor?.id ?? 'new'} embedded forRequest={offerFor} />
      ) : (
        <>
          {activePanel === 'filters' && (
          <form
            onSubmit={handleFilter}
            role="search"
            aria-label="Filter rides"
            className="card mb-8 grid gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
          >
            <div>
              <label className="label" htmlFor="filter-origin">
                Leaving from
              </label>
              <input
                id="filter-origin"
                type="search"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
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
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="input pl-10"
                  placeholder="Seattle, PDX, Spokane…"
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="filter-from">
                Leaving after
              </label>
              <input
                id="filter-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="filter-to">
                Leaving before
              </label>
              <input
                id="filter-to"
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(e) => setDateTo(e.target.value)}
                className="input"
              />
            </div>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
              <button type="submit" className="btn-primary flex-1 lg:flex-none" disabled={isLoading}>
                Search
              </button>
              {(hasFilterInput || applied) && (
                <button type="button" onClick={clearFilters} className="btn-ghost animate-pop" disabled={isLoading}>
                  <X size={18} aria-hidden="true" />
                  Clear
                </button>
              )}
            </div>
          </form>
          )}

          {error && (
            <Alert className="mb-6" onRetry={() => fetchRides({ destination, dateFrom, dateTo })}>
              {error}
            </Alert>
          )}

          <p className="sr-only" aria-live="polite">
            {isLoading ? 'Loading rides' : error ? '' : `${plural(rides.length, 'ride')} found`}
          </p>

          {isLoading ? (
            <div aria-hidden="true">
              <div className="skeleton mb-4 h-6 w-40" />
              <div className="grid gap-4 sm:grid-cols-2">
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
                    <button type="button" onClick={() => setActivePanel('add')} className="btn-primary">
                      Offer a ride
                    </button>
                    <button type="button" onClick={() => setActivePanel('requests')} className="btn-secondary">
                      Request a ride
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
                  <div className="stagger grid gap-4 sm:grid-cols-2">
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
  );
}
