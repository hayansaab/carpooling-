import { lazy, Suspense, useState } from 'react';
import { Building2, Car, MapPin, Navigation, Video } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CampusEvent, EventCategory, EventVenue } from '../types';
import { eventsApi } from '../data/events';
import { LatLng, mapsEnabled, milesBetween, placeAt } from '../utils/mapbox';
import { CAMPUS_VENUES, distanceLabel, isoDay, looksOnCampus, needsRide, virtualVenue } from '../utils/events';
import { latestPostDate, TOO_FAR_AHEAD } from '../utils/format';
import { deviceTimeZone, zoneLongName, zoneShortName } from '../utils/timezone';
import PlaceInput from './PlaceInput';
import { CATEGORY_META, EVENT_CATEGORIES } from './EventCard';
import { Alert, MoneyInput, Spinner } from './ui';

const RouteMap = lazy(() => import('./RouteMap'));

/** Downtown Walla Walla, used for off-campus places typed without a map. */
const DOWNTOWN: LatLng = { lat: 46.0656, lng: -118.343 };

type Where = 'campus' | 'off' | 'online';

/**
 * "Post an event", shown in the Events side panel. The location picker is
 * campus-first: one tap on a common building, or switch to off campus and
 * search, or drop a pin on the map. Online events skip the map and take a
 * join link instead.
 */
