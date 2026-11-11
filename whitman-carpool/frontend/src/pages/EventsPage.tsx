import { CSSProperties, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, LayoutGrid, List, Map as MapIcon, PanelRightClose, Plus, Radio } from 'lucide-react';
import { eventsApi } from '../data/events';
import { CampusEvent, EventCategory } from '../types';
import { useNow } from '../hooks/useNow';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { dayKey, formatDayHeading, plural } from '../utils/format';
import { When, WHENS, whenOf } from '../utils/events';
import EventCard, { CATEGORY_META, EVENT_CATEGORIES } from '../components/EventCard';
import PostEventForm from '../components/PostEventForm';
import { Alert, EmptyState, PageHeader } from '../components/ui';

const EventsMap = lazy(() => import('../components/EventsMap'));

const isWhen = (v: string | null): v is When => WHENS.some((w) => w.key === v);

function MapFallback({ className = '' }: { className?: string }) {
  return <div className={`skeleton rounded-panel ${className}`} aria-hidden="true" />;
}

export default function EventsPage() {
  const now = useNow(30_000);
  const wide = useMediaQuery('(min-width: 1024px)');
  const reduced = useReducedMotion();

  // The time slice and category live in the URL so links like /events?when=tonight work.
  const [searchParams, setSearchParams] = useSearchParams();
  const rawWhen = searchParams.get('when');
  const rawCategory = searchParams.get('category');
  const category = EVENT_CATEGORIES.includes(rawCategory as EventCategory) ? (rawCategory as EventCategory) : null;
  const setParams = (next: { when?: When; category?: EventCategory | null }) => {
    const params: Record<string, string> = {};
    const w = next.when ?? (isWhen(rawWhen) ? rawWhen : null);
    const c = next.category === undefined ? category : next.category;
    if (w) params.when = w;
    if (c) params.category = c;
    setSearchParams(params, { replace: true });
  };

  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');

  // The post panel replaces the map on wide screens and opens inline on phones.
  const [panelOpen, setPanelOpen] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const openPanel = () => {
    setPanelOpen(true);
    if (!wide) requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }));
  };
  // Cancel in the panel remounts the form empty, hides the panel and goes
  // back to the list.
  const [formKey, setFormKey] = useState(0);
  const cancelForm = () => {
    setFormKey((k) => k + 1);
    setPanelOpen(false);
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  };

  const fetchEvents = async () => {
    setIsLoading(true);
    setError('');
    try {
      const { events } = await eventsApi.getEvents();
      setEvents(events);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t load events');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  // Everything not over yet, in the chosen category, sorted into time slices.
  const buckets = useMemo(() => {
    const out: Record<When, CampusEvent[]> = { now: [], tonight: [], week: [], later: [] };
    for (const e of events) {
      if (category && e.category !== category) continue;
      const w = whenOf(e, now);
      if (w !== 'past') out[w].push(e);
    }
    return out;
  }, [events, category, now]);

  // Open on "Now" when something's live, otherwise the first slice with anything in it.
  const when: When = isWhen(rawWhen)
    ? rawWhen
    : isLoading
      ? 'now'
      : (WHENS.find((w) => buckets[w.key].length > 0)?.key ?? 'tonight');
  const shown = buckets[when];
  const liveCount = buckets.now.length;

  const days = useMemo(() => {
    if (when === 'now' || when === 'tonight') return [{ key: when, heading: '', events: shown }];
    const groups: { key: string; heading: string; events: CampusEvent[] }[] = [];
    for (const e of shown) {
      const key = dayKey(e.startsAt);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.events.push(e);
      else groups.push({ key, heading: formatDayHeading(e.startsAt), events: [e] });
    }
    return groups;
  }, [shown, when]);

  const selectFromMap = (id: string) => {
    setSelectedId(id);
    if (wide) {
      document.getElementById(`event-${id}`)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
    }
  };

  const onPosted = (event: CampusEvent) => {
    setEvents((list) => [...list, event].sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
    const w = whenOf(event, new Date());
    if (w !== 'past') setParams({ when: w, category: category && category !== event.category ? null : category });
    setSelectedId(event.id);
  };

  const clock = now.toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' });
  const selected = shown.find((e) => e.id === selectedId) ?? null;

  const segment = (active: boolean) =>
    `relative flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-[9px] px-2 text-[0.9375rem] font-semibold transition-colors duration-fast sm:flex-none sm:px-4 ${
      active ? 'bg-whitman-fill text-white shadow-sm' : 'text-ink-soft hover:text-whitman-blue'
    }`;
  const chipClass = (active: boolean) =>
    `inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors duration-fast ${
      active
        ? 'bg-whitman-fill text-white shadow-sm'
        : 'border border-line bg-surface text-ink-soft hover:border-whitman-blue hover:text-whitman-blue'
    }`;

  const map = (className: string) => (
    <Suspense fallback={<MapFallback className={className} />}>
      <EventsMap
        events={shown}
        now={now}
        selectedId={selectedId}
        hoveredId={hoveredId}
        onSelect={selectFromMap}
        className={className}
      />
    </Suspense>
  );

  const panel = (
    <aside
      id="events-panel"
      ref={panelRef}
      aria-labelledby="events-panel-title"
      className="mb-8 scroll-mt-24 lg:mb-0 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:rounded-panel lg:border lg:border-line lg:bg-surface/60 lg:p-4"
    >
      <div className="mb-4">
        <h2 id="events-panel-title" className="text-subhead">
          Post an event
        </h2>
        <p className="mt-1 text-sm text-ink-soft">It shows up on the list and the map right away.</p>
      </div>
      <PostEventForm key={formKey} onPosted={onPosted} onCancel={cancelForm} />
    </aside>
  );

  const nextWhen = WHENS.find((w) => w.key !== when && buckets[w.key].length > 0);

  const list = isLoading ? (
    <div aria-hidden="true" className="space-y-3">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="card flex gap-4 p-5">
          <div className="w-14 space-y-2 border-r border-line pr-4">
            <div className="skeleton h-6 w-10" />
            <div className="skeleton h-8 w-8" />
          </div>
          <div className="flex-1 space-y-2">
            <div className="skeleton h-4 w-28" />
            <div className="skeleton h-6 w-3/4" />
            <div className="skeleton h-4 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  ) : error ? null : shown.length === 0 ? (
    <EmptyState
      icon={when === 'now' ? <Radio size={22} /> : <CalendarDays size={22} />}
      title={
        when === 'now'
          ? 'Nothing live right now'
          : `Nothing ${category ? `in ${CATEGORY_META[category].label.toLowerCase()} ` : ''}${WHENS.find((w) => w.key === when)!.label.toLowerCase()} yet`
      }
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {nextWhen && (
            <button type="button" onClick={() => setParams({ when: nextWhen.key })} className="btn-secondary">
              See {nextWhen.label.toLowerCase()} ({buckets[nextWhen.key].length})
            </button>
          )}
          <button type="button" onClick={openPanel} className="btn-primary">
            Post an event
          </button>
        </div>
      }
    >
      Know about something? Post it so other students can find it.
    </EmptyState>
  ) : (
    <div className="space-y-8">
      {days.map((day) => (
        <section key={day.key} aria-labelledby={day.heading ? `day-${day.key}` : undefined}>
          {day.heading && (
            <div className="mb-3 flex items-baseline gap-3">
              <h2 id={`day-${day.key}`} className="text-subhead">
                {day.heading}
              </h2>
              <span className="text-sm text-ink-soft">{plural(day.events.length, 'event')}</span>
            </div>
          )}
          <div className="stagger space-y-3">
            {day.events.map((event, i) => (
              <EventCard
                key={event.id}
                event={event}
                now={now}
                selected={event.id === selectedId}
                headingLevel={day.heading ? 3 : 2}
                onHover={wide ? setHoveredId : undefined}
                style={{ '--i': i } as CSSProperties}
              />
            ))}
          </div>
        </section>
      ))}
      {when === 'now' && buckets.tonight.length > 0 && (
        <button
          type="button"
          onClick={() => setParams({ when: 'tonight' })}
          className="flex w-full items-center justify-between rounded-panel border border-dashed border-line-strong px-5 py-4 text-left transition-colors hover:border-whitman-blue hover:bg-surface"
        >
          <span>
            <span className="block font-semibold text-whitman-blue">Up next tonight</span>
            <span className="text-sm text-ink-soft">
              {buckets.tonight
                .slice(0, 2)
                .map((e) => e.title)
                .join(', ')}
              {buckets.tonight.length > 2 ? `, and ${buckets.tonight.length - 2} more` : ''}
            </span>
          </span>
          <span className="badge bg-sky-50 text-sky">{buckets.tonight.length}</span>
        </button>
      )}
    </div>
  );

  return (
    <div className={`grid items-start gap-x-8 ${wide ? 'grid-cols-[minmax(0,1fr)_minmax(380px,42%)]' : ''}`}>
      <div className="min-w-0">
        <PageHeader
          title="What’s happening"
          description={
            <>
              <span className="font-semibold text-ink">{clock}</span>
              {liveCount > 0 ? ` · ${plural(liveCount, 'thing')} going on right now` : ' · Campus and around Walla Walla'}
            </>
          }
          actions={
            <div className="flex flex-wrap gap-2">
              {!wide && (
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
                onClick={() => (panelOpen ? setPanelOpen(false) : openPanel())}
                aria-expanded={panelOpen}
                aria-controls="events-panel"
                className={panelOpen ? 'btn-secondary' : 'btn-primary'}
              >
                {panelOpen ? (
                  <>
                    <PanelRightClose size={18} aria-hidden="true" />
                    {wide ? 'Back to map' : 'Hide form'}
                  </>
                ) : (
                  <>
                    <Plus size={18} aria-hidden="true" />
                    Post an event
                  </>
                )}
              </button>
            </div>
          }
        />

        {/* Time slices: the main way through the page */}
        <div role="group" aria-label="When" className="mb-4 flex w-full rounded-[12px] border border-line bg-surface p-1 sm:inline-flex sm:w-auto">
          {WHENS.map((w) => {
            const n = buckets[w.key].length;
            const active = when === w.key;
            return (
              <button
                key={w.key}
                type="button"
                onClick={() => setParams({ when: w.key })}
                aria-pressed={active}
                title={w.hint}
                className={segment(active)}
              >
                {w.key === 'now' && n > 0 && <span className="live-dot" aria-hidden="true" />}
                <span className="whitespace-nowrap">{w.label}</span>
                <span
                  className={`hidden rounded-full px-1.5 text-xs font-bold sm:inline ${
                    active ? 'bg-white/20 text-white' : 'bg-whitman-cream text-ink-soft'
                  }`}
                >
                  {isLoading ? '–' : n}
                </span>
                <span className="sr-only">, {plural(n, 'event')}</span>
              </button>
            );
          })}
        </div>

        <div role="group" aria-label="Category" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          <button type="button" onClick={() => setParams({ category: null })} aria-pressed={!category} className={chipClass(!category)}>
            <LayoutGrid size={15} aria-hidden="true" />
            All
          </button>
          {EVENT_CATEGORIES.map((c) => {
            const { label, icon: Icon } = CATEGORY_META[c];
            return (
              <button key={c} type="button" onClick={() => setParams({ category: c })} aria-pressed={category === c} className={chipClass(category === c)}>
                <Icon size={15} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        {!wide && panelOpen && panel}

        {error && (
          <Alert className="mb-6" onRetry={fetchEvents}>
            {error}
          </Alert>
        )}

        <p className="sr-only" aria-live="polite">
          {isLoading ? 'Loading events' : error ? '' : `${plural(shown.length, 'event')}`}
        </p>

        {!wide && mobileView === 'map' ? (
          <div className="space-y-4">
            {map('h-[56vh] min-h-[320px]')}
            {selected ? (
              <EventCard event={selected} now={now} selected headingLevel={2} />
            ) : (
              <p className="text-center text-sm text-ink-soft">Tap a pin to see what’s there.</p>
            )}
          </div>
        ) : (
          list
        )}
      </div>

      {wide && (
        <div className="sticky top-24">
          {panelOpen ? panel : map('h-[calc(100vh-7rem)]')}
        </div>
      )}
    </div>
  );
}
