import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Leaf, Route as RouteIcon } from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { formatShortDate, formatTime, plural } from '../utils/format';
import { LatLng, Route, TownStop, WHITMAN, bestRoute, mapsEnabled, searchPlaces, townsAlongRoute } from '../utils/mapbox';
import { formatMoney, proportionalPrice } from '../utils/pricing';
import PlaceInput from '../components/PlaceInput';
import largeTowns from '../data/largeTowns.json';
import { Alert, PageHeader, RouteLine, SeatStepper, Spinner, seatCountError } from '../components/ui';

const RouteMap = lazy(() => import('../components/RouteMap'));

// US cities and towns with 30,000+ people (Census 2024 estimates), as "Name, ST".
const LARGE_TOWNS = new Set(largeTowns);

type RouteStatus = 'idle' | 'loading' | 'ready' | 'error';

interface PostRidePageProps {
  // When rendered inside Browse as a toggleable panel
  embedded?: boolean;
}

/** Parses a dollar amount; null for blank, NaN for junk. */
function parseMoney(raw: string): number | null {
  const text = raw.trim();
  if (text === '') return null;
  return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export default function PostRidePage({ embedded = false }: PostRidePageProps = {}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const [origin, setOrigin] = useState(WHITMAN.name);
  const [originPlace, setOriginPlace] = useState<LatLng | null>(WHITMAN);
  const [destination, setDestination] = useState('');
  const [destinationPlace, setDestinationPlace] = useState<LatLng | null>(null);
  const [departureDate, setDepartureDate] = useState('');
  const [departureTime, setDepartureTime] = useState('');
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

  const seatError = seatCountError(seats);
  const full = parseMoney(contributionAmount);
  const minimum = parseMoney(minContribution);
  const routeMiles = route ? Math.round(route.miles) : 0;
  const chosenTowns = towns.filter((t) => !skipped.has(t.name));

  // Each chosen stop's contribution from the start: the driver's number, or a
  // share of the full contribution by distance.
  const stopPrices = chosenTowns.map((town) => {
    const typed = priceOverrides[town.name];
    const override = typed === undefined ? null : parseMoney(typed);
    const suggested = full != null && !Number.isNaN(full) ? proportionalPrice(full, town.milesFromOrigin, routeMiles) : null;
    return { town, override, suggested, price: override ?? suggested };
  });

  const pricingErrors: string[] = [];
  if (Number.isNaN(full)) pricingErrors.push('Enter the contribution as a dollar amount, like 25.');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current || !canSubmit) return;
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

      navigate(`/rides/${ride.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ride');
      window.scrollTo(0, 0);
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

  const today = new Date().toISOString().split('T')[0];
  // Parse as local midnight so the preview shows the chosen day, not the UTC one.
  const previewDate = departureDate ? formatShortDate(`${departureDate}T00:00`) : 'Pick a date';
  const seatCount = seatError ? null : Number(seats.trim());

  return (
    <div>
      {/* When embedded, the Browse page header shows the title instead */}
      {!embedded && (
        <PageHeader
          title="Offer a ride"
          description="Post your trip and students heading the same way can request a seat."
        />
      )}

      {error && (
        <Alert className="mb-6" onDismiss={() => setError('')}>
          {error}
        </Alert>
      )}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <form onSubmit={handleSubmit} className="card divide-y divide-line" aria-busy={isLoading}>
          <section className="space-y-5 p-6 sm:p-8" aria-labelledby="route-heading">
            <h2 id="route-heading" className="text-subhead">
              Route
            </h2>
            <div className="grid gap-5 sm:grid-cols-2">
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
                      stops={towns.map((t) => ({ ...t, muted: skipped.has(t.name) }))}
                      className="h-64 sm:h-72"
                    />
                  </Suspense>
                )}
              </div>
            )}
          </section>

          <section className="space-y-5 p-6 sm:p-8" aria-labelledby="when-heading">
            <h2 id="when-heading" className="text-subhead">
              When
            </h2>
            <div className="grid gap-5 sm:grid-cols-2">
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
                  className="input"
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="time">
                  Departure time
                </label>
                <input
                  id="time"
                  type="time"
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  className="input"
                  required
                />
              </div>
            </div>
          </section>

          <section className="space-y-5 p-6 sm:p-8" aria-labelledby="seats-heading">
            <h2 id="seats-heading" className="text-subhead">
              Seats and cost
            </h2>
            <div>
              <label className="label" htmlFor="seats">
                Seats to offer
              </label>
              <SeatStepper id="seats" value={seats} onChange={setSeats} />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="contribution">
                  Suggested contribution <span className="font-normal text-ink-soft">(optional)</span>
                </label>
                <MoneyInput id="contribution" value={contributionAmount} onChange={setContributionAmount} invalid={Number.isNaN(full)} describedBy="contribution-hint" />
                <p id="contribution-hint" className="hint">
                  Per passenger for the whole trip, to help cover gas.
                </p>
              </div>
              {towns.length > 0 && full != null && (
                <div className="animate-pop">
                  <label className="label" htmlFor="min-contribution">
                    Minimum for shorter trips <span className="font-normal text-ink-soft">(optional)</span>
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

          {towns.length > 0 && (
            <section className="space-y-4 p-6 sm:p-8" aria-labelledby="stops-heading">
              <div>
                <h2 id="stops-heading" className="text-subhead">
                  Stops along the way
                </h2>
                <p className="mt-1 text-sm text-ink-soft">
                  Students can get on or off at the stops you keep. Each price is what someone pays from{' '}
                  {origin || 'the start'} to that stop; between two stops they pay the difference
                  {minimum != null && !Number.isNaN(minimum) ? `, at least ${formatMoney(minimum)}` : ''}. Towns of
                  30,000 or more people are ticked to start.
                </p>
              </div>
              <ul className="divide-y divide-line rounded-control border border-line">
                {towns.map((town) => {
                  const kept = !skipped.has(town.name);
                  const priced = stopPrices.find((s) => s.town.name === town.name);
                  const inputId = `stop-price-${town.name.replace(/\W+/g, '-')}`;
                  return (
                    <li key={town.name} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked={kept}
                          onChange={() => toggleTown(town.name)}
                          className="h-4 w-4 shrink-0 accent-whitman-blue"
                        />
                        <span className={`min-w-0 ${kept ? 'text-ink' : 'text-ink-soft line-through'}`}>
                          <span className="font-semibold">{town.name}</span>
                          <span className="ml-2 text-sm text-ink-soft">{town.milesFromOrigin} mi</span>
                        </span>
                      </label>
                      {kept && full != null && !Number.isNaN(full) && (
                        <div className="w-28">
                          <label className="sr-only" htmlFor={inputId}>
                            Price to {town.name}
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
                <p className="hint">Leave a price blank to use the suggested share by distance.</p>
              )}
            </section>
          )}

          <section className="p-6 sm:p-8">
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
            <div className="p-6 sm:px-8">
              <Alert>
                <ul className="space-y-1">
                  {pricingErrors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </Alert>
            </div>
          )}

          <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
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
            <button
              type="submit"
              disabled={isLoading || !canSubmit}
              data-loading={isLoading || undefined}
              className="btn-primary sm:min-w-[160px]"
            >
              {isLoading ? (
                <>
                  <Spinner />
                  Posting…
                </>
              ) : (
                'Post ride'
              )}
            </button>
          </div>
        </form>

        {/* Live preview of the listing other students will see */}
        <aside className="hidden lg:sticky lg:top-24 lg:block" aria-label="Preview">
          <p className="mb-3 text-sm font-semibold text-ink-soft">Preview</p>
          <div className="card p-5" aria-hidden="true">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <p className="text-subhead font-bold text-whitman-blue">
                {departureTime ? formatTime(departureTime) : '--:--'}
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
                  {full != null && !Number.isNaN(full) ? `${formatMoney(full)} suggested` : 'No contribution set'}
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function MoneyInput({
  id,
  value,
  onChange,
  invalid,
  placeholder = '0',
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  placeholder?: string;
  describedBy?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden="true">
        $
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="input pl-8"
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
      />
    </div>
  );
}
