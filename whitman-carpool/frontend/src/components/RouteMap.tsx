import { useEffect } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { LatLngBoundsExpression } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LatLng, TILE_ATTRIBUTION, WHITMAN, tileUrl } from '../utils/mapbox';
import { useTheme } from '../hooks/useTheme';

interface MapStop extends LatLng {
  name: string;
  /** Dimmed when the driver hasn't chosen to stop there. */
  muted?: boolean;
}

interface RouteMapProps {
  /** [lng, lat] pairs. */
  route?: [number, number][] | null;
  origin?: LatLng | null;
  destination?: LatLng | null;
  stops?: MapStop[];
  /** A single dropped pin, for the place picker. */
  pin?: LatLng | null;
  onPick?: (point: LatLng) => void;
  className?: string;
}

const BLUE = '#255FC4';
const NAVY = '#002855';
const GOLD = '#B5A36A';

/** Keeps the view framed on whatever is drawn. */
function FitBounds({ points }: { points: LatLng[] }) {
  const map = useMap();
  const key = points.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join(';');
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], Math.max(map.getZoom(), 12));
      return;
    }
    const bounds: LatLngBoundsExpression = points.map((p) => [p.lat, p.lng] as [number, number]);
    map.fitBounds(bounds, { padding: [28, 28] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

/**
 * Leaflet only measures its container on window resize, so a map mounted inside
 * a panel that is still opening or laying out stays clipped to its first size.
 */
function TrackSize() {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

function ClickToPick({ onPick }: { onPick: (point: LatLng) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

export default function RouteMap({ route, origin, destination, stops = [], pin, onPick, className = '' }: RouteMapProps) {
  const { dark } = useTheme();
  const line = route?.map(([lng, lat]) => [lat, lng] as [number, number]) ?? [];
  const framed: LatLng[] = route?.length
    ? route.map(([lng, lat]) => ({ lat, lng }))
    : [origin, destination, pin].filter((p): p is LatLng => Boolean(p));

  return (
    <div className={`relative isolate overflow-hidden rounded-control border border-line ${className}`}>
      <MapContainer
        center={[WHITMAN.lat, WHITMAN.lng]}
        zoom={9}
        scrollWheelZoom={false}
        className={`h-full w-full ${onPick ? 'cursor-crosshair' : ''}`}
      >
        <TileLayer url={tileUrl(dark)} attribution={TILE_ATTRIBUTION} tileSize={512} zoomOffset={-1} />
        <TrackSize />
        <FitBounds points={framed} />
        {onPick && <ClickToPick onPick={onPick} />}
        {line.length > 1 && (
          <>
            <Polyline positions={line} pathOptions={{ color: '#FFFFFF', weight: 8, opacity: 0.9 }} />
            <Polyline positions={line} pathOptions={{ color: BLUE, weight: 5 }} />
          </>
        )}
        {stops.map((stop) => (
          <CircleMarker
            key={stop.name}
            center={[stop.lat, stop.lng]}
            radius={6}
            pathOptions={{
              color: NAVY,
              weight: 2,
              fillColor: stop.muted ? '#FFFFFF' : GOLD,
              fillOpacity: 1,
              opacity: stop.muted ? 0.5 : 1,
            }}
          >
            <Tooltip>{stop.name}</Tooltip>
          </CircleMarker>
        ))}
        {origin && (
          <CircleMarker center={[origin.lat, origin.lng]} radius={7} pathOptions={{ color: BLUE, weight: 3, fillColor: '#FFFFFF', fillOpacity: 1 }}>
            <Tooltip>Start</Tooltip>
          </CircleMarker>
        )}
        {destination && (
          <CircleMarker center={[destination.lat, destination.lng]} radius={8} pathOptions={{ color: NAVY, weight: 3, fillColor: GOLD, fillOpacity: 1 }}>
            <Tooltip>Destination</Tooltip>
          </CircleMarker>
        )}
        {pin && (
          <CircleMarker center={[pin.lat, pin.lng]} radius={9} pathOptions={{ color: NAVY, weight: 3, fillColor: GOLD, fillOpacity: 1 }} />
        )}
      </MapContainer>
    </div>
  );
}
