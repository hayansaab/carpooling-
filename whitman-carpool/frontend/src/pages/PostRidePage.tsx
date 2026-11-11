import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Leaf, Route as RouteIcon } from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { RideRequest } from '../types';
import { formatShortDate, formatTime, latestPostDate, plural } from '../utils/format';
import { timeZoneOptions, userTimeZone, zoneLongName, zoneShortName } from '../utils/timezone';
import {
  LatLng,
  Place,
  Route,
  TownStop,
  WHITMAN,
  bestRoute,
  locateOnRoute,
  mapsEnabled,
  milesBetween,
  searchPlaces,
  townsAlongRoute,
} from '../utils/mapbox';
import { formatMoney, parseMoney, proportionalPrice } from '../utils/pricing';
import PlaceInput from '../components/PlaceInput';
import largeTowns from '../data/largeTowns.json';
import { Alert, Dialog, MoneyInput, PageHeader, RouteLine, SeatStepper, Spinner, seatCountError } from '../components/ui';

const RouteMap = lazy(() => import('../components/RouteMap'));

// US cities and towns with 30,000+ people (Census 2024 estimates), as "Name, ST".
const LARGE_TOWNS = new Set(largeTowns);

type RouteStatus = 'idle' | 'loading' | 'ready' | 'error';

// How close the driver's start or end must be to count as the requested place,
// and how close the requested place must be to the road to count as a stop.
const SAME_PLACE_MILES = 15;
const ON_ROUTE_MILES = 10;

/** How one end of the request (pickup or drop-off) fits the ride being posted. */
type EndMatch =
  // The ride starts (for the pickup) or ends (for the drop-off) there.
  | { kind: 'endpoint' }
  | { kind: 'stop'; stop: TownStop }
  | { kind: 'off-route' }
  // No map data, and the driver typed a different place.
  | { kind: 'unchecked' };

/** How the ride being posted serves the request it's offered for. */
interface RequestMatch {
  pickup: EndMatch | null;
  dropoff: EndMatch | null;
  // Both ends are stops, but the drop-off comes first.
  backwards: boolean;
}

/**
 * Checks a requested place against the end of the ride it should match:
 * the same place, or a stop on the route between the ride's ends.
 */
function matchEnd(
  wanted: { name: string; place: Place | null },
  end: { name: string; place: LatLng | null },
  route: Route | null,
  routeStatus: RouteStatus,
): EndMatch | null {
  if (!wanted.place) {
    // Without coordinates, the best check is the name itself.
    if (samePlaceName(end.name, wanted.name)) return { kind: 'endpoint' };
    return end.name.trim() && (!mapsEnabled || end.place) ? { kind: 'unchecked' } : null;
  }
  if (!end.place) return null;
  if (milesBetween(end.place, wanted.place) <= SAME_PLACE_MILES) return { kind: 'endpoint' };
  if (!route) return routeStatus === 'error' ? { kind: 'off-route' } : null;
  const { milesOffRoute, milesFromOrigin } = locateOnRoute(wanted.place, route);
  if (milesOffRoute > ON_ROUTE_MILES || milesFromOrigin < 1 || milesFromOrigin > route.miles - 1) return { kind: 'off-route' };
  return { kind: 'stop', stop: { ...wanted.place, milesFromOrigin: Math.round(milesFromOrigin) } };
}

const fitsRide = (m: EndMatch | null) => m?.kind === 'endpoint' || m?.kind === 'stop';
const needsWarning = (m: EndMatch | null) => m?.kind === 'off-route' || m?.kind === 'unchecked';

interface PostRidePageProps {
  // When rendered in Home's side panel
  embedded?: boolean;
  // The ride request this ride is being offered for
  forRequest?: RideRequest | null;
  // Shows a Cancel button that hands the reset back to the parent
  onCancel?: () => void;
}

