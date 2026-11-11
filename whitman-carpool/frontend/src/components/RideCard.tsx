import { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck } from 'lucide-react';
import { Ride } from '../types';
import { formatMoney } from '../utils/pricing';
import { Avatar, RouteLine } from './ui';
import { rideTime } from '../utils/timezone';
import { useTimeZone } from '../hooks/useTimeZone';

export default function RideCard({ ride, style }: { ride: Ride; style?: CSSProperties }) {
  // When a search matched part of the route, show that part: its seats and price.
  const when = rideTime(ride, useTimeZone());
  const segment = ride.segment;
  const open = segment ? segment.seatsAvailable : ride.availableSeats;
  const price = segment ? segment.price : ride.contributionAmount;
  const full = open === 0;
  const search = new URLSearchParams();
  if (segment?.pickupStopId) search.set('from', segment.pickupStopId);
  if (segment?.dropoffStopId) search.set('to', segment.dropoffStopId);
  const query = search.toString();

  return (
    <Link
      to={`/rides/${ride.id}${query ? `?${query}` : ''}`}
      style={style}
      className="card-hover group flex flex-col p-5 focus-visible:shadow-raised"
    >
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <p className="text-subhead font-bold text-whitman-blue">
          <span className="sr-only">Leaves at </span>
          {when.label}
          {when.local && <span className="block text-xs font-medium text-ink-soft">{when.local}</span>}
        </p>
        {price ? (
          <p className="text-sm text-ink-soft">
            <span className="text-base font-bold text-ink">{formatMoney(price)}</span> per person
          </p>
        ) : (
          <p className="text-sm text-ink-soft">No contribution set</p>
        )}
      </div>

      <RouteLine
        origin={segment ? segment.pickupName : ride.origin}
        destination={segment ? segment.dropoffName : ride.destination}
      />
      {segment ? (
        <p className="mt-3 text-xs text-ink-soft">
          {segment.miles} mi of a trip from {ride.origin} to {ride.destination}
        </p>
      ) : ride.stops && ride.stops.length > 0 ? (
        <p className="mt-3 truncate text-xs text-ink-soft">
          Via {ride.stops.map((s) => s.name.split(',')[0]).join(', ')}
        </p>
      ) : null}

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={ride.driver.name} src={ride.driver.avatarUrl} size="sm" />
          <div className="min-w-0">
            <p className="flex items-center gap-1 truncate text-sm font-semibold text-ink">
              <span className="truncate">{ride.driver.name}</span>
              {ride.driver.isVerified && (
                <BadgeCheck size={15} className="shrink-0 text-sky" aria-label="Verified Whitman account" />
              )}
            </p>
            {ride.driver.classYear && <p className="text-xs text-ink-soft">Class of {ride.driver.classYear}</p>}
          </div>
        </div>
        <p className={`shrink-0 text-xs font-semibold ${full ? 'text-red-700' : 'text-ink-soft'}`}>
          {full ? 'Full' : `${open} of ${ride.totalSeats} seats open`}
        </p>
      </div>
    </Link>
  );
}
