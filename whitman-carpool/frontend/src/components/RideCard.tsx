import { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck } from 'lucide-react';
import { Ride } from '../types';
import { formatTime } from '../utils/format';
import { Avatar, RouteLine, SeatPips } from './ui';

export default function RideCard({ ride, style }: { ride: Ride; style?: CSSProperties }) {
  const full = ride.availableSeats === 0;

  return (
    <Link
      to={`/rides/${ride.id}`}
      style={style}
      className="card-hover group flex flex-col p-5 focus-visible:shadow-raised"
    >
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <p className="text-subhead font-bold text-whitman-blue">
          <span className="sr-only">Leaves at </span>
          {formatTime(ride.departureTime)}
        </p>
        {ride.contributionAmount ? (
          <p className="text-sm text-ink-soft">
            <span className="text-base font-bold text-ink">${ride.contributionAmount}</span> suggested
          </p>
        ) : (
          <p className="text-sm text-ink-soft">No contribution set</p>
        )}
      </div>

      <RouteLine origin={ride.origin} destination={ride.destination} />

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={ride.driver.name} size="sm" />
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
        <div className="flex shrink-0 flex-col items-end gap-1">
          <SeatPips available={ride.availableSeats} total={ride.totalSeats} />
          <p className={`text-xs font-semibold ${full ? 'text-red-700' : 'text-ink-soft'}`}>
            {full ? 'Full' : `${ride.availableSeats} of ${ride.totalSeats} seats open`}
          </p>
        </div>
      </div>
    </Link>
  );
}
