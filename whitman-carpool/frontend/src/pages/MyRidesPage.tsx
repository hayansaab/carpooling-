import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../utils/api';
import {
  Car,
  Users,
  Hand,
  Calendar,
  Clock,
  MapPin,
  CheckCircle,
  AlertCircle,
  ChevronRight,
} from 'lucide-react';

interface MyRidesData {
  driving: any[];
  riding: any[];
  requests: any[];
}

export default function MyRidesPage() {
  const [data, setData] = useState<MyRidesData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'driving' | 'riding' | 'requests'>('driving');

  useEffect(() => {
    const fetchData = async () => {
      try {
        const result = await api.getMyRides();
        setData(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load rides');
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, []);

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'CONFIRMED':
        return <span className="badge-confirmed">Confirmed</span>;
      case 'PENDING':
        return <span className="badge-pending">Pending</span>;
      case 'REJECTED':
        return <span className="badge bg-red-100 text-red-800">Rejected</span>;
      case 'ACTIVE':
        return <span className="badge bg-green-100 text-green-800">Active</span>;
      case 'COMPLETED':
        return <span className="badge bg-gray-100 text-gray-800">Completed</span>;
      case 'CANCELLED':
        return <span className="badge bg-red-100 text-red-800">Cancelled</span>;
      case 'OPEN':
        return <span className="badge bg-blue-100 text-blue-800">Open</span>;
      case 'FULFILLED':
        return <span className="badge-confirmed">Fulfilled</span>;
      default:
        return <span className="badge bg-gray-100 text-gray-800">{status}</span>;
    }
  };

  const tabs = [
    { id: 'driving' as const, label: 'Driving', icon: Car, count: data?.driving.length || 0 },
    { id: 'riding' as const, label: 'Riding', icon: Users, count: data?.riding.length || 0 },
    { id: 'requests' as const, label: 'My Requests', icon: Hand, count: data?.requests.length || 0 },
  ];

  const handleCancelRequest = async (id: string) => {
    if (!confirm('Are you sure you want to delete this request?')) return;
    try {
      await api.cancelRideRequest(id);
      // Reload data
      const result = await api.getMyRides();
      setData(result);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete request');
    }
  };

  if (isLoading) {
    return (
      <div className="animate-pulse">
        <div className="h-8 bg-gray-200 rounded w-1/3 mb-6"></div>
        <div className="flex gap-2 mb-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-10 bg-gray-200 rounded w-32"></div>
          ))}
        </div>
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="card p-4">
              <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
              <div className="h-3 bg-gray-200 rounded w-1/2"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card p-8 text-center">
        <AlertCircle className="mx-auto text-red-500 mb-4" size={48} />
        <h2 className="text-xl font-semibold text-gray-900 mb-2">{error}</h2>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <h1 className="font-display text-3xl font-bold text-whitman-blue mb-6">My Rides</h1>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
        {tabs.map(({ id, label, icon: Icon, count }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
              activeTab === id
                ? 'bg-whitman-blue text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100'
            }`}
          >
            <Icon size={18} />
            {label}
            {count > 0 && (
              <span
                className={`text-xs px-2 py-0.5 rounded-full ${
                  activeTab === id ? 'bg-white/20' : 'bg-gray-200'
                }`}
              >
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Content */}
      {activeTab === 'driving' && (
        <div className="space-y-4">
          {data?.driving.length === 0 ? (
            <div className="card p-8 text-center">
              <Car className="mx-auto text-gray-400 mb-4" size={48} />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">No rides posted</h3>
              <p className="text-gray-600 mb-4">
                You haven't offered any rides yet. Share your next trip!
              </p>
              <Link to="/post-ride" className="btn-primary">
                Post a Ride
              </Link>
            </div>
          ) : (
            data?.driving.map((ride) => {
              const pendingCount = ride.participants?.filter(
                (p: any) => p.status === 'PENDING'
              ).length || 0;
              const confirmedCount = ride.participants?.filter(
                (p: any) => p.status === 'CONFIRMED'
              ).length || 0;

              return (
                <Link
                  key={ride.id}
                  to={`/rides/${ride.id}`}
                  className="card-hover p-4 flex items-center gap-4"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <MapPin size={14} className="text-gray-400 shrink-0" />
                      <p className="font-medium text-gray-900 truncate">
                        {ride.origin} → {ride.destination}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
                      <span className="flex items-center gap-1">
                        <Calendar size={14} />
                        {formatDate(ride.departureDate)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock size={14} />
                        {ride.departureTime}
                      </span>
                      {getStatusBadge(ride.status)}
                    </div>
                    {(pendingCount > 0 || confirmedCount > 0) && (
                      <div className="flex gap-2 mt-2">
                        {pendingCount > 0 && (
                          <span className="badge-pending">
                            {pendingCount} pending request{pendingCount > 1 ? 's' : ''}
                          </span>
                        )}
                        {confirmedCount > 0 && (
                          <span className="badge-confirmed">
                            {confirmedCount} confirmed
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <ChevronRight className="text-gray-400 shrink-0" size={20} />
                </Link>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'riding' && (
        <div className="space-y-4">
          {data?.riding.length === 0 ? (
            <div className="card p-8 text-center">
              <Users className="mx-auto text-gray-400 mb-4" size={48} />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">No rides joined</h3>
              <p className="text-gray-600 mb-4">
                You haven't joined any rides yet. Browse available rides!
              </p>
              <Link to="/rides" className="btn-primary">
                Browse Rides
              </Link>
            </div>
          ) : (
            data?.riding.map((ride) => (
              <Link
                key={ride.id}
                to={`/rides/${ride.id}`}
                className="card-hover p-4 flex items-center gap-4"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <MapPin size={14} className="text-gray-400 shrink-0" />
                    <p className="font-medium text-gray-900 truncate">
                      {ride.origin} → {ride.destination}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
                    <span className="flex items-center gap-1">
                      <Calendar size={14} />
                      {formatDate(ride.departureDate)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock size={14} />
                      {ride.departureTime}
                    </span>
                    {getStatusBadge(ride.participationStatus)}
                  </div>
                  <p className="text-sm text-gray-500 mt-1">
                    Driver: {ride.driver.name}
                    {ride.driver.isVerified && (
                      <CheckCircle className="inline ml-1 text-green-500" size={12} />
                    )}
                  </p>
                </div>
                <ChevronRight className="text-gray-400 shrink-0" size={20} />
              </Link>
            ))
          )}
        </div>
      )}

      {activeTab === 'requests' && (
        <div className="space-y-4">
          {data?.requests.length === 0 ? (
            <div className="card p-8 text-center">
              <Hand className="mx-auto text-gray-400 mb-4" size={48} />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">No ride requests</h3>
              <p className="text-gray-600 mb-4">
                You haven't requested any rides yet.
              </p>
              <Link to="/requests" className="btn-primary">
                Request a Ride
              </Link>
            </div>
          ) : (
            data?.requests.map((request) => (
              <div key={request.id} className="card p-4">
                <div className="flex items-center gap-2 mb-1">
                  <MapPin size={14} className="text-gray-400" />
                  <p className="font-medium text-gray-900">
                    {request.origin} → {request.destination}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600 mb-2">
                  <span className="flex items-center gap-1">
                    <Calendar size={14} />
                    {formatDate(request.preferredDate)}
                  </span>
                  {getStatusBadge(request.status)}
                </div>
                {request.notes && (
                  <p className="text-sm text-gray-500">{request.notes}</p>
                )}
                <div className="flex justify-between items-center mt-2">
                  {request.fulfilledByRide ? (
                    <Link
                      to={`/rides/${request.fulfilledByRide.id}`}
                      className="text-sm text-whitman-blue hover:underline flex items-center gap-1"
                    >
                      View matched ride
                      <ChevronRight size={14} />
                    </Link>
                  ) : <div />}
                  {request.status !== 'CANCELLED' && (
                    <button
                      onClick={() => handleCancelRequest(request.id)}
                      className="text-sm text-red-600 hover:text-red-700 font-medium"
                    >
                      Delete Request
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
