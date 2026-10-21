import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarPlus, Car, Check, Clock, ExternalLink, MapPin, Star, Ticket, Users, Video } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { eventsApi } from '../data/events';
import { CampusEvent, RsvpStatus } from '../types';
import { useNow } from '../hooks/useNow';
import { plural } from '../utils/format';
import { mapsEnabled } from '../utils/mapbox';
import {
  addToCalendar,
  directionsUrl,
  distanceLabel,
  isLive,
  longDay,
  needsRide,
  rideDestination,
  rideLink,
  timeRange,
  venueLine,
  whenLine,
  whenOf,
} from '../utils/events';
import { AttendeeStack, CATEGORY_META, LiveBadge } from '../components/EventCard';
import { Alert, Avatar, EmptyState, Spinner } from '../components/ui';

const RouteMap = lazy(() => import('../components/RouteMap'));

const HOST_KIND = { CLUB: 'Student club', OFFICE: 'Whitman office', STUDENT: 'Student' } as const;

export default function EventDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const now = useNow(30_000);
  const [event, setEvent] = useState<CampusEvent | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState<RsvpStatus | 'clear' | null>(null);
  const [error, setError] = useState('');

  const load = async () => {
    if (!id) return;
    setIsLoading(true);
    setLoadError('');
    try {
      const { event } = await eventsApi.getEvent(id);
      setEvent(event);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Couldn’t load this event');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const rsvp = async (status: RsvpStatus | null) => {
    if (!event || !user || busy) return;
    setBusy(status ?? 'clear');
    setError('');
    try {
      const { event: updated } = await eventsApi.rsvp(event.id, status, { id: user.id, name: user.name, avatarUrl: user.avatarUrl });
      setEvent(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save your RSVP');
    } finally {
      setBusy(null);
    }
  };

  const back = (
    <Link
      to="/events"
      className="-ml-2 mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-control px-2 font-semibold text-ink-soft transition-colors hover:text-whitman-blue"
    >
      <ArrowLeft size={18} aria-hidden="true" />
      All events
    </Link>
  );

  if (isLoading) {
    return (
      <div aria-busy="true">
        {back}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="card overflow-hidden">
            <div className="h-48 bg-whitman-fill/90" />
            <div className="space-y-3 p-8">
              <div className="skeleton h-5 w-1/3" />
              <div className="skeleton h-4 w-full" />
              <div className="skeleton h-4 w-2/3" />
            </div>
          </div>
          <div className="card h-56 p-6">
            <div className="skeleton h-6 w-1/2" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !event) {
    return (
      <div>
        {back}
        <EmptyState
          icon={<Ticket size={22} />}
          title="Event not found"
          action={
            <Link to="/events" className="btn-primary">
              See what’s happening
            </Link>
          }
        >
          {loadError || 'It may have been taken down.'}
        </EmptyState>
      </div>
    );
  }

  const meta = CATEGORY_META[event.category];
  const Icon = meta.icon;
  const live = isLive(event, now);
  const over = whenOf(event, now) === 'past';
  const ride = needsRide(event.venue);
  const full = event.capacity != null && event.goingCount >= event.capacity && event.myRsvp !== 'GOING';
  const spotsLeft = event.capacity != null ? Math.max(event.capacity - event.goingCount, 0) : null;

  const rsvpButtons = (compact = false) =>
    event.myRsvp === 'GOING' ? (
      <div className={compact ? 'flex items-center gap-2' : 'space-y-2'}>
        <p className={`flex items-center gap-2 font-semibold text-emerald-800 ${compact ? 'flex-1' : ''}`}>
          <Check size={18} aria-hidden="true" />
          You’re going
        </p>
        <button type="button" onClick={() => rsvp(null)} disabled={busy !== null} className={compact ? 'btn-ghost text-sm' : 'btn-secondary w-full'}>
          {busy === 'clear' && <Spinner />}
          Can’t make it
        </button>
      </div>
    ) : (
      <div className={`flex gap-2 ${compact ? '' : 'flex-col'}`}>
        <button type="button" onClick={() => rsvp('GOING')} disabled={busy !== null || full || over} className="btn-primary flex-1">
          {busy === 'GOING' ? <Spinner /> : <Check size={18} aria-hidden="true" />}
          {full ? 'Full' : 'I’m going'}
        </button>
        <button
          type="button"
          onClick={() => rsvp(event.myRsvp === 'INTERESTED' ? null : 'INTERESTED')}
          disabled={busy !== null || over}
          aria-pressed={event.myRsvp === 'INTERESTED'}
          className={`flex-1 ${event.myRsvp === 'INTERESTED' ? 'btn-accent' : 'btn-secondary'}`}
        >
          {busy === 'INTERESTED' ? <Spinner /> : <Star size={18} aria-hidden="true" fill={event.myRsvp === 'INTERESTED' ? 'currentColor' : 'none'} />}
          Interested
        </button>
      </div>
    );

  return (
    <div className="pb-24 md:pb-0">
      {back}

      {error && (
        <Alert className="mb-4" onDismiss={() => setError('')}>
          {error}
        </Alert>
      )}
      {over && (
        <Alert tone="info" className="mb-4">
          This event has ended.
        </Alert>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <article className="card overflow-hidden">
          <header className="relative bg-whitman-fill px-6 pb-7 pt-6 text-white sm:px-8">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-primary-100">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-sm font-semibold text-white">
                <Icon size={14} aria-hidden="true" />
                {meta.label}
              </span>
              {live && <LiveBadge tone="light" />}
              <span className="text-sm">{whenLine(event, now)}</span>
            </div>
            <h1 className="text-heading text-white sm:text-title">{event.title}</h1>
            <p className="mt-3 flex items-center gap-2 text-white/90">
              <Clock size={16} className="shrink-0" aria-hidden="true" />
              <span>
                <span className="font-semibold text-white">{longDay(event.startsAt)}</span> · {timeRange(event)}
              </span>
            </p>
            <p className="mt-1.5 flex items-center gap-2 text-white/90">
              {event.venue.virtual ? (
                <Video size={16} className="shrink-0" aria-hidden="true" />
              ) : (
                <MapPin size={16} className="shrink-0" aria-hidden="true" />
              )}
              <span>
                {venueLine(event.venue)} · <span className="font-semibold text-white">{distanceLabel(event.venue)}</span>
              </span>
            </p>
          </header>

          <section className="px-6 py-6 sm:px-8">
            <h2 className="mb-2 text-base font-bold">About</h2>
            <p className="max-w-prose whitespace-pre-line leading-relaxed text-ink">{event.description || 'No details yet.'}</p>
            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 text-sm">
              <div>
                <dt className="text-ink-soft">Cost</dt>
                <dd className="font-semibold">{event.cost ? `$${event.cost}` : 'Free'}</dd>
              </div>
              {event.capacity != null && (
                <div>
                  <dt className="text-ink-soft">Spots</dt>
                  <dd className="font-semibold">
                    {spotsLeft === 0 ? 'Full' : `${spotsLeft} of ${event.capacity} left`}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className="border-t border-line px-6 py-6 sm:px-8" aria-labelledby="where-heading">
            <h2 id="where-heading" className="mb-3 text-base font-bold">
              Where
            </h2>
            {event.venue.virtual ? (
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">Online · {event.venue.name}</p>
                  <p className="mt-1 break-all text-sm text-ink-soft">
                    {event.venue.link ?? 'The host will share how to join.'}
                  </p>
                </div>
                {event.venue.link && (
                  <a href={event.venue.link} target="_blank" rel="noreferrer" className="btn-secondary text-sm">
                    <Video size={15} aria-hidden="true" />
                    Join online
                  </a>
                )}
              </div>
            ) : (
              <>
                {mapsEnabled && (
                  <Suspense fallback={<div className="mb-4 h-64 rounded-control bg-primary-50" />}>
                    <RouteMap pin={event.venue} className="mb-4 h-64" />
                  </Suspense>
                )}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="font-semibold text-ink">{venueLine(event.venue)}</p>
                    {event.venue.address && <p className="text-sm text-ink-soft">{event.venue.address}</p>}
                    <p className="mt-1 text-sm text-ink-soft">{distanceLabel(event.venue)}{event.venue.onCampus ? '' : ' from campus'}</p>
                  </div>
                  <a href={directionsUrl(event.venue)} target="_blank" rel="noreferrer" className="btn-secondary text-sm">
                    <ExternalLink size={15} aria-hidden="true" />
                    Directions
                  </a>
                </div>
              </>
            )}
          </section>

          <section className="border-t border-line px-6 py-6 sm:px-8">
            <h2 className="mb-3 text-base font-bold">Hosted by</h2>
            <div className="flex items-center gap-3">
              <Avatar name={event.host.name} src={event.host.avatarUrl} />
              <div>
                <p className="font-semibold text-ink">{event.host.name}</p>
                <p className="text-sm text-ink-soft">
                  {HOST_KIND[event.host.kind]}
                  {event.host.kind !== 'STUDENT' && ` · posted by ${event.postedBy.name}`}
                </p>
              </div>
            </div>
          </section>
        </article>

        <aside className="space-y-4 lg:sticky lg:top-24" aria-label="RSVP">
          <div className="card p-6">
            <h2 className="text-subhead">{live ? 'Happening now' : over ? 'Ended' : 'Are you going?'}</h2>
            <div className="mt-3 flex items-center gap-3 text-sm text-ink-soft">
              <AttendeeStack event={event} max={4} />
              <span>
                <span className="font-semibold text-ink">{event.goingCount}</span> going ·{' '}
                <span className="font-semibold text-ink">{event.interestedCount}</span> interested
              </span>
            </div>
            <div className="mt-5 hidden md:block">{rsvpButtons()}</div>
            <button type="button" onClick={() => addToCalendar(event)} className="btn-ghost mt-3 w-full text-sm">
              <CalendarPlus size={16} aria-hidden="true" />
              Add to calendar
            </button>
          </div>

          {ride && !over && (
            <div className="card p-6">
              <h2 className="flex items-center gap-2 text-subhead">
                <Car size={20} aria-hidden="true" />
                Need a ride?
              </h2>
              <p className="mt-1 text-sm text-ink-soft">
                It’s {distanceLabel(event.venue).replace(' away', '')} from campus. See who’s driving to{' '}
                <span className="font-semibold text-ink">{rideDestination(event.venue)}</span> that day, or ask for a seat.
              </p>
              <Link to={rideLink(event)} className="btn-primary mt-4 w-full">
                <Car size={18} aria-hidden="true" />
                Get a ride
              </Link>
            </div>
          )}

          {event.attendeesPreview.length > 0 && (
            <div className="card p-6">
              <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
                <Users size={18} aria-hidden="true" />
                Who’s going
              </h2>
              <ul className="space-y-2.5">
                {event.attendeesPreview.map((p) => (
                  <li key={p.id} className="flex items-center gap-3">
                    <Avatar name={p.name} src={p.avatarUrl} size="sm" />
                    <span className="text-sm font-semibold text-ink">{p.id === user?.id ? `${p.name} (you)` : p.name}</span>
                  </li>
                ))}
              </ul>
              {event.goingCount > event.attendeesPreview.length && (
                <p className="mt-3 text-sm text-ink-soft">and {plural(event.goingCount - event.attendeesPreview.length, 'other')}</p>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Thumb-reach RSVP on phones, above the bottom nav */}
      {!over && (
        <div className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface px-4 py-3 md:hidden">
          {rsvpButtons(true)}
        </div>
      )}
    </div>
  );
}
