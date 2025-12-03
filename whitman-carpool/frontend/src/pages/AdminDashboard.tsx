import { useState, useEffect } from 'react';
import { api } from '../utils/api';
import { AdminStats } from '../types';
import {
  BarChart3,
  Users,
  Car,
  TrendingUp,
  Leaf,
  TreePine,
  MapPin,
  Calendar,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';

export default function AdminDashboard() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchStats = async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await api.getAdminStats();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load statistics');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  if (isLoading) {
    return (
      <div className="animate-pulse space-y-6">
        <div className="h-8 bg-gray-200 rounded w-1/3"></div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="card p-6">
              <div className="h-4 bg-gray-200 rounded w-1/2 mb-2"></div>
              <div className="h-8 bg-gray-200 rounded w-3/4"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card p-8 text-center">
        <AlertTriangle className="mx-auto text-red-500 mb-4" size={48} />
        <h2 className="text-xl font-semibold text-gray-900 mb-2">{error}</h2>
        <button onClick={fetchStats} className="btn-primary mt-4 gap-2">
          <RefreshCw size={16} />
          Retry
        </button>
      </div>
    );
  }

  if (!stats) return null;

  return (
    <div className="animate-fade-in space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-whitman-blue">Admin Dashboard</h1>
          <p className="text-gray-600 mt-1">Platform metrics and sustainability impact</p>
        </div>
        <button onClick={fetchStats} className="btn-secondary gap-2">
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      {/* Overview Stats */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-6">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-blue-100 rounded-lg">
              <Users className="text-blue-600" size={20} />
            </div>
            <span className="text-sm text-gray-500">Total Users</span>
          </div>
          <p className="text-3xl font-bold text-gray-900">{stats.overview.totalUsers}</p>
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-green-100 rounded-lg">
              <Car className="text-green-600" size={20} />
            </div>
            <span className="text-sm text-gray-500">Total Rides</span>
          </div>
          <p className="text-3xl font-bold text-gray-900">{stats.overview.totalRides}</p>
          <p className="text-sm text-gray-500 mt-1">{stats.overview.activeRides} active</p>
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-purple-100 rounded-lg">
              <TrendingUp className="text-purple-600" size={20} />
            </div>
            <span className="text-sm text-gray-500">Seat Fill Rate</span>
          </div>
          <p className="text-3xl font-bold text-gray-900">{stats.seats.fillRate}%</p>
          <p className="text-sm text-gray-500 mt-1">
            {stats.seats.filled} of {stats.seats.totalOffered} seats
          </p>
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 bg-yellow-100 rounded-lg">
              <AlertTriangle className="text-yellow-600" size={20} />
            </div>
            <span className="text-sm text-gray-500">Pending Reports</span>
          </div>
          <p className="text-3xl font-bold text-gray-900">{stats.overview.pendingReports}</p>
        </div>
      </div>

      {/* Sustainability Section */}
      <div className="card overflow-hidden">
        <div className="bg-gradient-to-r from-green-600 to-emerald-600 p-6">
          <div className="flex items-center gap-3 text-white">
            <Leaf size={28} />
            <div>
              <h2 className="text-xl font-semibold">Sustainability Impact</h2>
              <p className="text-green-100">Environmental benefits from carpooling</p>
            </div>
          </div>
        </div>
        <div className="p-6">
          <div className="grid sm:grid-cols-3 gap-6">
            <div className="text-center">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-green-100 rounded-full mb-3">
                <Car className="text-green-600" size={28} />
              </div>
              <p className="text-3xl font-bold text-gray-900">
                {stats.sustainability.vehicleMilesSaved.toLocaleString()}
              </p>
              <p className="text-sm text-gray-500">Vehicle Miles Saved</p>
            </div>

            <div className="text-center">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-green-100 rounded-full mb-3">
                <Leaf className="text-green-600" size={28} />
              </div>
              <p className="text-3xl font-bold text-gray-900">
                {stats.sustainability.co2AvoidedKg.toLocaleString()}
              </p>
              <p className="text-sm text-gray-500">kg CO₂ Avoided</p>
              <p className="text-xs text-gray-400 mt-1">
                ({stats.sustainability.co2AvoidedLbs.toLocaleString()} lbs)
              </p>
            </div>

            <div className="text-center">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-green-100 rounded-full mb-3">
                <TreePine className="text-green-600" size={28} />
              </div>
              <p className="text-3xl font-bold text-gray-900">
                {stats.sustainability.equivalentTreesPlanted}
              </p>
              <p className="text-sm text-gray-500">Equivalent Trees Planted</p>
              <p className="text-xs text-gray-400 mt-1">(annual absorption)</p>
            </div>
          </div>
        </div>
      </div>

      {/* Two Column Section */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Top Destinations */}
        <div className="card p-6">
          <div className="flex items-center gap-2 mb-4">
            <MapPin className="text-whitman-blue" size={20} />
            <h3 className="font-semibold text-gray-900">Top Destinations</h3>
          </div>
          {stats.topDestinations.length === 0 ? (
            <p className="text-gray-500 text-sm">No data yet</p>
          ) : (
            <div className="space-y-3">
              {stats.topDestinations.slice(0, 5).map((dest, i) => (
                <div key={dest.destination} className="flex items-center gap-3">
                  <span className="text-sm font-medium text-gray-400 w-4">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {dest.destination}
                    </p>
                    <div className="h-2 bg-gray-100 rounded-full mt-1 overflow-hidden">
                      <div
                        className="h-full bg-whitman-blue rounded-full"
                        style={{
                          width: `${(dest.count / stats.topDestinations[0].count) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                  <span className="text-sm text-gray-500">{dest.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Peak Travel Dates */}
        <div className="card p-6">
          <div className="flex items-center gap-2 mb-4">
            <Calendar className="text-whitman-blue" size={20} />
            <h3 className="font-semibold text-gray-900">Peak Travel Dates</h3>
          </div>
          {stats.peakDates.length === 0 ? (
            <p className="text-gray-500 text-sm">No data yet</p>
          ) : (
            <div className="space-y-3">
              {stats.peakDates.slice(0, 5).map((date, i) => {
                const formattedDate = new Date(date.date).toLocaleDateString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                });
                return (
                  <div key={date.date} className="flex items-center gap-3">
                    <span className="text-sm font-medium text-gray-400 w-4">{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{formattedDate}</p>
                      <div className="h-2 bg-gray-100 rounded-full mt-1 overflow-hidden">
                        <div
                          className="h-full bg-whitman-gold rounded-full"
                          style={{
                            width: `${(date.count / stats.peakDates[0].count) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                    <span className="text-sm text-gray-500">{date.count} rides</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Monthly Trends */}
      <div className="card p-6">
        <div className="flex items-center gap-2 mb-4">
          <BarChart3 className="text-whitman-blue" size={20} />
          <h3 className="font-semibold text-gray-900">Monthly Ride Trends</h3>
        </div>
        {stats.monthlyTrends.length === 0 ? (
          <p className="text-gray-500 text-sm">No data yet</p>
        ) : (
          <div className="flex items-end gap-2 h-40">
            {stats.monthlyTrends.map((month) => {
              const maxCount = Math.max(...stats.monthlyTrends.map((m) => m.count));
              const height = maxCount > 0 ? (month.count / maxCount) * 100 : 0;
              const [year, monthNum] = month.month.split('-');
              const monthLabel = new Date(parseInt(year), parseInt(monthNum) - 1).toLocaleDateString(
                'en-US',
                { month: 'short' }
              );

              return (
                <div key={month.month} className="flex-1 flex flex-col items-center gap-1">
                  <span className="text-xs text-gray-500">{month.count}</span>
                  <div
                    className="w-full bg-whitman-blue rounded-t"
                    style={{ height: `${Math.max(height, 4)}%` }}
                  />
                  <span className="text-xs text-gray-500">{monthLabel}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Data Note */}
      <p className="text-sm text-gray-500 text-center">
        Sustainability calculations based on EPA emission factor of 0.404 kg CO₂ per vehicle mile.
        Tree equivalent based on EPA estimate of 21.77 kg CO₂ absorbed per tree per year.
      </p>
    </div>
  );
}
