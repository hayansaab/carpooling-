import { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, CalendarDays, MapPin } from 'lucide-react';
import { HousingType, Listing } from '../types';
import { formatDateRange, plural } from '../utils/format';
import { Avatar } from './ui';

export const TYPE_LABELS: Record<HousingType, string> = {
  ROOM: 'Room',
  SUBLET: 'Sublet',
  ROOMMATE_WANTED: 'Looking',
};

const TYPE_STYLES: Record<HousingType, string> = {
  ROOM: 'bg-sky-50 text-sky',
  SUBLET: 'bg-primary-50 text-whitman-blue',
  ROOMMATE_WANTED: 'bg-amber-50 text-amber-800',
};

export function TypeBadge({ type }: { type: HousingType }) {
  return <span className={`badge ${TYPE_STYLES[type]}`}>{TYPE_LABELS[type]}</span>;
}

/** "Near Pioneer Park · 0.6 mi from campus" */
export function locationLine(listing: Pick<Listing, 'neighborhood' | 'address' | 'distanceMiles'>): string {
  return [
    listing.neighborhood || listing.address,
    listing.distanceMiles != null && `${listing.distanceMiles} mi from campus`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** "2 bd · 1 ba · Furnished · Utilities incl." */
export function factsLine(listing: Pick<Listing, 'bedrooms' | 'bathrooms' | 'furnished' | 'utilitiesIncluded' | 'petsAllowed'>): string[] {
  return [
    listing.bedrooms != null && `${listing.bedrooms} bd`,
    listing.bathrooms != null && `${listing.bathrooms} ba`,
    listing.furnished && 'Furnished',
    listing.utilitiesIncluded && 'Utilities incl.',
    listing.petsAllowed && 'Pets OK',
  ].filter(Boolean) as string[];
}

export function Rent({ listing, className = '' }: { listing: Pick<Listing, 'type' | 'rentMonthly'>; className?: string }) {
  const wanted = listing.type === 'ROOMMATE_WANTED';
  return (
    <p className={className}>
      {wanted && <span className="text-sm font-normal opacity-80">Up to </span>}${listing.rentMonthly.toLocaleString('en-US')}
      <span className="text-sm font-normal opacity-80">/mo</span>
    </p>
  );
}

/**
 * A listing on the browse grid. With `preview`, renders as a plain block for
 * the live preview beside the post form.
 */
export default function ListingCard({
  listing,
  style,
  preview = false,
  selected = false,
  onHover,
}: {
  listing: Listing;
  style?: CSSProperties;
  preview?: boolean;
  /** Its dot is open on the map. */
  selected?: boolean;
  /** Lifts its dot on the map. */
  onHover?: (id: string | null) => void;
}) {
  const wanted = listing.type === 'ROOMMATE_WANTED';
  const place = locationLine(listing);
  const facts = factsLine(listing);
  const cover = listing.photoUrls?.[0];

  const body: ReactNode = (
    <>
      {cover && (
        <img
          src={cover}
          alt=""
          loading="lazy"
          className="-mx-5 -mt-5 mb-4 aspect-[4/3] w-[calc(100%+2.5rem)] max-w-none bg-primary-50 object-cover"
        />
      )}
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <Rent listing={listing} className="text-subhead font-bold text-whitman-blue" />
        <TypeBadge type={listing.type} />
      </div>

      <h3 className="line-clamp-2 text-[1.1875rem] font-bold leading-tight text-ink">{listing.title}</h3>

      <div className="mt-3 space-y-1.5 text-sm text-ink-soft">
        {place && (
          <p className="flex items-center gap-1.5">
            <MapPin size={15} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{place}</span>
          </p>
        )}
        <p className="flex items-center gap-1.5">
          <CalendarDays size={15} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{listing.availableFrom ? formatDateRange(listing.availableFrom, listing.availableTo) : 'Pick dates'}</span>
        </p>
      </div>

      {facts.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Details">
          {facts.map((fact) => (
            <li key={fact} className="rounded-full bg-whitman-cream px-2.5 py-0.5 text-xs font-semibold text-ink-soft">
              {fact}
            </li>
          ))}
        </ul>
      )}

      {/* Keeps footers lined up across a row of cards */}
      <div className="flex-1" />
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={listing.owner.name} src={listing.owner.avatarUrl} size="sm" />
          <div className="min-w-0">
            <p className="flex items-center gap-1 truncate text-sm font-semibold text-ink">
              <span className="truncate">{listing.owner.name}</span>
              {listing.owner.isVerified && (
                <BadgeCheck size={15} className="shrink-0 text-sky" aria-label="Verified Whitman account" />
              )}
            </p>
            {listing.owner.classYear && <p className="text-xs text-ink-soft">Class of {listing.owner.classYear}</p>}
          </div>
        </div>
        {listing.status === 'FILLED' ? (
          <p className="shrink-0 text-xs font-semibold text-red-700">Filled</p>
        ) : (
          !wanted && <p className="shrink-0 text-xs font-semibold text-ink-soft">{plural(listing.roomsAvailable, 'room')} open</p>
        )}
      </div>
    </>
  );

  if (preview) {
    return (
      <div className="card flex flex-col overflow-hidden p-5" aria-hidden="true">
        {body}
      </div>
    );
  }

  return (
    <Link
      to={`/housing/${listing.id}`}
      id={`listing-${listing.id}`}
      style={style}
      onMouseEnter={() => onHover?.(listing.id)}
      onMouseLeave={() => onHover?.(null)}
      onFocus={() => onHover?.(listing.id)}
      onBlur={() => onHover?.(null)}
      className={`card-hover group flex scroll-mt-24 flex-col overflow-hidden p-5 focus-visible:shadow-raised ${selected ? 'ring-2 ring-whitman-gold' : ''}`}
    >
      {body}
    </Link>
  );
}
