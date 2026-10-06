import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../utils/api';
import { MapPin, Calendar, Clock, Users, DollarSign, FileText, Navigation, AlertCircle } from 'lucide-react';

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

interface PostRidePageProps {
  // When rendered inside Browse Rides as a toggleable panel
  embedded?: boolean;
}

export default function PostRidePage({ embedded = false }: PostRidePageProps = {}) {
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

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
    } finally {
      setIsLoading(false);
    }
  };

  const today = new Date().toISOString().split('T')[0];

  return (
    <div className="max-w-2xl mx-auto animate-fade-in">
      <div className={embedded ? 'mb-6' : 'mb-8'}>
        {embedded ? (
          <h2 className="font-display text-2xl font-bold text-whitman-blue">Post a Ride</h2>
        ) : (
          <h1 className="font-display text-3xl font-bold text-whitman-blue">Post a Ride</h1>
        )}
        <p className="text-gray-600 mt-1">Share your trip with fellow Whitman students</p>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-red-700">
          <AlertCircle size={18} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="card p-6 space-y-6">
        {/* Origin & Destination */}
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label" htmlFor="origin">
              <MapPin size={14} className="inline mr-1" />
              Starting Point
            </label>
            <input
              id="origin"
              type="text"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              className="input"
              placeholder="e.g., Whitman College"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="destination">
              <Navigation size={14} className="inline mr-1" />
              Destination
            </label>
            <input
              id="destination"
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="input"
              placeholder="e.g., Seattle"
              list="destinations"
              required
            />
            <datalist id="destinations">
              {POPULAR_DESTINATIONS.map((dest) => (
                <option key={dest} value={dest} />
              ))}
            </datalist>
          </div>
        </div>

        {/* Popular Destinations Quick Select */}
        <div>
          <p className="text-sm text-gray-500 mb-2">Popular destinations:</p>
          <div className="flex flex-wrap gap-2">
            {POPULAR_DESTINATIONS.slice(0, 4).map((dest) => (
              <button
                key={dest}
                type="button"
                onClick={() => setDestination(dest)}
                className={`text-sm px-3 py-1.5 rounded-full border transition-colors ${
                  destination === dest
                    ? 'bg-whitman-blue text-white border-whitman-blue'
                    : 'border-gray-300 text-gray-600 hover:border-whitman-blue hover:text-whitman-blue'
                }`}
              >
                {dest.replace(/ International Airport.*| Airport.*/, '')}
              </button>
            ))}
          </div>
        </div>

        {/* Date & Time */}
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label" htmlFor="date">
              <Calendar size={14} className="inline mr-1" />
              Departure Date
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
              <Clock size={14} className="inline mr-1" />
              Departure Time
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

        {/* Seats & Contribution */}
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label" htmlFor="seats">
              <Users size={14} className="inline mr-1" />
              Available Seats
            </label>
            <select
              id="seats"
              value={totalSeats}
              onChange={(e) => setTotalSeats(parseInt(e.target.value))}
              className="input"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} seat{n > 1 ? 's' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="contribution">
              <DollarSign size={14} className="inline mr-1" />
              Suggested Contribution (optional)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
              <input
                id="contribution"
                type="number"
                value={contributionAmount}
                onChange={(e) => setContributionAmount(e.target.value)}
                className="input pl-7"
                placeholder="0"
                min="0"
                step="5"
              />
            </div>
            <p className="text-xs text-gray-500 mt-1">Per passenger, to help cover gas costs</p>
          </div>
        </div>

        {/* Notes */}
        <div>
          <label className="label" htmlFor="notes">
            <FileText size={14} className="inline mr-1" />
            Additional Notes (optional)
          </label>
          <textarea
            id="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="input min-h-[100px]"
            placeholder="e.g., Leaving right after class, can fit 2 large suitcases, prefer quiet ride..."
            maxLength={500}
          />
          <p className="text-xs text-gray-500 mt-1">{notes.length}/500 characters</p>
        </div>

        {/* Estimated Miles Info */}
        {estimatedMiles > 0 && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <p className="text-sm text-green-800">
              <strong>🌱 Sustainability Impact:</strong> This {estimatedMiles}-mile trip could save up
              to {Math.round(estimatedMiles * totalSeats * 0.404)} kg of CO₂ if all seats are filled!
            </p>
          </div>
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={isLoading}
          className="btn-primary w-full py-3"
        >
          {isLoading ? (
            <span className="flex items-center justify-center gap-2">
              <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                  fill="none"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
              Posting ride...
            </span>
          ) : (
            'Post Ride'
          )}
        </button>
      </form>
    </div>
  );
}
