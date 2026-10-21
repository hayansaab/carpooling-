import { useEffect, useMemo, useState } from 'react';
import { MapContainer, Marker, TileLayer, Tooltip, useMap, ZoomControl } from 'react-leaflet';
import L, { LatLngBoundsExpression } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Maximize2 } from 'lucide-react';
import { CampusEvent } from '../types';
import { LatLng, TILE_ATTRIBUTION, WHITMAN, tileUrl, mapsEnabled } from '../utils/mapbox';
import { useTheme } from '../hooks/useTheme';
import { CAMPUS_VENUES, isLive, milesFromCampus } from '../utils/events';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { CATEGORY_META } from './EventCard';

export type MapScope = 'campus' | 'town' | 'all';

const TOWN_MILES = 10;

const SCOPES: { key: MapScope; label: string }[] = [
  { key: 'campus', label: 'Campus' },
  { key: 'town', label: 'Walla Walla' },
  { key: 'all', label: 'Everywhere' },
];

interface EventsMapProps {
  events: CampusEvent[];
  now: Date;
  /** Pinned open: its label stays up and the map flies to it. */
  selectedId: string | null;
  /** Hovered in the list: its pin lifts. */
  hoveredId: string | null;
  onSelect: (id: string) => void;
  className?: string;
}

interface PlacedEvent {
  event: CampusEvent;
  point: LatLng;
}

/**
 * Spreads events that share a venue into a small ring so every pin can be
 * clicked. About 15 m apart, which reads as "same building" at campus zoom.
 */
function place(events: CampusEvent[]): PlacedEvent[] {
  const byVenue = new Map<string, CampusEvent[]>();
  for (const e of events) {
    if (e.venue.virtual) continue;
    const key = `${e.venue.lat.toFixed(5)},${e.venue.lng.toFixed(5)}`;
    byVenue.set(key, [...(byVenue.get(key) ?? []), e]);
  }
  const placed: PlacedEvent[] = [];
  for (const group of byVenue.values()) {
    group.forEach((event, i) => {
      if (group.length === 1) {
        placed.push({ event, point: { lat: event.venue.lat, lng: event.venue.lng } });
        return;
      }
      const angle = (i / group.length) * Math.PI * 2;
      placed.push({
        event,
        point: { lat: event.venue.lat + Math.sin(angle) * 0.00014, lng: event.venue.lng + Math.cos(angle) * 0.0002 },
      });
    });
  }
  return placed;
}

function scopePoints(scope: MapScope, placed: PlacedEvent[]): LatLng[] {
  if (scope === 'campus') return CAMPUS_VENUES;
  const pts = placed
    .filter(({ event }) => scope === 'all' || milesFromCampus(event.venue) <= TOWN_MILES)
    .map((p) => p.point);
  return [WHITMAN, ...pts];
}

/** Hidden past the "Walla Walla" frame: "Toyota Center, Kennewick". */
function farAway(placed: PlacedEvent[]): PlacedEvent[] {
  return placed.filter(({ event }) => milesFromCampus(event.venue) > TOWN_MILES);
}

export default function EventsMap(props: EventsMapProps) {
  const [scope, setScope] = useState<MapScope>('town');
  const placed = useMemo(() => place(props.events), [props.events]);
  const far = farAway(placed);

  return (
    <div className={`relative isolate overflow-hidden rounded-panel border border-line bg-muted ${props.className ?? ''}`}>
      {mapsEnabled ? (
        <LeafletEvents {...props} placed={placed} scope={scope} />
      ) : (
        <SchematicEvents {...props} placed={placed} scope={scope} />
      )}

      <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex flex-wrap items-start justify-between gap-2">
        <div
          role="group"
          aria-label="Map area"
          className="pointer-events-auto inline-flex rounded-[12px] border border-line bg-surface/95 p-1 shadow-card backdrop-blur"
        >
          {SCOPES.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setScope(s.key)}
              aria-pressed={scope === s.key}
              className={`min-h-[34px] rounded-[9px] px-3 text-sm font-semibold transition-colors duration-fast ${
                scope === s.key ? 'bg-whitman-fill text-white' : 'text-ink-soft hover:text-whitman-blue'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        {scope !== 'all' && far.length > 0 && (
          <button
            type="button"
            onClick={() => setScope('all')}
            className="pointer-events-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-line bg-surface/95 px-3 text-sm font-semibold text-whitman-blue shadow-card backdrop-blur hover:bg-sky-50"
          >
            <Maximize2 size={14} aria-hidden="true" />
            {far.length} farther out
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Leaflet (Mapbox tiles)                                               */
/* ------------------------------------------------------------------ */

function pinIcon(event: CampusEvent, live: boolean, active: boolean, dim: boolean) {
  const size = active ? 26 : 22;
  return L.divIcon({
    className: `evpin ${live ? 'is-live' : ''} ${active ? 'is-active' : ''} ${dim ? 'is-dim' : ''}`,
    html: `<span class="evpin-body" style="--c:${CATEGORY_META[event.category].color}"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    tooltipAnchor: [0, -size / 2 - 2],
  });
}

