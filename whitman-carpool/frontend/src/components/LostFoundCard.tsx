import { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Backpack,
  BadgeCheck,
  BookOpen,
  CalendarDays,
  Gem,
  GlassWater,
  Headphones,
  Key,
  LucideIcon,
  MapPin,
  Package,
  Shirt,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { LostFoundCategory, LostFoundKind, LostFoundPost } from '../types';
import { formatRelative, localDate } from '../utils/format';
import { Avatar } from './ui';

export const LF_CATEGORIES: LostFoundCategory[] = [
  'KEYS',
  'WALLET_ID',
  'PHONE',
  'ELECTRONICS',
  'BAGS',
  'CLOTHING',
  'BOTTLES',
  'JEWELRY',
  'BOOKS',
  'OTHER',
];

export const LF_CATEGORY_LABELS: Record<LostFoundCategory, string> = {
  KEYS: 'Keys',
  WALLET_ID: 'Wallet & ID',
  PHONE: 'Phone',
  ELECTRONICS: 'Electronics',
  BAGS: 'Bags',
  CLOTHING: 'Clothing',
  BOTTLES: 'Bottles',
  JEWELRY: 'Jewelry',
  BOOKS: 'Books',
  OTHER: 'Other',
};

export const LF_CATEGORY_ICONS: Record<LostFoundCategory, LucideIcon> = {
  KEYS: Key,
  WALLET_ID: Wallet,
  PHONE: Smartphone,
  ELECTRONICS: Headphones,
  BAGS: Backpack,
  CLOTHING: Shirt,
  BOTTLES: GlassWater,
  JEWELRY: Gem,
  BOOKS: BookOpen,
  OTHER: Package,
};

export const KIND_LABELS: Record<LostFoundKind, string> = { LOST: 'Lost', FOUND: 'Found' };

export function KindBadge({ kind, className = '' }: { kind: LostFoundKind; className?: string }) {
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
        kind === 'LOST' ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'
      } ${className}`}
    >
      {KIND_LABELS[kind]}
    </span>
  );
}

/** "Lost Oct 14" or "Found today" */
export function whenText(post: Pick<LostFoundPost, 'kind' | 'happenedOn'>): string {
  const d = localDate(post.happenedOn);
  const today = new Date();
  const days = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - d.getTime()) / 86_400_000);
  const when =
    days === 0
      ? 'today'
      : days === 1
        ? 'yesterday'
        : d.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            ...(d.getFullYear() !== today.getFullYear() && { year: 'numeric' }),
          });
  return `${KIND_LABELS[post.kind]} ${when}`;
}

/** A cover photo, or the category icon when there isn't one. */
export function PostPhoto({
  src,
  category,
  alt = '',
  className = '',
}: {
  src?: string | null;
  category: LostFoundCategory;
  alt?: string;
  className?: string;
}) {
  if (src) {
    return <img src={src} alt={alt} loading="lazy" className={`bg-primary-50 object-cover ${className}`} />;
  }
  const Icon = LF_CATEGORY_ICONS[category];
  return (
    <div className={`flex items-center justify-center bg-primary-50 text-whitman-blue/40 ${className}`} aria-hidden="true">
      <Icon size={40} strokeWidth={1.5} />
    </div>
  );
}

/** Small square thumbnail for list rows. */
export function PostThumb({ post }: { post: Pick<LostFoundPost, 'photoUrls' | 'category'> }) {
  const src = post.photoUrls[0];
  const Icon = LF_CATEGORY_ICONS[post.category];
  return src ? (
    <img src={src} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-control bg-primary-50 object-cover" />
  ) : (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-control bg-primary-50 text-whitman-blue" aria-hidden="true">
      <Icon size={22} />
    </div>
  );
}

/**
 * A post on the browse grid. With `preview`, renders as a plain block for the
 * live preview beside the post form.
 */
export default function LostFoundCard({ post, style, preview = false }: { post: LostFoundPost; style?: CSSProperties; preview?: boolean }) {
  const body: ReactNode = (
    <>
      <div className="relative">
        <PostPhoto src={post.photoUrls[0]} category={post.category} className="aspect-[4/3] w-full" />
        <KindBadge kind={post.kind} className="absolute left-3 top-3 shadow-sm" />
        {post.status === 'RESOLVED' && (
          <div className="absolute inset-0 flex items-center justify-center bg-whitman-navy/60 text-lg font-bold text-white">
            {post.kind === 'LOST' ? 'Found' : 'Returned'}
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-whitman-blue">
          <CalendarDays size={15} className="shrink-0" aria-hidden="true" />
          {whenText(post)}
        </p>

        <h3 className="line-clamp-2 text-[1.0625rem] font-bold leading-tight text-ink">{post.title || 'Your post'}</h3>

        {post.location && (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-soft">
            <MapPin size={15} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{post.location}</span>
          </p>
        )}

        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Details">
          <li className="rounded-full bg-whitman-cream px-2.5 py-0.5 text-xs font-semibold text-ink-soft">
            {LF_CATEGORY_LABELS[post.category]}
          </li>
        </ul>

        {/* Keeps footers lined up across a row of cards */}
        <div className="flex-1" />
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
          <div className="flex min-w-0 items-center gap-2">
            <Avatar name={post.poster.name} src={post.poster.avatarUrl} size="sm" />
            <p className="flex min-w-0 items-center gap-1 text-sm font-semibold text-ink">
              <span className="truncate">{post.poster.name}</span>
              {post.poster.isVerified && <BadgeCheck size={15} className="shrink-0 text-sky" aria-label="Verified Whitman account" />}
            </p>
          </div>
          {post.createdAt && <p className="hidden shrink-0 text-xs text-ink-soft sm:block">{formatRelative(post.createdAt)}</p>}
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
    <Link to={`/lost-found/${post.id}`} style={style} className="card-hover group flex flex-col overflow-hidden focus-visible:shadow-raised">
      {body}
    </Link>
  );
}
