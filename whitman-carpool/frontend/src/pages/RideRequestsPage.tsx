import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../utils/api';
import { RideRequest } from '../types';
import {
  Hand,
  Calendar,
  CheckCircle,
  Plus,
  AlertCircle,
  X,
} from 'lucide-react';

interface RideRequestsPageProps {
  // When rendered inside Browse Rides as a toggleable panel
  embedded?: boolean;
  onOfferRide?: () => void;
  onBrowse?: () => void;
}

export default function RideRequestsPage({ embedded = false, onOfferRide, onBrowse }: RideRequestsPageProps = {}) {
  const [requests, setRequests] = useState<RideRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Form state
  const [origin, setOrigin] = useState('Whitman College');
  const [destination, setDestination] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [flexibleDates, setFlexibleDates] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchRequests = async () => {
    setIsLoading(true);
    try {
      const { requests } = await api.getRideRequests();
      setRequests(requests);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load requests');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await api.createRideRequest({
        origin,
        destination,
        preferredDate,
        flexibleDates: flexibleDates || undefined,
        notes: notes || undefined,
      });
      setShowCreateModal(false);
      setDestination('');
      setPreferredDate('');
      setFlexibleDates('');
      setNotes('');
      fetchRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create request');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  };

  const today = new Date().toISOString().split('T')[0];

  return (
    <div className="animate-fade-in">
      {/* Header */}
      {/* When embedded, Browse Rides' own header shows the title instead */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center gap-4 mb-6 ${
          embedded ? 'sm:justify-end' : 'justify-between'
        }`}
      >
        {!embedded && (
          <div>
            <h1 className="font-display text-3xl font-bold text-whitman-blue">Ride Requests</h1>
            <p className="text-gray-600 mt-1">Students looking for rides, can you help?</p>
          </div>
        )}
        <button onClick={() => setShowCreateModal(true)} className="btn-primary gap-2">
          <Plus size={18} />
          Request a Ride
        </button>
      </div>

      {/* Info Banner */}
      <div className="card p-4 mb-6 bg-blue-50 border-blue-200">
        <p className="text-sm text-blue-800">
          <strong>Looking for a ride?</strong> First check the{' '}
          {onBrowse ? (
            <button type="button" onClick={onBrowse} className="underline">
              Browse Rides
            </button>
          ) : (
            <Link to="/rides" className="underline">
              Browse Rides
            </Link>
          )}{' '}
          page. If you can't find what you need, post a request here and drivers may offer to help!
        </p>
      </div>

      {/* Error */}
      {error && (
        <div className="card p-4 bg-red-50 border-red-200 text-red-700 mb-6 flex items-start gap-2">
          <AlertCircle size={18} className="shrink-0 mt-0.5" />
          {error}
        </div>
      )}

      {/* Loading */}
      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="card p-4 animate-pulse">
              <div className="h-4 bg-gray-200 rounded w-3/4 mb-3"></div>
              <div className="h-3 bg-gray-200 rounded w-1/2"></div>
            </div>
          ))}
        </div>
      ) : requests.length === 0 ? (
        <div className="card p-12 text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-gray-100 rounded-full mb-4">
            <Hand className="text-gray-400" size={28} />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">No ride requests</h3>
          <p className="text-gray-600 mb-4">
            Everyone seems to have found a ride! Be the first to post a request.
          </p>
          <button onClick={() => setShowCreateModal(true)} className="btn-primary">
            Request a Ride
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {requests.map((request) => (
            <div key={request.id} className="card p-4">
              {/* Route */}
              <div className="flex items-start gap-3 mb-3">
                <div className="flex flex-col items-center">
                  <div className="w-2 h-2 rounded-full bg-whitman-blue"></div>
                  <div className="w-0.5 h-8 bg-gray-200"></div>
                  <div className="w-2 h-2 rounded-full bg-whitman-gold"></div>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-gray-500 truncate">{request.origin}</p>
                  <div className="my-1"></div>
                  <p className="font-medium text-gray-900 truncate">{request.destination}</p>
                </div>
              </div>

              {/* Date */}
              <div className="flex flex-wrap gap-3 text-sm text-gray-600 mb-3">
                <span className="flex items-center gap-1">
                  <Calendar size={14} />
                  {formatDate(request.preferredDate)}
                </span>
                {request.flexibleDates && (
                  <span className="badge bg-gray-100 text-gray-600">Flexible</span>
                )}
              </div>

              {/* Notes */}
              {request.notes && (
                <p className="text-sm text-gray-600 mb-3 line-clamp-2">{request.notes}</p>
              )}

              {/* Requester */}
              <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 bg-whitman-blue rounded-full flex items-center justify-center text-white text-sm font-medium">
                    {request.requester.name.charAt(0)}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-900 flex items-center gap-1">
                      {request.requester.name}
                      {request.requester.isVerified && (
                        <CheckCircle className="text-green-500" size={12} />
                      )}
                    </p>
                    {request.requester.classYear && (
                      <p className="text-xs text-gray-500">
                        Class of {request.requester.classYear}
                      </p>
                    )}
                  </div>
                </div>
                {request.status === 'FULFILLED' ? (
                  <span className="badge-confirmed">Fulfilled</span>
                ) : onOfferRide ? (
                  <button
                    type="button"
                    onClick={onOfferRide}
                    className="text-sm text-whitman-blue hover:underline"
                  >
                    Offer ride
                  </button>
                ) : (
                  <Link
                    to="/post-ride"
                    className="text-sm text-whitman-blue hover:underline"
                  >
                    Offer ride
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Request Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-semibold text-gray-900">Request a Ride</h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1 hover:bg-gray-100 rounded-lg"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="label">Starting Point</label>
                <input
                  type="text"
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  className="input"
                  required
                />
              </div>

              <div>
                <label className="label">Destination</label>
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="input"
                  placeholder="e.g., Seattle, PDX Airport"
                  required
                />
              </div>

              <div>
                <label className="label">Preferred Date</label>
                <input
                  type="date"
                  value={preferredDate}
                  onChange={(e) => setPreferredDate(e.target.value)}
                  min={today}
                  className="input"
                  required
                />
              </div>

              <div>
                <label className="label">Date Flexibility (optional)</label>
                <input
                  type="text"
                  value={flexibleDates}
                  onChange={(e) => setFlexibleDates(e.target.value)}
                  className="input"
                  placeholder="e.g., Can leave Friday or Saturday"
                />
              </div>

              <div>
                <label className="label">Additional Notes (optional)</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="input min-h-[80px]"
                  placeholder="e.g., One suitcase, anytime works"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary flex-1"
                >
                  {isSubmitting ? 'Posting...' : 'Post Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
