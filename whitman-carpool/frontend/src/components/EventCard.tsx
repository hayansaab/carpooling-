import { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Car,
  Check,
  Mic,
  Music,
  Palette,
  PartyPopper,
  Star,
  Trees,
  Trophy,
  Utensils,
  MapPin,
  Video,
} from 'lucide-react';
import { CampusEvent, EventCategory } from '../types';
import { directionsUrl, distanceLabel, eventZone, isLive, needsRide, rideLink, timeRange, venueLine, whenLine, whenOf } from '../utils/events';
import { Avatar } from './ui';

export const EVENT_CATEGORIES: EventCategory[] = ['MUSIC', 'TALK', 'SPORTS', 'SOCIAL', 'ARTS', 'OUTDOORS', 'FOOD', 'CAREER'];

/** Label, icon, and a pin color per category. Colors only tint small marks; text stays ink. */
export const CATEGORY_META: Record<EventCategory, { label: string; icon: typeof Music; color: string; tint: string }> = {
  MUSIC: { label: 'Music', icon: Music, color: '#6D4AC9', tint: 'bg-violet-50 text-violet-700' },
  TALK: { label: 'Talks', icon: Mic, color: '#255FC4', tint: 'bg-sky-50 text-sky' },
  SPORTS: { label: 'Sports', icon: Trophy, color: '#0F7A55', tint: 'bg-emerald-50 text-emerald-700' },
  SOCIAL: { label: 'Social', icon: PartyPopper, color: '#B4540A', tint: 'bg-amber-50 text-amber-800' },
  ARTS: { label: 'Arts', icon: Palette, color: '#B8336A', tint: 'bg-rose-50 text-rose-700' },
  OUTDOORS: { label: 'Outdoors', icon: Trees, color: '#3F7D20', tint: 'bg-lime-50 text-lime-800' },
  FOOD: { label: 'Food', icon: Utensils, color: '#C2410C', tint: 'bg-orange-50 text-orange-700' },
  CAREER: { label: 'Career', icon: Briefcase, color: '#002855', tint: 'bg-primary-50 text-whitman-blue' },
};

