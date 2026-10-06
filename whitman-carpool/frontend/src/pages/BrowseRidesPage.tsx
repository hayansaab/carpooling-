import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../utils/api';
import { Ride } from '../types';
import {
  Search,
  Calendar,
  Clock,
  Users,
  DollarSign,
  CheckCircle,
  Filter,
  X,
  Plus,
  Hand,
} from 'lucide-react';
import RideRequestsPage from './RideRequestsPage';
import PostRidePage from './PostRidePage';

type Panel = 'filters' | 'requests' | 'add' | null;

export default function BrowseRidesPage() {
  const [rides, setRides] = useState<Ride[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  // Only one of Filters / Requests / Add Ride is open at a time; clicking the
  // active button again returns to the plain Browse Rides view.
  const [activePanel, setActivePanel] = useState<Panel>(null);
  const showFilters = activePanel === 'filters';
  const togglePanel = (panel: Exclude<Panel, null>) =>
    setActivePanel((current) => (current === panel ? null : panel));

  // Filters
  const [destination, setDestination] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const fetchRides = async () => {
    setIsLoading(true);
    setError('');
    try {
      const filters: Record<string, string | undefined> = {};
      if (destination) filters.destination = destination;
      if (dateFrom) filters.dateFrom = dateFrom;
      if (dateTo) filters.dateTo = dateTo;

      const { rides } = await api.getRides(filters);
      setRides(rides);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load rides');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRides();
  }, []);

  const handleFilter = (e: React.FormEvent) => {
    e.preventDefault();
    fetchRides();
  };

  const clearFilters = () => {
    setDestination('');
    setDateFrom('');
    setDateTo('');
    fetchRides();
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-whitman-blue">
            {activePanel === 'requests'
              ? 'Ride Requests'
              : activePanel === 'add'
                ? 'Post a Ride'
                : 'Browse'}
          </h1>
          <p className="text-gray-600 mt-1">
            {activePanel === 'requests'
              ? 'Students looking for rides, can you help?'
              : activePanel === 'add'
                ? 'Share your trip with fellow Whitman students'
                : 'Find your next ride with fellow Whitman students'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => togglePanel('filters')}
            aria-pressed={showFilters}
            className={`btn ${showFilters ? 'btn-primary' : 'btn-secondary'} gap-2`}
          >
            <Filter size={18} />
            Filters
            {(destination || dateFrom || dateTo) && (
              <span className="bg-whitman-gold text-whitman-navy text-xs px-2 py-0.5 rounded-full">
                Active
              </span>
            )}
          </button>
          <button
            onClick={() => togglePanel('requests')}
            aria-pressed={activePanel === 'requests'}
            className={`btn ${activePanel === 'requests' ? 'btn-primary' : 'btn-secondary'} gap-2`}
          >
            <Hand size={18} />
            Requests
          </button>
          <button
            onClick={() => togglePanel('add')}
            aria-pressed={activePanel === 'add'}
            className={`btn ${activePanel === 'add' ? 'btn-primary' : 'btn-secondary'} gap-2`}
          >
            <Plus size={18} />
            Add Ride
          </button>
        </div>
      </div>

      {/* Filters Panel */}
      {showFilters && (
        <form onSubmit={handleFilter} className="card p-4 mb-6">
          <div className="grid sm:grid-cols-4 gap-4">
            <div>
              <label className="label">Destination</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="input pl-9"
                  placeholder="e.g., Seattle, PDX..."
                />
              </div>
            </div>
            <div>
              <label className="label">From Date</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="input"
              />
            </div>
            <div>
              <label className="label">To Date</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="input"
              />
            </div>
            <div className="flex items-end gap-2">
              <button type="submit" className="btn-primary flex-1">
                Apply
              </button>
              <button type="button" onClick={clearFilters} className="btn-ghost p-2.5">
                <X size={18} />
              </button>
            </div>
          </div>
        </form>
      )}

      {activePanel === 'requests' ? (
        <RideRequestsPage
          embedded
          onOfferRide={() => setActivePanel('add')}
          onBrowse={() => setActivePanel(null)}
        />
      ) : activePanel === 'add' ? (
        <PostRidePage embedded />
      ) : (
        <>
          {/* Error State */}
          {error && (
            <div className="card p-4 bg-red-50 border-red-200 text-red-700 mb-6">
              {error}
            </div>
          )}

          {/* Loading State */}
          {isLoading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="card p-4 animate-pulse">
                  <div className="h-4 bg-gray-200 rounded w-3/4 mb-3"></div>
                  <div className="h-3 bg-gray-200 rounded w-1/2 mb-4"></div>
                  <div className="h-20 bg-gray-100 rounded"></div>
                </div>
              ))}
            </div>
          ) : rides.length === 0 ? (
            /* Empty State */
            <div className="card p-12 text-center">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-gray-100 rounded-full mb-4">
                <Search className="text-gray-400" size={28} />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-2">No rides found</h3>
              <p className="text-gray-600">
                {destination || dateFrom || dateTo
                  ? 'Try adjusting your filters or check back later.'
                  : 'Be the first to offer a ride!'}
              </p>
            </div>
          ) : (
            /* Rides Grid */
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {rides.map((ride) => (
                <Link
                  key={ride.id}
                  to={`/rides/${ride.id}`}
                  className="card-hover p-4 flex flex-col"
                >
                  {/* Route */}
                  <div className="flex items-start gap-3 mb-3">
                    <div className="flex flex-col items-center">
                      <div className="w-2 h-2 rounded-full bg-whitman-blue"></div>
                      <div className="w-0.5 h-8 bg-gray-200"></div>
                      <div className="w-2 h-2 rounded-full bg-whitman-gold"></div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-500 truncate">{ride.origin}</p>
                      <div className="my-1"></div>
                      <p className="font-medium text-gray-900 truncate">{ride.destination}</p>
                    </div>
                  </div>

                  {/* Details */}
                  <div className="flex flex-wrap gap-3 text-sm text-gray-600 mb-3">
                    <span className="flex items-center gap-1">
                      <Calendar size={14} />
                      {formatDate(ride.departureDate)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock size={14} />
                      {ride.departureTime}
                    </span>
                  </div>

                  {/* Meta */}
                  <div className="flex items-center justify-between mt-auto pt-3 border-t border-gray-100">
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1 text-sm">
                        <Users size={14} className="text-gray-400" />
                        <span className={ride.availableSeats === 0 ? 'text-red-500' : 'text-gray-600'}>
                          {ride.availableSeats} seat{ride.availableSeats !== 1 ? 's' : ''}
                        </span>
                      </span>
                      {ride.contributionAmount && (
                        <span className="flex items-center gap-1 text-sm text-gray-600">
                          <DollarSign size={14} className="text-gray-400" />
                          ${ride.contributionAmount}
                        </span>
                      )}
                    </div>
                    {ride.driver.isVerified && (
                      <span className="badge-verified flex items-center gap-1">
                        <CheckCircle size={12} />
                        Verified
                      </span>
                    )}
                  </div>

                  {/* Driver */}
                  <div className="mt-3 pt-3 border-t border-gray-100">
                    <p className="text-sm text-gray-600">
                      Driver: <span className="font-medium text-gray-900">{ride.driver.name}</span>
                      {ride.driver.classYear && (
                        <span className="text-gray-400"> · Class of {ride.driver.classYear}</span>
                      )}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
