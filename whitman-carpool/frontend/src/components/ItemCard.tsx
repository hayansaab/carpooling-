import { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  BadgeCheck,
  BedDouble,
  Bike,
  BookOpen,
  CookingPot,
  Laptop,
  LucideIcon,
  MapPin,
  Package,
  Shirt,
  Sofa,
  Tent,
  Ticket,
} from 'lucide-react';
import { Item, ItemCategory, ItemCondition } from '../types';
import { formatRelative } from '../utils/format';
import { Avatar } from './ui';

export const CATEGORIES: ItemCategory[] = [
  'TEXTBOOKS',
  'FURNITURE',
  'ELECTRONICS',
  'BIKES',
  'DORM',
  'KITCHEN',
  'CLOTHING',
  'SPORTS_OUTDOORS',
  'TICKETS',
  'OTHER',
];

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  TEXTBOOKS: 'Textbooks',
  FURNITURE: 'Furniture',
  ELECTRONICS: 'Electronics',
  BIKES: 'Bikes',
  DORM: 'Dorm',
  KITCHEN: 'Kitchen',
  CLOTHING: 'Clothing',
  SPORTS_OUTDOORS: 'Outdoors',
  TICKETS: 'Tickets',
  OTHER: 'Other',
};

export const CATEGORY_ICONS: Record<ItemCategory, LucideIcon> = {
  TEXTBOOKS: BookOpen,
  FURNITURE: Sofa,
  ELECTRONICS: Laptop,
  BIKES: Bike,
  DORM: BedDouble,
  KITCHEN: CookingPot,
  CLOTHING: Shirt,
  SPORTS_OUTDOORS: Tent,
  TICKETS: Ticket,
  OTHER: Package,
};

export const CONDITIONS: ItemCondition[] = ['NEW', 'LIKE_NEW', 'GOOD', 'FAIR', 'FOR_PARTS'];

export const CONDITION_LABELS: Record<ItemCondition, string> = {
  NEW: 'New',
  LIKE_NEW: 'Like new',
  GOOD: 'Good',
  FAIR: 'Fair',
  FOR_PARTS: 'For parts',
};

const CATEGORY_STYLES: Partial<Record<ItemCategory, string>> = {
  TEXTBOOKS: 'bg-sky-50 text-sky',
  FURNITURE: 'bg-accent-100 text-accent-800',
  ELECTRONICS: 'bg-primary-50 text-whitman-blue',
  BIKES: 'bg-emerald-50 text-emerald-800',
  SPORTS_OUTDOORS: 'bg-emerald-50 text-emerald-800',
};

export function CategoryBadge({ category }: { category: ItemCategory }) {
  const Icon = CATEGORY_ICONS[category];
  return (
    <span className={`badge gap-1 ${CATEGORY_STYLES[category] ?? 'bg-slate-100 text-slate-700'}`}>
      <Icon size={13} aria-hidden="true" />
      {CATEGORY_LABELS[category]}
    </span>
  );
}

/** "$45 OBO" or "Free" */
export function Price({ item, className = '' }: { item: Pick<Item, 'price' | 'negotiable'>; className?: string }) {
  if (item.price === 0) return <p className={className}>Free</p>;
  return (
    <p className={className}>
      ${item.price.toLocaleString('en-US')}
      {item.negotiable && <span className="text-sm font-normal opacity-80"> OBO</span>}
    </p>
  );
}

export function priceText(item: Pick<Item, 'price' | 'negotiable'>): string {
  if (item.price === 0) return 'Free';
  return `$${item.price.toLocaleString('en-US')}${item.negotiable ? ' OBO' : ''}`;
}

/** A cover photo, or the category icon when there isn't one. */
export function ItemPhoto({
  src,
  category,
  alt = '',
  className = '',
}: {
  src?: string | null;
  category: ItemCategory;
  alt?: string;
  className?: string;
}) {
  if (src) {
    return <img src={src} alt={alt} loading="lazy" className={`bg-primary-50 object-cover ${className}`} />;
  }
  const Icon = CATEGORY_ICONS[category];
  return (
    <div className={`flex items-center justify-center bg-primary-50 text-whitman-blue/40 ${className}`} aria-hidden="true">
      <Icon size={40} strokeWidth={1.5} />
    </div>
  );
}

/** Small square thumbnail for list rows. */
export function ItemThumb({ item }: { item: Pick<Item, 'photoUrls' | 'category'> }) {
  const src = item.photoUrls[0];
  const Icon = CATEGORY_ICONS[item.category];
  return src ? (
    <img src={src} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-control bg-primary-50 object-cover" />
  ) : (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-control bg-primary-50 text-whitman-blue" aria-hidden="true">
      <Icon size={22} />
    </div>
  );
}

/**
 * An item on the browse grid. With `preview`, renders as a plain block for
 * the live preview beside the post form.
 */
export default function ItemCard({ item, style, preview = false }: { item: Item; style?: CSSProperties; preview?: boolean }) {
  const facts = [CONDITION_LABELS[item.condition], item.courseCode, item.canDeliver && 'Can deliver'].filter(Boolean) as string[];

  const body: ReactNode = (
    <>
      <div className="relative">
        <ItemPhoto src={item.photoUrls[0]} category={item.category} className="aspect-[4/3] w-full" />
        {item.price === 0 && (
          <span className="absolute left-3 top-3 rounded-full bg-whitman-gold px-2.5 py-0.5 text-xs font-bold text-whitman-navy">
            Free
          </span>
        )}
        {item.status === 'RESERVED' && (
          <span className="absolute right-3 top-3 rounded-full bg-surface/95 px-2.5 py-0.5 text-xs font-bold text-amber-900">
            On hold
          </span>
        )}
        {item.status === 'SOLD' && (
          <div className="absolute inset-0 flex items-center justify-center bg-whitman-navy/60 text-lg font-bold text-white">Sold</div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <Price item={item} className="text-subhead font-bold text-whitman-blue" />
          <span className="hidden sm:inline-flex">
            <CategoryBadge category={item.category} />
          </span>
        </div>

        <h3 className="line-clamp-2 text-[1.0625rem] font-bold leading-tight text-ink">{item.title || 'Your item'}</h3>

        {item.pickupArea && (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-soft">
            <MapPin size={15} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{item.pickupArea}</span>
          </p>
        )}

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
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
          <div className="flex min-w-0 items-center gap-2">
            <Avatar name={item.seller.name} src={item.seller.avatarUrl} size="sm" />
            <p className="flex min-w-0 items-center gap-1 text-sm font-semibold text-ink">
              <span className="truncate">{item.seller.name}</span>
              {item.seller.isVerified && (
                <BadgeCheck size={15} className="shrink-0 text-sky" aria-label="Verified Whitman account" />
              )}
            </p>
          </div>
          {item.createdAt && <p className="hidden shrink-0 text-xs text-ink-soft sm:block">{formatRelative(item.createdAt)}</p>}
        </div>
      </div>
    </>
  );

  if (preview) {
    return (
      <div className="card flex flex-col overflow-hidden" aria-hidden="true">
        {body}
      </div>
    );
  }

  return (
    <Link
      to={`/marketplace/${item.id}`}
      style={style}
      className="card-hover group flex flex-col overflow-hidden focus-visible:shadow-raised"
    >
      {body}
    </Link>
  );
}
