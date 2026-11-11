import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, Marker, TileLayer, Tooltip, useMap, ZoomControl } from 'react-leaflet';
import L, { LatLngBoundsExpression } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowRight, ChevronLeft, ChevronRight, House, MapPin, X } from 'lucide-react';
import { HousingType, Listing } from '../types';
import { LatLng, TILE_ATTRIBUTION, WHITMAN, tileUrl, mapsEnabled } from '../utils/mapbox';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { formatDateRange, plural } from '../utils/format';
import { locationLine, Rent, TypeBadge } from './ListingCard';

const TYPE_COLORS: Record<HousingType, string> = {
  ROOM: '#0369A1',
  SUBLET: '#002855',
  ROOMMATE_WANTED: '#B45309',
};

interface HousingMapProps {
  listings: Listing[];
  /** Pinned open: its photos show and the map flies to it. */
  selectedId: string | null;
  /** Hovered in the list: its dot lifts. */
  hoveredId: string | null;
  onSelect: (id: string | null) => void;
  className?: string;
}

interface PlacedListing {
  listing: Listing;
  point: LatLng;
}

/**
 * Listings share a grid cell whenever they're in the same few blocks, so
 * spread each cell's dots into a small ring to keep every one clickable.
 */
function place(listings: Listing[]): PlacedListing[] {
  const byArea = new Map<string, Listing[]>();
  for (const l of listings) {
    if (!l.area) continue;
    const key = `${l.area.lat},${l.area.lng}`;
    byArea.set(key, [...(byArea.get(key) ?? []), l]);
  }
  const placed: PlacedListing[] = [];
  for (const group of byArea.values()) {
    group.forEach((listing, i) => {
      const { lat, lng } = listing.area!;
      if (group.length === 1) {
        placed.push({ listing, point: { lat, lng } });
        return;
      }
      const angle = (i / group.length) * Math.PI * 2;
      placed.push({ listing, point: { lat: lat + Math.sin(angle) * 0.0004, lng: lng + Math.cos(angle) * 0.00055 } });
    });
  }
  return placed;
}

