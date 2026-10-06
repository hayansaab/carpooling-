import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Leaf } from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { formatShortDate, formatTime } from '../utils/format';
import { Alert, PageHeader, RouteLine, SeatPips, Spinner } from '../components/ui';

// Common destinations for quick selection
const POPULAR_DESTINATIONS = [
  'Seattle-Tacoma International Airport (SEA)',
  'Portland International Airport (PDX)',
  'Spokane International Airport (GEG)',
  'Tri-Cities Airport (PSC)',
  'Seattle',
  'Portland',
  'Spokane',
  'Boise',
];

// Estimated miles for common routes from Walla Walla
const ROUTE_MILES: Record<string, number> = {
  'Seattle-Tacoma International Airport (SEA)': 270,
  'Portland International Airport (PDX)': 240,
  'Spokane International Airport (GEG)': 150,
  'Tri-Cities Airport (PSC)': 50,
  'Seattle': 270,
  'Portland': 240,
  'Spokane': 150,
  'Boise': 280,
};

const QUICK_PICKS = POPULAR_DESTINATIONS.slice(0, 4).map((dest) => ({
  value: dest,
  label: dest.replace(/ International Airport.*| Airport.*/, '').replace('Seattle-Tacoma', 'Sea-Tac'),
}));

interface PostRidePageProps {
  // When rendered inside Browse as a toggleable panel
  embedded?: boolean;
}

export default function PostRidePage({ embedded = false }: PostRidePageProps = {}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const [origin, setOrigin] = useState('Whitman College');
  const [destination, setDestination] = useState('');
  const [departureDate, setDepartureDate] = useState('');
  const [departureTime, setDepartureTime] = useState('');
  const [totalSeats, setTotalSeats] = useState(3);
  const [contributionAmount, setContributionAmount] = useState<string>('');
  const [notes, setNotes] = useState('');

  const estimatedMiles = ROUTE_MILES[destination] || 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setError('');
    setIsLoading(true);

    try {
      const { ride } = await api.createRide({
        origin,
        destination,
        departureDate,
        departureTime,
        totalSeats,
        contributionAmount: contributionAmount ? parseFloat(contributionAmount) : undefined,
        notes: notes || undefined,
        estimatedMiles: estimatedMiles || undefined,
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

  const today = new Date().toISOString().split('T')[0];
  // Parse as local midnight so the preview shows the chosen day, not the UTC one.
  const previewDate = departureDate ? formatShortDate(`${departureDate}T00:00`) : 'Pick a date';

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
              <div>
                <label className="label" htmlFor="origin">
                  Leaving from
                </label>
                <input
                  id="origin"
                  type="text"
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  className="input"
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="destination">
                  Going to
                </label>
                <input
                  id="destination"
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="input"
                  placeholder="City or airport"
                  list="destinations"
                  aria-describedby="destination-picks"
                  required
                />
                <datalist id="destinations">
                  {POPULAR_DESTINATIONS.map((dest) => (
                    <option key={dest} value={dest} />
                  ))}
                </datalist>
              </div>
            </div>
            <div id="destination-picks">
              <p className="mb-2 text-sm text-ink-soft">Common airport runs</p>
              <div className="flex flex-wrap gap-2">
                {QUICK_PICKS.map(({ value, label }) => {
                  const active = destination === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setDestination(value)}
                      aria-pressed={active}
                      className={`min-h-[40px] rounded-full border px-4 text-sm font-semibold transition-colors duration-fast ${
                        active
                          ? 'border-whitman-blue bg-whitman-blue text-white'
                          : 'border-line bg-white text-ink-soft hover:border-whitman-blue/40 hover:text-whitman-blue'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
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
            <fieldset>
              <legend className="label">Seats to offer</legend>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <label key={n} className="relative">
                    <input
                      type="radio"
                      name="seats"
                      value={n}
                      checked={totalSeats === n}
                      onChange={() => setTotalSeats(n)}
                      className="peer sr-only"
                    />
                    <span className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-control border border-line bg-white font-bold text-ink-soft transition-colors duration-fast hover:border-whitman-blue/40 peer-checked:border-whitman-blue peer-checked:bg-whitman-blue peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky">
                      {n}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="max-w-xs">
              <label className="label" htmlFor="contribution">
                Suggested contribution <span className="font-normal text-ink-soft">(optional)</span>
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden="true">
                  $
                </span>
                <input
                  id="contribution"
                  type="number"
                  inputMode="decimal"
                  value={contributionAmount}
                  onChange={(e) => setContributionAmount(e.target.value)}
                  className="input pl-8"
                  placeholder="0"
                  min="0"
                  step="5"
                  aria-describedby="contribution-hint"
                />
              </div>
              <p id="contribution-hint" className="hint">
                Per passenger, to help cover gas.
              </p>
            </div>
          </section>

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

          <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            {estimatedMiles > 0 ? (
              <p className="flex items-start gap-2 text-sm text-ink-soft animate-pop">
                <Leaf size={16} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>
                  A full car on this {estimatedMiles}-mile trip could save up to{' '}
                  <strong className="font-semibold text-ink">
                    {Math.round(estimatedMiles * totalSeats * 0.404)} kg of CO₂
                  </strong>
                  .
                </span>
              </p>
            ) : (
              <span />
            )}
            <button type="submit" disabled={isLoading} data-loading={isLoading || undefined} className="btn-primary sm:min-w-[160px]">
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
            <div className="mt-5 flex items-center justify-between border-t border-line pt-4">
              <p className="text-sm font-semibold text-ink">{user?.name}</p>
              <div className="flex flex-col items-end gap-1">
                <SeatPips available={totalSeats} total={totalSeats} />
                <p className="text-xs text-ink-soft">
                  {contributionAmount ? `$${contributionAmount} suggested` : 'No contribution set'}
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