function samePlaceName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export default function PostRidePage({ embedded = false, forRequest, onCancel }: PostRidePageProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const topRef = useRef<HTMLDivElement>(null);
  const today = new Date().toISOString().split('T')[0];

  // Offering a ride for a request starts from the requester's trip.
  const request = forRequest ?? (location.state as { request?: RideRequest } | null)?.request ?? null;
  const requestDate = request?.preferredDate.slice(0, 10) ?? '';
  const startsAtWhitman = !request || samePlaceName(request.origin, WHITMAN.name);
  // You can't offer a ride on your own request; the API refuses it too.
  const ownRequest = Boolean(request && user && request.requesterId === user.id);
  // Set when the ride posted but the offer to the requester failed, so the form isn't submitted twice
  const [postedRideId, setPostedRideId] = useState<string | null>(null);

  const [origin, setOrigin] = useState(request?.origin ?? WHITMAN.name);
  const [originPlace, setOriginPlace] = useState<LatLng | null>(startsAtWhitman ? WHITMAN : null);
  const [destination, setDestination] = useState(request?.destination ?? '');
  const [destinationPlace, setDestinationPlace] = useState<LatLng | null>(null);
  const [departureDate, setDepartureDate] = useState(requestDate >= today ? requestDate : '');
  const [departureTime, setDepartureTime] = useState('');
  // The zone the departure time is in; starts at the driver's own
  const [timeZone, setTimeZone] = useState(() => userTimeZone(user));
  const [pickingZone, setPickingZone] = useState(false);
  const [seats, setSeats] = useState('3');
  const [contributionAmount, setContributionAmount] = useState('');
  const [minContribution, setMinContribution] = useState('');
  const [notes, setNotes] = useState('');

  // Best route and the towns it passes through
  const [route, setRoute] = useState<Route | null>(null);
  const [routeStatus, setRouteStatus] = useState<RouteStatus>('idle');
  const [showRoute, setShowRoute] = useState(true);
  const [towns, setTowns] = useState<TownStop[]>([]);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [priceOverrides, setPriceOverrides] = useState<Record<string, string>>({});
  const routeRequest = useRef(0);

  // Where the requester is leaving from and headed, looked up once so the driver's route can be checked against them.
  const [requestFrom, setRequestFrom] = useState<Place | null>(request && startsAtWhitman && mapsEnabled ? WHITMAN : null);
  const [requestTo, setRequestTo] = useState<Place | null>(null);
  const [confirmOffRoute, setConfirmOffRoute] = useState(false);
  const typedRef = useRef({ origin, destination });
  typedRef.current = { origin, destination };

  useEffect(() => {
    if (!request || !mapsEnabled) return;
    let cancelled = false;
    const topMatch = (text: string) =>
      searchPlaces(text)
        .then((r) => r[0] ?? null)
        .catch(() => null);
    (async () => {
      const [to, from] = await Promise.all([
        topMatch(request.destination),
        startsAtWhitman ? WHITMAN : topMatch(request.origin),
      ]);
      if (cancelled) return;
      setRequestTo(to);
      setRequestFrom(from);
      // Map the prefilled places, unless the driver has already typed something else.
      if (to && samePlaceName(typedRef.current.destination, request.destination)) setDestinationPlace((p) => p ?? to);
      if (from && samePlaceName(typedRef.current.origin, request.origin)) setOriginPlace((p) => p ?? from);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.id]);

  useEffect(() => {
    setRoute(null);
    setTowns([]);
    setSkipped(new Set());
    setPriceOverrides({});
    if (!mapsEnabled || !originPlace || !destinationPlace) {
      setRouteStatus('idle');
      return;
    }
    const request = ++routeRequest.current;
    setRouteStatus('loading');
    (async () => {
      try {
        const found = await bestRoute(originPlace, destinationPlace);
        if (request !== routeRequest.current) return;
        if (!found) {
          setRouteStatus('error');
          return;
        }
        setRoute(found);
        setRouteStatus('ready');
        const stops = await townsAlongRoute(found).catch(() => []);
        if (request !== routeRequest.current) return;
        setTowns(stops);
        // Start with only the bigger towns ticked; the driver can add the rest.
        setSkipped(new Set(stops.filter((t) => !LARGE_TOWNS.has(t.name)).map((t) => t.name)));
      } catch {
        if (request === routeRequest.current) setRouteStatus('error');
      }
    })();
  }, [originPlace, destinationPlace]);

  // A typed place that wasn't picked from suggestions: use the top match.
  const resolveTyped = async () => {
    setRouteStatus('loading');
    try {
      const [o, d] = await Promise.all([
        originPlace ?? searchPlaces(origin).then((r) => r[0] ?? null),
        destinationPlace ?? searchPlaces(destination).then((r) => r[0] ?? null),
      ]);
      if (!o || !d) {
        setRouteStatus('error');
        return;
      }
      setOriginPlace(o);
      setDestinationPlace(d);
    } catch {
      setRouteStatus('error');
    }
  };

  const requestMatch = useMemo((): RequestMatch | null => {
    if (!request) return null;
    const pickup = matchEnd({ name: request.origin, place: requestFrom }, { name: origin, place: originPlace }, route, routeStatus);
    const dropoff = matchEnd(
      { name: request.destination, place: requestTo },
      { name: destination, place: destinationPlace },
      route,
      routeStatus,
    );
    const backwards =
      pickup?.kind === 'stop' && dropoff?.kind === 'stop' && pickup.stop.milesFromOrigin >= dropoff.stop.milesFromOrigin;
    return { pickup, dropoff, backwards };
  }, [request, requestFrom, requestTo, origin, originPlace, destination, destinationPlace, route, routeStatus]);

  // A requested place as a stop: a town already found along the route, or added to the list.
  const asStop = (m: EndMatch | null) =>
    m?.kind === 'stop' ? towns.find((t) => t.name === m.stop.name || milesBetween(t, m.stop) <= 3) ?? m.stop : null;
  const pickupStop = requestMatch?.backwards ? null : asStop(requestMatch?.pickup ?? null);
  const dropoffStop = requestMatch?.backwards ? null : asStop(requestMatch?.dropoff ?? null);
  const addedStops = [pickupStop, dropoffStop].filter((s): s is TownStop => s != null && !towns.includes(s));
  const stopList =
    addedStops.length > 0 ? [...towns, ...addedStops].sort((a, b) => a.milesFromOrigin - b.milesFromOrigin) : towns;
  const isRequestedStop = (name: string) => name === pickupStop?.name || name === dropoffStop?.name;
  const isSkipped = (name: string) => skipped.has(name) && !isRequestedStop(name);
  const servesRequest =
    !!requestMatch && fitsRide(requestMatch.pickup) && fitsRide(requestMatch.dropoff) && !requestMatch.backwards;

  const backToRequestedOrigin = () => {
    if (!request) return;
    setOrigin(request.origin);
    setOriginPlace(requestFrom);
  };

  const backToRequested = () => {
    if (!request) return;
    setDestination(request.destination);
    setDestinationPlace(requestTo);
  };

  // What keeps this ride from filling the request, if anything.
  const requestProblem = !request || !requestMatch
    ? null
    : requestMatch.backwards
      ? {
          title: 'Your route goes the wrong way',
          detail: `${request.requester.name} wants to go from ${request.origin} to ${request.destination}, but your route reaches ${request.destination} first.`,
          fix: null,
        }
      : needsWarning(requestMatch.pickup)
        ? {
            title:
              requestMatch.pickup?.kind === 'off-route'
                ? `${request.origin} isn’t on your way`
                : `Make sure you pass through ${request.origin}`,
            detail:
              requestMatch.pickup?.kind === 'off-route'
                ? `${request.requester.name} is leaving from ${request.origin}, and the best route from ${origin || 'your start'} doesn’t pass through it.`
                : `${request.requester.name} is leaving from ${request.origin}, and it can’t be checked against your route.`,
            fix: { label: `Leave from ${request.origin}`, run: backToRequestedOrigin },
          }
        : needsWarning(requestMatch.dropoff)
          ? {
              title:
                requestMatch.dropoff?.kind === 'off-route'
                  ? `${request.destination} isn’t on your way`
                  : `Make sure you pass through ${request.destination}`,
              detail:
                requestMatch.dropoff?.kind === 'off-route'
                  ? `${request.requester.name} asked for a ride to ${request.destination}, and the best route to ${destination || 'your destination'} doesn’t pass through it.`
                  : `${request.requester.name} asked for a ride to ${request.destination}, and it can’t be checked against your route.`,
              fix: { label: `Go to ${request.destination}`, run: backToRequested },
            }
          : null;

  const seatError = seatCountError(seats);
  // The driver enters the whole trip's cost; each passenger's share assumes
  // every seat is filled.
  const tripCost = parseMoney(contributionAmount);
  const full =
    tripCost != null && !Number.isNaN(tripCost) && !seatError
      ? Math.round((tripCost / Number(seats.trim())) * 100) / 100
      : tripCost;
  const minimum = parseMoney(minContribution);
  const routeMiles = route ? Math.round(route.miles) : 0;
  const chosenTowns = stopList.filter((t) => !isSkipped(t.name));

  // Each chosen stop's contribution from the start: the driver's number, or a
  // share of the full contribution by distance.
  const stopPrices = chosenTowns.map((town) => {
    const typed = priceOverrides[town.name];
    const override = typed === undefined ? null : parseMoney(typed);
    const suggested = full != null && !Number.isNaN(full) ? proportionalPrice(full, town.milesFromOrigin, routeMiles) : null;
    return { town, override, suggested, price: override ?? suggested };
  });

  const pricingErrors: string[] = [];
  if (Number.isNaN(full)) pricingErrors.push('Enter the trip cost as a dollar amount, like 300.');
  if (Number.isNaN(minimum)) pricingErrors.push('Enter the minimum as a dollar amount, like 5.');
  if (full != null && minimum != null && minimum > full) pricingErrors.push('The minimum can’t be more than the full trip.');
  let lastPrice = 0;
  stopPrices.forEach(({ town, override, price }) => {
    if (Number.isNaN(override)) pricingErrors.push(`Enter ${town.name}’s price as a dollar amount.`);
    else if (price != null && full != null && price > full) pricingErrors.push(`${town.name} can’t cost more than the full trip.`);
    else if (price != null && price < lastPrice) pricingErrors.push(`${town.name} should cost at least as much as the stop before it.`);
    if (price != null && !Number.isNaN(price)) lastPrice = price;
  });

  const canSubmit = !seatError && pricingErrors.length === 0 && routeStatus !== 'loading';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current || !canSubmit || ownRequest || postedRideId) return;
    // Make the driver confirm a ride that doesn't take the requester where they asked.
    if (request && !servesRequest) {
      setConfirmOffRoute(true);
      return;
    }
    postRide();
  };

  const postRide = async () => {
    setConfirmOffRoute(false);
    if (inFlight.current || ownRequest || postedRideId) return;
    inFlight.current = true;
    setError('');
    setIsLoading(true);

    const hasPrice = full != null && !Number.isNaN(full);
    try {
      const { ride } = await api.createRide({
        origin,
        destination,
        departureDate,
        departureTime,
        timeZone,
        totalSeats: Number(seats.trim()),
        contributionAmount: hasPrice ? full : undefined,
        minContribution: hasPrice && minimum != null ? minimum : undefined,
        notes: notes || undefined,
        estimatedMiles: routeMiles || undefined,
        originLat: originPlace?.lat,
        originLng: originPlace?.lng,
        destinationLat: destinationPlace?.lat,
        destinationLng: destinationPlace?.lng,
        routeGeometry: route?.coordinates,
        stops: route
          ? stopPrices.map(({ town, price }) => ({
              name: town.name,
              lat: town.lat,
              lng: town.lng,
              milesFromOrigin: town.milesFromOrigin,
              priceFromOrigin: hasPrice && price != null ? price : undefined,
            }))
          : [],
      });

      // Offer the ride to the requester, who accepts or declines; the ride is posted either way.
      if (request && servesRequest) {
        try {
          await api.offerRide(request.id, ride.id);
        } catch (offerErr) {
          const reason = offerErr instanceof Error ? offerErr.message : 'Something went wrong';
          setPostedRideId(ride.id);
          setError(
            `Your ride was posted, but the offer to ${request.requester.name} wasn’t sent: ${reason}. ` +
              'You can still view and manage the ride.'
          );
          topRef.current?.scrollIntoView({ block: 'start' });
          return;
        }
      }

      navigate(`/rides/${ride.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ride');
      topRef.current?.scrollIntoView({ block: 'start' });
    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  };

  const toggleTown = (name: string) =>
    setSkipped((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  // Parse as local midnight so the preview shows the chosen day, not the UTC one.
  const previewDate = departureDate ? formatShortDate(`${departureDate}T00:00`) : 'Pick a date';
  const seatCount = seatError ? null : Number(seats.trim());

  // In Home's side panel the form is a narrow single column with no preview.
  const pad = embedded ? 'p-5' : 'p-6 sm:p-8';
  const pairGrid = embedded ? 'grid gap-5' : 'grid gap-5 sm:grid-cols-2';

  if (ownRequest) {
    return (
      <div ref={topRef} className="scroll-mt-24">
        {!embedded && <PageHeader title="Offer a ride" />}
        <Alert tone="info" className="mb-6">
          This is your own ride request, so you can’t offer a ride on it. Drivers will see it on the Requests board.
        </Alert>
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn-secondary">
            Back
          </button>
        )}
      </div>
    );
  }

  return (
    <div ref={topRef} className="scroll-mt-24">
      {/* When embedded, Home's side panel shows the title instead */}
      {!embedded && (
        <PageHeader
          title="Offer a ride"
          description="Post your trip and students heading the same way can request a seat."
        />
      )}

      {error && (
        <Alert
          className="mb-6"
          onDismiss={postedRideId ? undefined : () => setError('')}
          action={
            postedRideId && (
              <button
                type="button"
                onClick={() => navigate(`/rides/${postedRideId}`)}
                className="-my-1 inline-flex min-h-[32px] shrink-0 items-center rounded-md px-2 font-semibold underline-offset-2 hover:underline"
              >
                View your ride
              </button>
            )
          }
        >
          {error}
        </Alert>
      )}

      {request && (
        <Alert tone="info" className="mb-6">
          You’re offering <strong className="font-semibold">{request.requester.name}</strong> a ride from{' '}
          <strong className="font-semibold">{request.origin}</strong> to{' '}
          <strong className="font-semibold">{request.destination}</strong>
          {requestDate ? ` on ${formatShortDate(`${requestDate}T00:00`)}` : ''}. If you’re starting somewhere else or
          driving further, those places need to be stops on your way. Once you post, they’ll be notified and can
          accept or decline.
        </Alert>
      )}

      <div className={embedded ? '' : 'grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]'}>
        <form onSubmit={handleSubmit} className="card divide-y divide-line" aria-busy={isLoading}>
          <section className={`space-y-5 ${pad}`} aria-labelledby="route-heading">
            <h2 id="route-heading" className="text-subhead">
              Route
            </h2>
            <div className={pairGrid}>
              <PlaceInput
                id="origin"
                label="Leaving from"
                value={origin}
                place={originPlace}
                onChange={(text, place) => {
                  setOrigin(text);
                  setOriginPlace(place);
                }}
                required
              />
              <PlaceInput
                id="destination"
                label="Going to"
                value={destination}
                place={destinationPlace}
                onChange={(text, place) => {
                  setDestination(text);
                  setDestinationPlace(place);
                }}
                placeholder="City, address, or airport"
                required
              />
            </div>

            {request && !requestProblem && (pickupStop || dropoffStop) && (
              <Alert tone="success">
                {[pickupStop && request.origin, dropoffStop && request.destination].filter(Boolean).join(' and ')}{' '}
                {pickupStop && dropoffStop ? 'are' : 'is'} on your way, so{' '}
                {pickupStop && dropoffStop ? 'they’ve' : 'it’s'} been added as{' '}
                {pickupStop && dropoffStop ? 'stops' : 'a stop'} for {request.requester.name}.
              </Alert>
            )}
            {requestProblem && (
              <Alert
                tone="warning"
                action={
                  requestProblem.fix && (
                    <button
                      type="button"
                      onClick={requestProblem.fix.run}
                      className="-my-1 inline-flex min-h-[32px] items-center rounded-md px-2 font-semibold underline-offset-2 hover:underline"
                    >
                      {requestProblem.fix.label}
                    </button>
                  )
                }
              >
                <strong className="font-semibold">{requestProblem.title}.</strong> {requestProblem.detail}
              </Alert>
            )}

            {mapsEnabled && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={showRoute}
                      onChange={(e) => setShowRoute(e.target.checked)}
                      className="h-4 w-4 accent-whitman-blue"
                    />
                    Display best route
                  </label>
                  <p className="text-sm text-ink-soft" aria-live="polite">
                    {routeStatus === 'loading' ? (
                      <span className="inline-flex items-center gap-2">
                        <Spinner /> Finding the best route…
                      </span>
                    ) : route ? (
                      <>
                        <strong className="font-semibold text-ink">{routeMiles} mi</strong>, about {formatDuration(route.minutes)}
                      </>
                    ) : routeStatus === 'error' ? (
                      <span className="text-red-700">Couldn’t find a driving route between these places.</span>
                    ) : null}
                  </p>
                </div>

                {routeStatus === 'idle' && destination.trim().length > 1 && (!originPlace || !destinationPlace) && (
                  <p className="text-sm text-ink-soft">
                    Pick a suggestion or use the locator to map the trip, or{' '}
                    <button type="button" onClick={resolveTyped} className="font-semibold text-sky underline-offset-2 hover:underline">
                      find a route for what you typed
                    </button>
                    .
                  </p>
                )}

                {showRoute && (originPlace || destinationPlace) && (
                  <Suspense fallback={<div className="h-64 rounded-control bg-primary-50" />}>
                    <RouteMap
                      route={route?.coordinates}
                      origin={originPlace}
                      destination={destinationPlace}
                      stops={stopList.map((t) => ({ ...t, muted: isSkipped(t.name) }))}
                      className="h-64 sm:h-72"
                    />
                  </Suspense>
                )}
              </div>
            )}
          </section>

          <section className={`space-y-5 ${pad}`} aria-labelledby="when-heading">
            <h2 id="when-heading" className="text-subhead">
              When
            </h2>
            <div className={pairGrid}>
              <div>
                <label className="label" htmlFor="date">
                  Date
                </label>
                <input
                  id="date"
                  type="date"
                  value={departureDate}
                  onChange={(e) => setDepartureDate(e.target.value)}
                  min={today}
                  max={latestPostDate()}
                  className="input"
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="time">
                  Departure time <span className="font-normal text-ink-soft">({zoneShortName(timeZone)})</span>
                </label>
                <input
                  id="time"
                  type="time"
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  className="input"
                  aria-describedby="time-zone-hint"
                  required
                />
              </div>
              <div className={embedded ? '' : 'sm:col-span-2'}>
                {pickingZone ? (
                  <>
                    <label className="label" htmlFor="ride-zone">
                      Time zone for this ride
                    </label>
                    <select id="ride-zone" className="input" value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
                      {timeZoneOptions([timeZone]).map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <p id="time-zone-hint" className="hint">
                      Riders in other time zones also see the time converted to theirs.
                    </p>
                  </>
                ) : (
                  <p id="time-zone-hint" className="hint">
                    Times are in <strong className="font-semibold text-ink">{zoneLongName(timeZone)}</strong>. Riders in other time zones also see it converted to theirs.{' '}
                    <button type="button" className="link" onClick={() => setPickingZone(true)}>
                      Change time zone
                    </button>
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className={`space-y-5 ${pad}`} aria-labelledby="seats-heading">
            <h2 id="seats-heading" className="text-subhead">
              Seats and cost
            </h2>
            <div>
              <label className="label" htmlFor="seats">
                Seats to offer
              </label>
              <SeatStepper id="seats" value={seats} onChange={setSeats} />
            </div>

            <div className={pairGrid}>
              <div>
                <label className="label" htmlFor="contribution">
                  Total trip cost <span className="font-normal text-ink-soft">(optional)</span>
                </label>
                <MoneyInput id="contribution" value={contributionAmount} onChange={setContributionAmount} invalid={Number.isNaN(full)} describedBy="contribution-hint" />
                <p id="contribution-hint" className="hint">
                  {full != null && !Number.isNaN(full) && !seatError
                    ? `${formatMoney(full)} per person for the whole trip, split across ${plural(Number(seats.trim()), 'seat')}. An estimate that assumes every seat is filled.`
                    : 'What the whole trip costs you, like gas. It’s split evenly across your seats.'}
                </p>
              </div>
              {stopList.length > 0 && full != null && (
                <div className="animate-pop">
                  <label className="label" htmlFor="min-contribution">
                    Minimum per person for shorter trips <span className="font-normal text-ink-soft">(optional)</span>
                  </label>
                  <MoneyInput
                    id="min-contribution"
                    value={minContribution}
                    onChange={setMinContribution}
                    invalid={Number.isNaN(minimum) || (full != null && minimum != null && minimum > full)}
                    describedBy="min-hint"
                  />
                  <p id="min-hint" className="hint">
                    No one riding part of the way pays less than this.
                  </p>
                </div>
              )}
            </div>
          </section>

          {stopList.length > 0 && (
            <section className={`space-y-4 ${pad}`} aria-labelledby="stops-heading">
              <div>
                <h2 id="stops-heading" className="text-subhead">
                  Stops along the way
                </h2>
                <p className="mt-1 text-sm text-ink-soft">
                  Students can get on or off at the stops you keep. Each price is per person, for riding from{' '}
                  {origin || 'the start'} to that stop; between two stops they pay the difference
                  {minimum != null && !Number.isNaN(minimum) ? `, at least ${formatMoney(minimum)}` : ''}. Towns of
                  30,000 or more people are ticked to start.
                </p>
              </div>
              <ul className="divide-y divide-line rounded-control border border-line">
                {stopList.map((town) => {
                  const kept = !isSkipped(town.name);
                  const requested = isRequestedStop(town.name);
                  const priced = stopPrices.find((s) => s.town.name === town.name);
                  const inputId = `stop-price-${town.name.replace(/\W+/g, '-')}`;
                  return (
                    <li key={town.name} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked={kept}
                          onChange={() => toggleTown(town.name)}
                          disabled={requested}
                          className="h-4 w-4 shrink-0 accent-whitman-blue"
                        />
                        <span className={`min-w-0 ${kept ? 'text-ink' : 'text-ink-soft line-through'}`}>
                          <span className="font-semibold">{town.name}</span>
                          <span className="ml-2 text-sm text-ink-soft">{town.milesFromOrigin} mi</span>
                          {requested && request && (
                            <span className="ml-2 text-sm text-ink-soft">
                              · {town.name === pickupStop?.name ? 'Pickup' : 'Drop-off'} for {request.requester.name}
                            </span>
                          )}
                        </span>
                      </label>
                      {kept && full != null && !Number.isNaN(full) && (
                        <div className="w-28">
                          <label className="sr-only" htmlFor={inputId}>
                            Price per person to {town.name}
                          </label>
                          <MoneyInput
                            id={inputId}
                            value={priceOverrides[town.name] ?? ''}
                            placeholder={priced?.suggested != null ? String(priced.suggested) : '0'}
                            onChange={(v) =>
                              setPriceOverrides((prev) => {
                                const next = { ...prev };
                                if (v.trim() === '') delete next[town.name];
                                else next[town.name] = v;
                                return next;
                              })
                            }
                            invalid={pricingErrors.some((e) => e.startsWith(town.name))}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {full != null && !Number.isNaN(full) && (
                <p className="hint">Leave a price blank to use the suggested share by distance. All prices assume every seat is filled.</p>
              )}
            </section>
          )}

          <section className={pad}>
            <label className="label" htmlFor="notes">
              Notes for passengers <span className="font-normal text-ink-soft">(optional)</span>
            </label>
            <textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="input min-h-[110px] resize-y"
              placeholder="Luggage space, pickup spot, stops along the way…"
              maxLength={500}
              aria-describedby="notes-count"
            />
            <p id="notes-count" className="hint text-right">
              {notes.length}/500
            </p>
          </section>

          {pricingErrors.length > 0 && (
            <div className={pad}>
              <Alert>
                <ul className="space-y-1">
                  {pricingErrors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </Alert>
            </div>
          )}

          <div className={`flex flex-col gap-4 ${pad} ${embedded ? '' : 'sm:flex-row sm:items-center sm:justify-between'}`}>
            {routeMiles > 0 && seatCount ? (
              <p className="flex items-start gap-2 text-sm text-ink-soft animate-pop">
                <Leaf size={16} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>
                  A full car on this {routeMiles}-mile trip could save up to{' '}
                  <strong className="font-semibold text-ink">
                    {Math.round(routeMiles * seatCount * 0.404)} kg of CO₂
                  </strong>
                  .
                </span>
              </p>
            ) : (
              <span />
            )}
            <div className="flex gap-3">
              {onCancel && (
                <button type="button" onClick={onCancel} disabled={isLoading} className="btn-secondary flex-1 sm:flex-none">
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={isLoading || !canSubmit || Boolean(postedRideId)}
                data-loading={isLoading || undefined}
                className="btn-primary flex-1 sm:min-w-[160px] sm:flex-none"
              >
                {isLoading ? (
                  <>
                    <Spinner />
                    Posting…
                  </>
                ) : postedRideId ? (
                  'Ride posted'
                ) : (
                  'Post ride'
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Live preview of the listing other students will see */}
        {!embedded && (
          <aside className="hidden lg:sticky lg:top-24 lg:block" aria-label="Preview">
            <p className="mb-3 text-sm font-semibold text-ink-soft">Preview</p>
            <div className="card p-5" aria-hidden="true">
              <div className="mb-4 flex items-baseline justify-between gap-3">
                <p className="text-subhead font-bold text-whitman-blue">
                  {departureTime ? `${formatTime(departureTime)} ${zoneShortName(timeZone)}` : '--:--'}
                </p>
                <p className="text-sm text-ink-soft">{previewDate}</p>
              </div>
              <RouteLine origin={origin || 'Leaving from'} destination={destination || 'Destination'} />
              {chosenTowns.length > 0 && (
                <p className="mt-3 flex items-start gap-1.5 text-xs text-ink-soft">
                  <RouteIcon size={13} className="mt-0.5 shrink-0" />
                  <span>Via {chosenTowns.map((t) => t.name.split(',')[0]).join(', ')}</span>
                </p>
              )}
              <div className="mt-5 flex items-center justify-between border-t border-line pt-4">
                <p className="text-sm font-semibold text-ink">{user?.name}</p>
                <div className="flex flex-col items-end gap-1">
                  <p className="text-xs font-semibold text-ink-soft">
                    {seatCount ? `${plural(seatCount, 'seat')} open` : 'Seats needed'}
                  </p>
                  <p className="text-xs text-ink-soft">
                    {full != null && !Number.isNaN(full) ? `${formatMoney(full)} per person` : 'No contribution set'}
                  </p>
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>

      {request && (
        <Dialog
          open={confirmOffRoute}
          onClose={() => setConfirmOffRoute(false)}
          title={requestProblem?.title ?? 'This ride doesn’t fit the request'}
          description={`${requestProblem?.detail ?? `${request.requester.name} asked for a ride from ${request.origin} to ${request.destination}.`} This ride won’t fill their request.`}
          size="sm"
        >
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            {requestProblem?.fix && (
              <button
                type="button"
                onClick={() => {
                  requestProblem.fix?.run();
                  setConfirmOffRoute(false);
                }}
                className="btn-secondary"
              >
                {requestProblem.fix.label}
              </button>
            )}
            <button type="button" onClick={postRide} className="btn-primary">
              Post anyway
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