/** Pulsing "Live" pill for events happening right now. */
export function LiveBadge({ tone = 'dark', className = '' }: { tone?: 'dark' | 'light'; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-[0.06em] ${
        tone === 'dark' ? 'bg-red-50 text-red-700' : 'bg-white/15 text-white'
      } ${className}`}
    >
      <span className="live-dot" aria-hidden="true" />
      Live
    </span>
  );
}

/** Overlapping avatars of a few people going. */
export function AttendeeStack({ event, max = 3 }: { event: CampusEvent; max?: number }) {
  const shown = event.attendeesPreview.slice(0, max);
  if (shown.length === 0) return null;
  return (
    <span className="flex -space-x-2" aria-hidden="true">
      {shown.map((p) => (
        <span key={p.id} className="rounded-full ring-2 ring-surface">
          <Avatar name={p.name} src={p.avatarUrl} size="sm" />
        </span>
      ))}
    </span>
  );
}

export function RsvpMark({ event }: { event: CampusEvent }) {
  if (event.myRsvp === 'GOING')
    return (
      <span className="badge bg-emerald-50 text-emerald-800">
        <Check size={12} aria-hidden="true" />
        Going
      </span>
    );
  if (event.myRsvp === 'INTERESTED')
    return (
      <span className="badge bg-accent-100 text-accent-800">
        <Star size={12} aria-hidden="true" />
        Interested
      </span>
    );
  return null;
}

interface EventCardProps {
  event: CampusEvent;
  now: Date;
  selected?: boolean;
  onHover?: (id: string | null) => void;
  style?: CSSProperties;
  // 2 when the card isn't under a section heading, so levels don't skip.
  headingLevel?: 2 | 3;
}

/**
 * One event in the list: a time column on the left (or a live mark), then
 * what, where, and who. The whole card opens the event; "Get a ride" and the
 * Map button (directions in Google Maps) sit above that link.
 */
export default function EventCard({ event, now, selected, onHover, style, headingLevel = 3 }: EventCardProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const live = isLive(event, now);
  const meta = CATEGORY_META[event.category];
  const Icon = meta.icon;
  const start = new Date(event.startsAt);
  const time = start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const [clock, half] = time.split(' ');
  const ride = needsRide(event.venue);
  const full = event.capacity != null && event.goingCount >= event.capacity;
  // Later in the week the list is grouped by day and the start is on the left, so show the span instead.
  const slice = whenOf(event, now);
  const cardWhen = slice === 'week' || slice === 'later' ? timeRange(event) : whenLine(event, now);

  return (
    <article
      id={`event-${event.id}`}
      style={style}
      onMouseEnter={() => onHover?.(event.id)}
      onMouseLeave={() => onHover?.(null)}
      onFocus={() => onHover?.(event.id)}
      onBlur={() => onHover?.(null)}
      className={`card-hover group relative flex gap-4 p-4 sm:p-5 ${selected ? 'ring-2 ring-whitman-gold' : ''}`}
    >
      <div className="flex w-14 shrink-0 flex-col items-center border-r border-line pr-4 text-center" aria-hidden="true">
        {live ? (
          <>
            <span className="live-dot mt-1.5 h-2.5 w-2.5" />
            <span className="mt-2 text-xs font-bold uppercase tracking-[0.06em] text-red-700">Live</span>
          </>
        ) : (
          <>
            <span className="text-lg font-bold leading-tight text-whitman-blue">{clock}</span>
            <span className="text-xs font-semibold text-ink-soft">{half} {eventZone(start)}</span>
          </>
        )}
        <span className={`mt-3 flex h-8 w-8 items-center justify-center rounded-lg ${meta.tint}`}>
          <Icon size={16} />
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className={`font-semibold ${live ? 'text-red-700' : 'text-ink-soft'}`}>{cardWhen}</span>
          <RsvpMark event={event} />
          {full && <span className="badge bg-slate-100 text-slate-700">Full</span>}
        </div>
        <Heading className="mt-1 text-[1.125rem] font-bold leading-snug">
          <Link
            to={`/events/${event.id}`}
            className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-panel after:content-[''] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-sky"
          >
            {event.title}
          </Link>
        </Heading>
        <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-ink-soft">
          {event.venue.virtual ? (
            <Video size={14} className="shrink-0" aria-hidden="true" />
          ) : (
            <MapPin size={14} className="shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">{venueLine(event.venue)}</span>
          <span aria-hidden="true">·</span>
          <span className={`shrink-0 ${event.venue.onCampus ? '' : 'font-semibold text-ink'}`}>{distanceLabel(event.venue)}</span>
        </p>
        <p className="sr-only">
          {meta.label}, {timeRange(event)}
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-sm text-ink-soft">
            <AttendeeStack event={event} />
            <span>
              <span className="font-semibold text-ink">{event.goingCount}</span> going
              {event.cost ? <span> · ${event.cost}</span> : null}
            </span>
          </div>
          <div className="relative z-10 flex items-center gap-1">
            {event.venue.virtual ? (
              event.venue.link && (
                <a
                  href={event.venue.link}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-ghost min-h-[36px] px-2.5 text-sm"
                  aria-label={`Join ${event.title} online`}
                >
                  <Video size={15} aria-hidden="true" />
                  Join
                </a>
              )
            ) : (
              <a
                href={directionsUrl(event.venue)}
                target="_blank"
                rel="noreferrer"
                className="btn-ghost min-h-[36px] px-2.5 text-sm"
                aria-label={`Directions to ${venueLine(event.venue)}`}
              >
                <MapPin size={15} aria-hidden="true" />
                Map
              </a>
            )}
            {ride && (
              <Link to={rideLink(event)} className="btn-secondary min-h-[36px] px-3 text-sm">
                <Car size={15} aria-hidden="true" />
                Get a ride
              </Link>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
