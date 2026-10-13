import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { LocateFixed, MapPin } from 'lucide-react';
import { LatLng, Place, mapsEnabled, placeAt, searchPlaces } from '../utils/mapbox';
import { Dialog, Spinner } from './ui';

const RouteMap = lazy(() => import('./RouteMap'));

interface PlaceInputProps {
  id: string;
  label: string;
  /** What's typed in the box. */
  value: string;
  /** Coordinates for `value`, once a suggestion or map point has been chosen. */
  place: LatLng | null;
  onChange: (value: string, place: LatLng | null) => void;
  placeholder?: string;
  required?: boolean;
}

/**
 * Text input with place suggestions and a locator button that opens a map
 * for dropping a pin or using the device's location. Without a Mapbox token
 * it's a plain text input.
 */
export default function PlaceInput({ id, label, value, place, onChange, placeholder, required }: PlaceInputProps) {
  const listId = useId();
  const [suggestions, setSuggestions] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [locating, setLocating] = useState(false);
  // Only search after the person types, not when a suggestion fills the box.
  const typed = useRef(false);

  useEffect(() => {
    if (!mapsEnabled || !typed.current) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(value, controller.signal)
        .then((results) => {
          setSuggestions(results);
          setActive(-1);
          setOpen(results.length > 0);
        })
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  const choose = (p: Place) => {
    typed.current = false;
    onChange(p.name, { lat: p.lat, lng: p.lng });
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      choose(suggestions[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <input
            id={id}
            type="text"
            value={value}
            onChange={(e) => {
              typed.current = true;
              onChange(e.target.value, null);
            }}
            onKeyDown={onKeyDown}
            onBlur={() => setTimeout(() => setOpen(false), 120)}
            className="input"
            placeholder={placeholder}
            required={required}
            autoComplete="off"
            role={mapsEnabled ? 'combobox' : undefined}
            aria-expanded={mapsEnabled ? open : undefined}
            aria-controls={mapsEnabled ? listId : undefined}
            aria-autocomplete={mapsEnabled ? 'list' : undefined}
            aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          />
          {open && (
            <ul
              id={listId}
              role="listbox"
              className="absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-control border border-line bg-surface py-1 shadow-raised"
            >
              {suggestions.map((s, i) => (
                <li
                  key={`${s.name}-${i}`}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(s);
                  }}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm ${
                    i === active ? 'bg-primary-50 text-whitman-blue' : 'text-ink'
                  }`}
                >
                  <MapPin size={15} className="shrink-0 text-ink-faint" aria-hidden="true" />
                  {s.name}
                </li>
              ))}
            </ul>
          )}
        </div>
        {mapsEnabled && (
          <button
            type="button"
            onClick={() => setLocating(true)}
            className={`btn-secondary btn-icon shrink-0 ${place ? 'text-sky' : ''}`}
            aria-label={`Find ${label.toLowerCase()} on a map`}
            title="Pick on a map or use your location"
          >
            <LocateFixed size={18} />
          </button>
        )}
      </div>
      {locating && (
        <LocateDialog
          title={label}
          initial={place}
          onClose={() => setLocating(false)}
          onChoose={(p) => {
            choose(p);
            setLocating(false);
          }}
        />
      )}
    </div>
  );
}

function LocateDialog({
  title,
  initial,
  onClose,
  onChoose,
}: {
  title: string;
  initial: LatLng | null;
  onClose: () => void;
  onChoose: (p: Place) => void;
}) {
  const [pin, setPin] = useState<LatLng | null>(initial);
  const [picked, setPicked] = useState<Place | null>(null);
  const [busy, setBusy] = useState<'name' | 'gps' | null>(null);
  const [error, setError] = useState('');

  const drop = async (point: LatLng) => {
    setPin(point);
    setPicked(null);
    setError('');
    setBusy('name');
    try {
      const found = await placeAt(point);
      setPicked(found ?? { ...point, name: `${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}` });
    } catch {
      setError('Couldn’t look up that spot. Try another point.');
    } finally {
      setBusy(null);
    }
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setError('Your browser doesn’t share location.');
      return;
    }
    setBusy('gps');
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => drop({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {
        setBusy(null);
        setError('Location access was blocked. Tap the map instead.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <Dialog open onClose={onClose} title={title} description="Tap the map to drop a pin, or use where you are now.">
      <button type="button" onClick={useMyLocation} disabled={busy !== null} className="btn-secondary mb-3 w-full">
        {busy === 'gps' ? <Spinner /> : <LocateFixed size={17} aria-hidden="true" />}
        Use my current location
      </button>
      <Suspense fallback={<div className="h-72 rounded-control bg-primary-50" />}>
        <RouteMap pin={pin} onPick={drop} className="h-72" />
      </Suspense>
      <p className="mt-3 min-h-[1.5rem] text-sm" aria-live="polite">
        {error ? (
          <span className="text-red-700">{error}</span>
        ) : busy === 'name' ? (
          <span className="text-ink-soft">Finding the address…</span>
        ) : picked ? (
          <span className="font-semibold text-ink">{picked.name}</span>
        ) : (
          <span className="text-ink-soft">No spot chosen yet.</span>
        )}
      </p>
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className="btn-secondary">
          Cancel
        </button>
        <button type="button" disabled={!picked || busy !== null} onClick={() => picked && onChoose(picked)} className="btn-primary">
          Use this place
        </button>
      </div>
    </Dialog>
  );
}