function Frame({ scope, placed }: { scope: MapScope; placed: PlacedEvent[] }) {
  const map = useMap();
  const reduced = useReducedMotion();
  const key = `${scope}:${placed.map((p) => p.event.id).join(',')}`;
  useEffect(() => {
    const pts = scopePoints(scope, placed);
    const bounds: LatLngBoundsExpression = pts.map((p) => [p.lat, p.lng] as [number, number]);
    map.fitBounds(bounds, { padding: [56, 40], maxZoom: 16, animate: !reduced });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

function FlyTo({ point }: { point: LatLng | null }) {
  const map = useMap();
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!point) return;
    const zoom = Math.max(map.getZoom(), 15);
    if (reduced) map.setView([point.lat, point.lng], zoom);
    else map.flyTo([point.lat, point.lng], zoom, { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point?.lat, point?.lng, map]);
  return null;
}

function LeafletEvents({
  placed,
  scope,
  now,
  selectedId,
  hoveredId,
  onSelect,
}: EventsMapProps & { placed: PlacedEvent[]; scope: MapScope }) {
  const { dark } = useTheme();
  const selected = placed.find((p) => p.event.id === selectedId) ?? null;
  const active = hoveredId ?? selectedId;
  return (
    <MapContainer center={[WHITMAN.lat, WHITMAN.lng]} zoom={14} scrollWheelZoom={false} zoomControl={false} className="h-full w-full">
      <ZoomControl position="bottomright" />
      <TileLayer url={tileUrl(dark)} attribution={TILE_ATTRIBUTION} tileSize={512} zoomOffset={-1} />
      <Frame scope={scope} placed={placed} />
      <FlyTo point={selected?.point ?? null} />
      {placed.map(({ event, point }) => {
        const isActive = event.id === active;
        return (
          <Marker
            key={event.id}
            position={[point.lat, point.lng]}
            icon={pinIcon(event, isLive(event, now), isActive, Boolean(active) && !isActive)}
            zIndexOffset={isActive ? 1000 : isLive(event, now) ? 500 : 0}
            title={event.title}
            alt={event.title}
            eventHandlers={{ click: () => onSelect(event.id) }}
          >
            <Tooltip
              key={`${event.id}-${isActive}`}
              direction="top"
              permanent={isActive}
              className="evpin-label"
            >
              {event.title}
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

/**
 * Without map tiles, pins are laid out on a quiet grid by their real
 * coordinates, with campus drawn as a soft block, so the "where" still reads.
 */
function SchematicEvents({
  placed,
  scope,
  now,
  selectedId,
  hoveredId,
  onSelect,
}: EventsMapProps & { placed: PlacedEvent[]; scope: MapScope }) {
  const pts = scopePoints(scope, placed);
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => p.lng);
  const pad = scope === 'campus' ? 0.0008 : 0.004;
  const minLat = Math.min(...lats) - pad;
  const maxLat = Math.max(...lats) + pad;
  const minLng = Math.min(...lngs) - pad * 1.4;
  const maxLng = Math.max(...lngs) + pad * 1.4;
  // Keep pins clear of the edges and the scope buttons.
  const project = (p: LatLng) => ({
    x: 8 + ((p.lng - minLng) / (maxLng - minLng)) * 84,
    y: 14 + (1 - (p.lat - minLat) / (maxLat - minLat)) * 78,
  });
  const inView = (p: { x: number; y: number }) => p.x >= 2 && p.x <= 98 && p.y >= 2 && p.y <= 98;
  const campusCorners = [
    project({ lat: 46.0728, lng: -118.3335 }),
    project({ lat: 46.0684, lng: -118.3262 }),
  ];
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
      {placed.map(({ event, point }) => {
        const p = project(point);
        if (!inView(p)) return null;
        const isActive = event.id === active;
        const live = isLive(event, now);
        const size = isActive ? 26 : 22;
        return (
          <button
            key={event.id}
            type="button"
            onClick={() => onSelect(event.id)}
            aria-label={event.title}
            className={`evpin group absolute -translate-x-1/2 -translate-y-1/2 ${live ? 'is-live' : ''} ${isActive ? 'is-active z-10' : ''} ${
              active && !isActive ? 'is-dim' : ''
            }`}
            style={{ left: `${p.x}%`, top: `${p.y}%`, width: size, height: size }}
          >
            <span className="evpin-body" style={{ '--c': CATEGORY_META[event.category].color } as React.CSSProperties} />
            <span
              className={`pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-surface px-2 py-1 text-xs font-bold text-whitman-blue shadow-raised ${
                isActive ? 'block' : 'hidden group-hover:block group-focus-visible:block'
              }`}
            >
              {event.title}
            </span>
          </button>
        );
      })}
      <p className="absolute bottom-2 right-3 text-xs text-ink-soft">Map preview · add a Mapbox token for streets</p>
    </div>
  );
}