export default function HousingMap(props: HousingMapProps) {
  const placed = useMemo(() => place(props.listings), [props.listings]);
  const unplaced = props.listings.length - placed.length;
  const selected = props.listings.find((l) => l.id === props.selectedId) ?? null;

  return (
    <div className={`relative isolate overflow-hidden rounded-panel border border-line bg-muted ${props.className ?? ''}`}>
      {mapsEnabled ? <LeafletHousing {...props} placed={placed} /> : <SchematicHousing {...props} placed={placed} />}

      <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex flex-wrap items-start justify-between gap-2">
        <p className="pointer-events-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-line bg-surface/95 px-3 text-sm font-semibold text-ink-soft shadow-card backdrop-blur">
          <MapPin size={14} aria-hidden="true" />
          Approximate areas
        </p>
        {unplaced > 0 && (
          <p className="pointer-events-auto inline-flex min-h-[36px] items-center rounded-full border border-line bg-surface/95 px-3 text-sm text-ink-soft shadow-card backdrop-blur">
            {plural(unplaced, 'place')} without a location
          </p>
        )}
      </div>

      {selected && <ListingPeek key={selected.id} listing={selected} onClose={() => props.onSelect(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The card that opens over the map                                     */
/* ------------------------------------------------------------------ */

function ListingPeek({ listing, onClose }: { listing: Listing; onClose: () => void }) {
  const photos = listing.photoUrls ?? [];
  const [index, setIndex] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  const go = (next: number) => {
    const i = Math.max(0, Math.min(photos.length - 1, next));
    const el = strip.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
    setIndex(i);
  };

  // Keeps the counter right when the photos are swiped instead of clicked.
  const onScroll = () => {
    const el = strip.current;
    if (el && el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  const where = locationLine(listing);

  return (
    <section
      aria-label={listing.title}
      className="absolute inset-x-3 bottom-3 z-[600] max-h-[calc(100%-4.5rem)] overflow-y-auto rounded-panel border border-line bg-surface shadow-raised animate-pop sm:left-auto sm:w-[340px]"
    >
      <div className="relative">
        {photos.length > 0 ? (
          <>
            <div
              ref={strip}
              onScroll={onScroll}
              className="flex aspect-[4/3] snap-x snap-mandatory overflow-x-auto bg-primary-50 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {photos.map((url, i) => (
                <img
                  key={url}
                  src={url}
                  alt={`${listing.title}, ${i + 1} of ${photos.length}`}
                  loading={i === 0 ? 'eager' : 'lazy'}
                  className="h-full w-full shrink-0 snap-center object-cover"
                />
              ))}
            </div>
            {photos.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => go(index - 1)}
                  disabled={index === 0}
                  aria-label="Previous photo"
                  className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-surface/90 text-ink shadow-card transition-opacity disabled:opacity-0"
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => go(index + 1)}
                  disabled={index === photos.length - 1}
                  aria-label="Next photo"
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-surface/90 text-ink shadow-card transition-opacity disabled:opacity-0"
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
                  {index + 1} / {photos.length}
                </span>
              </>
            )}
          </>
        ) : (
          <div className="flex aspect-[5/2] items-center justify-center bg-primary-50 text-sm text-ink-soft">
            <House size={18} className="mr-2" aria-hidden="true" />
            No photos yet
          </div>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-surface/90 text-ink shadow-card"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="p-4">
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <Rent listing={listing} className="text-lg font-bold text-whitman-blue" />
          <TypeBadge type={listing.type} />
        </div>
        <h3 className="line-clamp-2 font-bold leading-tight text-ink">{listing.title}</h3>
        <p className="mt-1 truncate text-sm text-ink-soft">
          {[where, formatDateRange(listing.availableFrom, listing.availableTo)].filter(Boolean).join(' · ')}
        </p>
        <Link to={`/housing/${listing.id}`} className="btn-primary mt-3 w-full">
          View full listing
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Leaflet (Mapbox tiles)                                               */
/* ------------------------------------------------------------------ */

function dotIcon(listing: Listing, active: boolean, dim: boolean) {
  const size = active ? 26 : 22;
  return L.divIcon({
    className: `evpin ${active ? 'is-active' : ''} ${dim ? 'is-dim' : ''}`,
    html: `<span class="evpin-body" style="--c:${TYPE_COLORS[listing.type]}"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    tooltipAnchor: [0, -size / 2 - 2],
  });
}

function Frame({ placed }: { placed: PlacedListing[] }) {
  const map = useMap();
  const reduced = useReducedMotion();
  const key = placed.map((p) => p.listing.id).join(',');
  useEffect(() => {
    const bounds: LatLngBoundsExpression = [WHITMAN, ...placed.map((p) => p.point)].map(
      (p) => [p.lat, p.lng] as [number, number]
    );
    map.fitBounds(bounds, { padding: [56, 40], maxZoom: 15, animate: !reduced });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

function FlyTo({ point }: { point: LatLng | null }) {
  const map = useMap();
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!point) return;
    // Nudged up so the dot isn't hidden under the photo card.
    const zoom = Math.max(map.getZoom(), 15);
    const target = map.unproject(map.project([point.lat, point.lng], zoom).add([0, 120]), zoom);
    if (reduced) map.setView(target, zoom);
    else map.flyTo(target, zoom, { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point?.lat, point?.lng, map]);
  return null;
}

function LeafletHousing({ placed, selectedId, hoveredId, onSelect }: HousingMapProps & { placed: PlacedListing[] }) {
  const { dark } = useTheme();
  const selected = placed.find((p) => p.listing.id === selectedId) ?? null;
  const active = hoveredId ?? selectedId;
  return (
    <MapContainer center={[WHITMAN.lat, WHITMAN.lng]} zoom={14} scrollWheelZoom={false} zoomControl={false} className="h-full w-full">
      <ZoomControl position="bottomleft" />
      <TileLayer url={tileUrl(dark)} attribution={TILE_ATTRIBUTION} tileSize={512} zoomOffset={-1} />
      <Frame placed={placed} />
      <FlyTo point={selected?.point ?? null} />
      {placed.map(({ listing, point }) => {
        const isActive = listing.id === active;
        return (
          <Marker
            key={listing.id}
            position={[point.lat, point.lng]}
            icon={dotIcon(listing, isActive, Boolean(active) && !isActive)}
            zIndexOffset={isActive ? 1000 : 0}
            title={listing.title}
            alt={listing.title}
            eventHandlers={{ click: () => onSelect(listing.id) }}
          >
            <Tooltip direction="top" className="evpin-label">
              ${listing.rentMonthly.toLocaleString('en-US')}/mo
            </Tooltip>
          </Marker>
        );
      })}
    </MapContainer>
  );
}

/* ------------------------------------------------------------------ */
/* Schematic (no Mapbox token)                                          */
/* ------------------------------------------------------------------ */

function SchematicHousing({ placed, selectedId, hoveredId, onSelect }: HousingMapProps & { placed: PlacedListing[] }) {
  const pts = [WHITMAN, ...placed.map((p) => p.point)];
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => p.lng);
  const pad = 0.004;
  const minLat = Math.min(...lats) - pad;
  const maxLat = Math.max(...lats) + pad;
  const minLng = Math.min(...lngs) - pad * 1.4;
  const maxLng = Math.max(...lngs) + pad * 1.4;
  const project = (p: LatLng) => ({
    x: 8 + ((p.lng - minLng) / (maxLng - minLng)) * 84,
    y: 14 + (1 - (p.lat - minLat) / (maxLat - minLat)) * 78,
  });
  const campusCorners = [project({ lat: 46.0728, lng: -118.3335 }), project({ lat: 46.0684, lng: -118.3262 })];
  const active = hoveredId ?? selectedId;

  return (
    <div
      className="relative h-full w-full"
      style={{
        backgroundImage:
          'linear-gradient(rgb(var(--c-line)) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--c-line)) 1px, transparent 1px)',
        backgroundSize: '32px 32px',
      }}
    >
      <div
        aria-hidden="true"
        className="absolute rounded-[18px] border border-[#C9D8C4] bg-[#E3EEDD] dark:border-[#2E4A34] dark:bg-[#1A2C21]"
        style={{
          left: `${campusCorners[0].x}%`,
          top: `${campusCorners[0].y}%`,
          width: `${Math.max(campusCorners[1].x - campusCorners[0].x, 2)}%`,
          height: `${Math.max(campusCorners[1].y - campusCorners[0].y, 2)}%`,
        }}
      >
        <span className="absolute bottom-1.5 left-2 text-xs font-bold uppercase tracking-[0.08em] text-[#5C7A52] dark:text-[#8FB58A]">
          Whitman
        </span>
      </div>
      {placed.map(({ listing, point }) => {
        const p = project(point);
        const isActive = listing.id === active;
        const size = isActive ? 26 : 22;
        return (
          <button
            key={listing.id}
            type="button"
            onClick={() => onSelect(listing.id)}
            aria-label={listing.title}
            className={`evpin group absolute -translate-x-1/2 -translate-y-1/2 ${isActive ? 'is-active z-10' : ''} ${
              active && !isActive ? 'is-dim' : ''
            }`}
            style={{ left: `${p.x}%`, top: `${p.y}%`, width: size, height: size }}
          >
            <span className="evpin-body" style={{ '--c': TYPE_COLORS[listing.type] } as React.CSSProperties} />
            <span className="pointer-events-none absolute bottom-full left-1/2 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-surface px-2 py-1 text-xs font-bold text-whitman-blue shadow-raised group-hover:block group-focus-visible:block">
              ${listing.rentMonthly.toLocaleString('en-US')}/mo
            </span>
          </button>
        );
      })}
      <p className="absolute bottom-2 right-3 text-xs text-ink-soft">Map preview · add a Mapbox token for streets</p>
    </div>
  );
}