export default function PostEventForm({
  onPosted,
  onCancel,
}: {
  onPosted: (event: CampusEvent) => void;
  // Shows a Cancel button that hands the reset back to the parent
  onCancel?: () => void;
}) {
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<EventCategory>('SOCIAL');
  const [date, setDate] = useState(isoDay(new Date()));
  const [start, setStart] = useState('19:00');
  const [end, setEnd] = useState('21:00');
  const [where, setWhere] = useState<Where>('campus');
  const [campusVenue, setCampusVenue] = useState<EventVenue | null>(null);
  const [room, setRoom] = useState('');
  const [offName, setOffName] = useState('');
  const [offPlace, setOffPlace] = useState<LatLng | null>(null);
  const [pinLookup, setPinLookup] = useState(false);
  const [platform, setPlatform] = useState('');
  const [link, setLink] = useState('');
  const [hostName, setHostName] = useState('');
  const [capacity, setCapacity] = useState('');
  const [cost, setCost] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const today = isoDay(new Date());
  const pin: LatLng | null = where === 'campus' ? campusVenue : where === 'off' ? offPlace : null;

  /** A map tap on campus picks the nearest building; off campus it names the spot. */
  const pickOnMap = async (point: LatLng) => {
    if (where === 'campus' || looksOnCampus(point)) {
      const nearest = [...CAMPUS_VENUES].sort((a, b) => milesBetween(a, point) - milesBetween(b, point))[0];
      if (milesBetween(nearest, point) < 0.05) {
        setWhere('campus');
        setCampusVenue(nearest);
        return;
      }
      setWhere('campus');
      setCampusVenue({ name: 'Spot on campus', lat: point.lat, lng: point.lng, onCampus: true });
      return;
    }
    setOffPlace(point);
    setPinLookup(true);
    try {
      const found = await placeAt(point);
      setOffName(found?.name ?? 'Dropped pin');
    } catch {
      setOffName('Dropped pin');
    } finally {
      setPinLookup(false);
    }
  };

  const reset = () => {
    setTitle('');
    setCampusVenue(null);
    setRoom('');
    setOffName('');
    setOffPlace(null);
    setPlatform('');
    setLink('');
    setCapacity('');
    setCost('');
    setDescription('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !user) return;
    setError('');
    setNotice('');

    const startsAt = new Date(`${date}T${start}`);
    let endsAt = new Date(`${date}T${end}`);
    // An end time earlier than the start means it runs past midnight.
    if (endsAt <= startsAt) endsAt = new Date(endsAt.getTime() + 24 * 3_600_000);

    if (title.trim().length < 3) return setError('Give the event a name.');
    if (endsAt.getTime() < Date.now()) return setError('That time has already passed.');
    if (date > latestPostDate()) return setError(TOO_FAR_AHEAD);

    let venue: EventVenue;
    if (where === 'campus') {
      if (!campusVenue) return setError('Choose where on campus, or tap the map.');
      venue = { ...campusVenue, room: room.trim() || null };
    } else if (where === 'online') {
      let url = link.trim();
      if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
      if (url) {
        try {
          new URL(url);
        } catch {
          return setError('That join link doesn’t look right. Paste the full link, or leave it blank.');
        }
      }
      venue = virtualVenue(platform.trim(), url || null);
    } else {
      if (!offName.trim()) return setError('Say where it is.');
      if (mapsEnabled && !offPlace) return setError('Pick a suggestion or drop a pin so people can find it.');
      const point = offPlace ?? DOWNTOWN;
      venue = {
        name: offName.split(',')[0].trim(),
        address: offName.includes(',') ? offName : null,
        room: room.trim() || null,
        lat: point.lat,
        lng: point.lng,
        onCampus: looksOnCampus(point),
      };
    }

    const cap = capacity.trim() ? Number(capacity) : null;
    if (cap !== null && (!Number.isInteger(cap) || cap < 1)) return setError('Capacity should be a whole number, or leave it blank.');
    const dollars = cost.trim() ? Number(cost) : null;
    if (dollars !== null && (!Number.isFinite(dollars) || dollars < 0)) return setError('Enter a price like 5, or leave it blank for free.');

    setSubmitting(true);
    try {
      const { event } = await eventsApi.createEvent(
        {
          title: title.trim(),
          description: description.trim(),
          category,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          venue,
          hostName: hostName.trim() || undefined,
          capacity: cap,
          cost: dollars,
        },
        { id: user.id, name: user.name, avatarUrl: user.avatarUrl }
      );
      reset();
      setNotice('Posted. It’s on the map now, and you’re marked as going.');
      onPosted(event);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t post the event.');
    } finally {
      setSubmitting(false);
    }
  };

  const chip = (active: boolean) =>
    `inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors duration-fast ${
      active
        ? 'bg-whitman-fill text-white shadow-sm'
        : 'border border-line bg-surface text-ink-soft hover:border-whitman-blue hover:text-whitman-blue'
    }`;

  const previewVenue: EventVenue | null =
    where === 'online'
      ? null
      : where === 'campus'
        ? campusVenue
        : offPlace
          ? { name: offName, lat: offPlace.lat, lng: offPlace.lng, onCampus: looksOnCampus(offPlace) }
          : null;
  const farOff = previewVenue ? needsRide(previewVenue) : false;

  return (
    <form onSubmit={handleSubmit} className="card space-y-5 p-5" aria-busy={submitting} noValidate>
      {notice && (
        <Alert tone="success" onDismiss={() => setNotice('')}>
          {notice}
        </Alert>
      )}
      {error && <Alert onDismiss={() => setError('')}>{error}</Alert>}

      <div>
        <label className="label" htmlFor="ev-title">
          What’s happening?
        </label>
        <input
          id="ev-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="input"
          placeholder="Open mic, pickup soccer, study break…"
          maxLength={80}
          required
        />
      </div>

      <fieldset>
        <legend className="label">Kind of event</legend>
        <div className="flex flex-wrap gap-2">
          {EVENT_CATEGORIES.map((c) => {
            const { label, icon: Icon } = CATEGORY_META[c];
            return (
              <button key={c} type="button" onClick={() => setCategory(c)} aria-pressed={category === c} className={chip(category === c)}>
                <Icon size={15} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label className="label" htmlFor="ev-date">
            Date
          </label>
          <input id="ev-date" type="date" value={date} min={today} max={latestPostDate()} onChange={(e) => setDate(e.target.value)} className="input" required />
        </div>
        <div>
          <label className="label" htmlFor="ev-start">
            Starts <span className="font-normal text-ink-soft">({zoneShortName(deviceTimeZone())})</span>
          </label>
          <input id="ev-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} className="input" required />
        </div>
        <div>
          <label className="label" htmlFor="ev-end">
            Ends <span className="font-normal text-ink-soft">({zoneShortName(deviceTimeZone())})</span>
          </label>
          <input id="ev-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} className="input" required />
        </div>
        <p className="hint col-span-2">
          Times are in {zoneLongName(deviceTimeZone())}, this device’s time zone. People elsewhere see them in their own.
        </p>
      </div>

      <fieldset className="space-y-3">
        <legend className="label">Where</legend>
        <div role="group" aria-label="On or off campus" className="grid grid-cols-3 rounded-[12px] border border-line bg-surface p-1">
          {(
            [
              ['campus', 'On campus', Building2],
              ['off', 'Off campus', Navigation],
              ['online', 'Online', Video],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setWhere(key)}
              aria-pressed={where === key}
              className={`flex min-h-[38px] items-center justify-center gap-2 rounded-[9px] text-sm font-semibold transition-colors duration-fast ${
                where === key ? 'bg-whitman-fill text-white' : 'text-ink-soft hover:text-whitman-blue'
              }`}
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {where === 'online' ? (
          <div className="space-y-3">
            <div>
              <label className="label" htmlFor="ev-platform">
                Platform <span className="font-normal text-ink-soft">(optional)</span>
              </label>
              <input id="ev-platform" value={platform} onChange={(e) => setPlatform(e.target.value)} className="input" placeholder="Zoom, Google Meet, Twitch…" maxLength={40} />
            </div>
            <div>
              <label className="label" htmlFor="ev-link">
                Join link <span className="font-normal text-ink-soft">(optional)</span>
              </label>
              <input id="ev-link" type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} className="input" placeholder="https://zoom.us/j/…" />
              <p className="hint">Anyone signed in can see it. Leave it blank to share it another way.</p>
            </div>
          </div>
        ) : where === 'campus' ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Campus building">
            {CAMPUS_VENUES.map((v) => (
              <button
                key={v.name}
                type="button"
                onClick={() => setCampusVenue(v)}
                aria-pressed={campusVenue?.name === v.name}
                className={chip(campusVenue?.name === v.name)}
              >
                {v.name}
              </button>
            ))}
            {campusVenue?.name === 'Spot on campus' && (
              <span className={chip(true)}>
                <MapPin size={14} aria-hidden="true" />
                Pin on the map
              </span>
            )}
          </div>
        ) : (
          <PlaceInput
            id="ev-place"
            label="Place or address"
            value={offName}
            place={offPlace}
            onChange={(value, p) => {
              setOffName(value);
              setOffPlace(p);
            }}
            placeholder="Bennington Lake, 18 E Main St…"
          />
        )}

        {mapsEnabled && where !== 'online' && (
          <div>
            <Suspense fallback={<div className="h-48 rounded-control bg-primary-50" />}>
              <RouteMap pin={pin} onPick={pickOnMap} className="h-48" />
            </Suspense>
            <p className="hint" aria-live="polite">
              {pinLookup ? 'Finding that spot…' : 'Tap the map to drop the pin exactly.'}
            </p>
          </div>
        )}

        {previewVenue && (
          <p className="flex items-center gap-2 rounded-control bg-whitman-cream px-3 py-2 text-sm text-ink" aria-live="polite">
            {farOff ? <Car size={16} className="shrink-0 text-sky" aria-hidden="true" /> : <MapPin size={16} className="shrink-0 text-sky" aria-hidden="true" />}
            <span>
              <span className="font-semibold">{distanceLabel(previewVenue)}</span>
              {farOff ? ' · people will see a “Get a ride” button.' : ''}
            </span>
          </p>
        )}

        {where !== 'online' && (
          <div>
            <label className="label" htmlFor="ev-room">
              Room or spot <span className="font-normal text-ink-soft">(optional)</span>
            </label>
            <input id="ev-room" value={room} onChange={(e) => setRoom(e.target.value)} className="input" placeholder="Room 130, north lawn, by the fountain" />
          </div>
        )}
      </fieldset>

      <div>
        <label className="label" htmlFor="ev-desc">
          Details
        </label>
        <textarea
          id="ev-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="input min-h-[96px] resize-y"
          placeholder="What to bring, who it’s for, how to find you"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="ev-cap">
            Capacity <span className="font-normal text-ink-soft">(optional)</span>
          </label>
          <input id="ev-cap" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} className="input" placeholder="No limit" />
        </div>
        <div>
          <label className="label" htmlFor="ev-cost">
            Cost <span className="font-normal text-ink-soft">(optional)</span>
          </label>
          <MoneyInput id="ev-cost" value={cost} onChange={setCost} placeholder="Free" />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="ev-host">
          Hosting for a club? <span className="font-normal text-ink-soft">(optional)</span>
        </label>
        <input id="ev-host" value={hostName} onChange={(e) => setHostName(e.target.value)} className="input" placeholder={`Leave blank to post as ${user?.name.split(' ')[0] ?? 'you'}`} />
      </div>

      <div className="flex gap-3">
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={submitting} className="btn-secondary flex-1">
            Cancel
          </button>
        )}
        <button type="submit" disabled={submitting} className="btn-primary flex-1" data-loading={submitting || undefined}>
          {submitting && <Spinner />}
          {submitting ? 'Posting…' : 'Post event'}
        </button>
      </div>
    </form>
  );
}
