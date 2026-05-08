import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api } from '../utils/api';
import { Ride } from '../types';
import {
  Calendar,
  Clock,
  Users,
  DollarSign,
  CheckCircle,
  Phone,
  ArrowLeft,
  AlertCircle,
  Flag,
  XCircle,
  Check,
  X,
} from 'lucide-react';

export default function RideDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [ride, setRide] = useState<Ride | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');

  const fetchRide = async () => {
    if (!id) return;
    setIsLoading(true);
    try {
      const { ride } = await api.getRide(id);
      setRide(ride);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ride');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRide();
  }, [id]);

  const handleClaimSeat = async () => {
    if (!id) return;
    setActionLoading('claim');
    try {
      await api.claimSeat(id, 1);
      await fetchRide();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to claim seat');
    } finally {
      setActionLoading(null);
    }
  };

  const handleUpdateClaim = async (claimId: string, status: 'CONFIRMED' | 'REJECTED') => {
    if (!id) return;
    setActionLoading(claimId);
    try {
      await api.updateClaim(id, claimId, status);
      await fetchRide();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update claim');
    } finally {
      setActionLoading(null);
    }
  };

  const handleCancelRide = async () => {
    if (!id || !confirm('Are you sure you want to cancel this ride?')) return;
    setActionLoading('cancel');
    try {
      await api.cancelRide(id);
      navigate('/my-rides');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel ride');
    } finally {
      setActionLoading(null);
    }
  };

  const handleCancelSeatClaim = async () => {
    if (!id || !confirm('Are you sure you want to cancel your seat request?')) return;
    setActionLoading('cancel-claim');
    try {
      await api.cancelSeatClaim(id);
      await fetchRide();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel seat request');
    } finally {
      setActionLoading(null);
    }
  };

  const handleReport = async () => {
    if (!id || !reportReason.trim()) return;
    setActionLoading('report');
    try {
      await api.submitReport({
        reportedRideId: id,
        reason: reportReason,
      });
      setShowReportModal(false);
      setReportReason('');
      alert('Report submitted. Our team will review it.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report');
    } finally {
      setActionLoading(null);
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  };

  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto animate-pulse">
        <div className="h-8 bg-gray-200 rounded w-1/3 mb-4"></div>
        <div className="card p-6">
          <div className="h-6 bg-gray-200 rounded w-2/3 mb-4"></div>
          <div className="h-4 bg-gray-200 rounded w-1/2 mb-2"></div>
          <div className="h-4 bg-gray-200 rounded w-1/3"></div>
        </div>
      </div>
    );
  }

  if (error || !ride) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="card p-8 text-center">
          <AlertCircle className="mx-auto text-red-500 mb-4" size={48} />
          <h2 className="text-xl font-semibold text-gray-900 mb-2">
            {error || 'Ride not found'}
          </h2>
          <Link to="/rides" className="btn-primary mt-4">
            Back to Rides
          </Link>
        </div>
      </div>
    );
  }

  const isDriver = ride.isDriver;
  const userParticipation = ride.userParticipation;
  const canClaim = !isDriver && !userParticipation && ride.availableSeats > 0 && ride.status === 'ACTIVE';
  const pendingRequests = ride.participants?.filter((p) => p.status === 'PENDING') || [];
  const confirmedPassengers = ride.participants?.filter((p) => p.status === 'CONFIRMED') || [];

  return (
    <div className="max-w-3xl mx-auto animate-fade-in">
      {/* Back Button */}
      <Link
        to="/rides"
        className="inline-flex items-center gap-1 text-gray-600 hover:text-whitman-blue mb-4 transition-colors"
      >
        <ArrowLeft size={18} />
        Back to rides
      </Link>

      {/* Main Card */}
      <div className="card overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-whitman-blue to-primary-600 p-6 text-white">
          <div className="flex items-start gap-4">
            <div className="flex flex-col items-center">
              <div className="w-3 h-3 rounded-full bg-white"></div>
              <div className="w-0.5 h-12 bg-white/50"></div>
              <div className="w-3 h-3 rounded-full bg-whitman-gold"></div>
            </div>
            <div className="flex-1">
              <p className="text-primary-200 text-sm">{ride.origin}</p>
              <div className="my-2"></div>
              <p className="text-2xl font-semibold">{ride.destination}</p>
            </div>
          </div>
        </div>

        {/* Details */}
        <div className="p-6">
          {/* Status Badge */}
          {ride.status !== 'ACTIVE' && (
            <div className={`mb-4 px-3 py-2 rounded-lg text-sm font-medium ${
              ride.status === 'COMPLETED' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
            }`}>
              This ride has been {ride.status.toLowerCase()}
            </div>
          )}

          {/* Key Info */}
          <div className="grid sm:grid-cols-2 gap-4 mb-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-gray-100 rounded-lg">
                <Calendar className="text-gray-600" size={20} />
              </div>
              <div>
                <p className="text-sm text-gray-500">Date</p>
                <p className="font-medium">{formatDate(ride.departureDate)}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="p-2 bg-gray-100 rounded-lg">
                <Clock className="text-gray-600" size={20} />
              </div>
              <div>
                <p className="text-sm text-gray-500">Departure Time</p>
                <p className="font-medium">{ride.departureTime}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="p-2 bg-gray-100 rounded-lg">
                <Users className="text-gray-600" size={20} />
              </div>
              <div>
                <p className="text-sm text-gray-500">Available Seats</p>
                <p className="font-medium">
                  {ride.availableSeats} of {ride.totalSeats} available
                </p>
              </div>
            </div>
            {ride.contributionAmount && (
              <div className="flex items-center gap-3">
                <div className="p-2 bg-gray-100 rounded-lg">
                  <DollarSign className="text-gray-600" size={20} />
                </div>
                <div>
                  <p className="text-sm text-gray-500">Suggested Contribution</p>
                  <p className="font-medium">${ride.contributionAmount} per person</p>
                </div>
              </div>
            )}
          </div>

          {/* Notes */}
          {ride.notes && (
            <div className="mb-6">
              <h3 className="font-medium text-gray-900 mb-2">Notes from driver</h3>
              <p className="text-gray-600 bg-gray-50 p-3 rounded-lg">{ride.notes}</p>
            </div>
          )}

          {/* Driver Info */}
          <div className="border-t border-gray-100 pt-6 mb-6">
            <h3 className="font-medium text-gray-900 mb-3">Driver</h3>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-whitman-blue rounded-full flex items-center justify-center text-white font-semibold text-lg">
                  {ride.driver.name.charAt(0)}
                </div>
                <div>
                  <p className="font-medium text-gray-900 flex items-center gap-2">
                    {ride.driver.name}
                    {ride.driver.isVerified && (
                      <CheckCircle className="text-green-500" size={16} />
                    )}
                  </p>
                  <p className="text-sm text-gray-500">
                    {ride.driver.classYear && `Class of ${ride.driver.classYear}`}
                    {ride.driver.major && ` · ${ride.driver.major}`}
                  </p>
                </div>
              </div>
              {ride.driver.phone && (
                <a
                  href={`tel:${ride.driver.phone}`}
                  className="btn-secondary gap-2"
                >
                  <Phone size={16} />
                  Contact
                </a>
              )}
            </div>
          </div>

          {/* User Status / Actions */}
          {userParticipation && (
            <div className={`mb-6 p-4 rounded-lg ${
              userParticipation.status === 'CONFIRMED'
                ? 'bg-green-50 border border-green-200'
                : userParticipation.status === 'PENDING'
                ? 'bg-yellow-50 border border-yellow-200'
                : 'bg-red-50 border border-red-200'
            }`}>
              <p className={`font-medium ${
                userParticipation.status === 'CONFIRMED'
                  ? 'text-green-800'
                  : userParticipation.status === 'PENDING'
                  ? 'text-yellow-800'
                  : 'text-red-800'
              }`}>
                {userParticipation.status === 'CONFIRMED' && '✓ Your seat is confirmed!'}
                {userParticipation.status === 'PENDING' && '⏳ Your request is pending driver approval'}
                {userParticipation.status === 'REJECTED' && '✗ Your request was not accepted'}
              </p>
              {userParticipation.status !== 'REJECTED' && (
                <button
                  onClick={handleCancelSeatClaim}
                  disabled={actionLoading === 'cancel-claim'}
                  className="mt-3 text-sm font-medium text-red-600 hover:text-red-700 underline underline-offset-2 disabled:opacity-50"
                >
                  {actionLoading === 'cancel-claim' ? 'Canceling...' : 'Cancel my request'}
                </button>
              )}
            </div>
          )}

          {/* Claim Button */}
          {canClaim && (
            <button
              onClick={handleClaimSeat}
              disabled={actionLoading === 'claim'}
              className="btn-primary w-full py-3 mb-4"
            >
              {actionLoading === 'claim' ? 'Requesting...' : 'Request a Seat'}
            </button>
          )}

          {/* Driver: Pending Requests */}
          {isDriver && pendingRequests.length > 0 && (
            <div className="border-t border-gray-100 pt-6 mb-6">
              <h3 className="font-medium text-gray-900 mb-3">
                Pending Requests ({pendingRequests.length})
              </h3>
              <div className="space-y-3">
                {pendingRequests.map((participant) => (
                  <div
                    key={participant.id}
                    className="flex items-center justify-between p-3 bg-yellow-50 rounded-lg"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-whitman-blue rounded-full flex items-center justify-center text-white font-medium">
                        {participant.passenger.name.charAt(0)}
                      </div>
                      <div>
                        <p className="font-medium text-gray-900">{participant.passenger.name}</p>
                        <div className="flex items-center gap-2 text-sm text-gray-500">
                          <span>{participant.seatsRequested} seat{participant.seatsRequested > 1 ? 's' : ''}</span>
                          {participant.passenger.phone && (
                            <>
                              <span>•</span>
                              <a href={`tel:${participant.passenger.phone}`} className="flex items-center gap-1 hover:text-whitman-blue">
                                <Phone size={12} />
                                {participant.passenger.phone}
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleUpdateClaim(participant.id, 'CONFIRMED')}
                        disabled={actionLoading === participant.id}
                        className="btn bg-green-500 text-white hover:bg-green-600 p-2"
                        title="Accept"
                      >
                        <Check size={18} />
                      </button>
                      <button
                        onClick={() => handleUpdateClaim(participant.id, 'REJECTED')}
                        disabled={actionLoading === participant.id}
                        className="btn bg-red-500 text-white hover:bg-red-600 p-2"
                        title="Decline"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Driver: Confirmed Passengers */}
          {isDriver && confirmedPassengers.length > 0 && (
            <div className="border-t border-gray-100 pt-6 mb-6">
              <h3 className="font-medium text-gray-900 mb-3">
                Confirmed Passengers ({confirmedPassengers.length})
              </h3>
              <div className="space-y-3">
                {confirmedPassengers.map((participant) => (
                  <div
                    key={participant.id}
                    className="flex items-center justify-between p-3 bg-green-50 rounded-lg"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-whitman-blue rounded-full flex items-center justify-center text-white font-medium">
                        {participant.passenger.name.charAt(0)}
                      </div>
                      <div>
                        <p className="font-medium text-gray-900">{participant.passenger.name}</p>
                        <p className="text-sm text-gray-500">
                          {participant.seatsRequested} seat{participant.seatsRequested > 1 ? 's' : ''}
                        </p>
                      </div>
                    </div>
                    {participant.passenger.phone && (
                      <a
                        href={`tel:${participant.passenger.phone}`}
                        className="btn-ghost gap-1 text-sm"
                      >
                        <Phone size={14} />
                        {participant.passenger.phone}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actions Footer */}
          <div className="flex items-center justify-between pt-4 border-t border-gray-100">
            {isDriver && ride.status === 'ACTIVE' && (
              <button
                onClick={handleCancelRide}
                disabled={actionLoading === 'cancel'}
                className="btn text-red-600 hover:bg-red-50 gap-1"
              >
                <XCircle size={16} />
                Cancel Ride
              </button>
            )}
            <button
              onClick={() => setShowReportModal(true)}
              className="btn-ghost gap-1 text-sm ml-auto"
            >
              <Flag size={14} />
              Report an issue
            </button>
          </div>
        </div>
      </div>

      {/* Report Modal */}
      {showReportModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Report an Issue</h3>
            <textarea
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="input min-h-[100px] mb-4"
              placeholder="Please describe the issue..."
            />
            <div className="flex gap-3">
              <button
                onClick={() => setShowReportModal(false)}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>
              <button
                onClick={handleReport}
                disabled={!reportReason.trim() || actionLoading === 'report'}
                className="btn-primary flex-1"
              >
                {actionLoading === 'report' ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
