import { useEffect, useState } from 'react';
import { Leaf, RefreshCw } from 'lucide-react';
import { api } from '../utils/api';
import { AdminStats } from '../types';
import { Alert, PageHeader } from '../components/ui';

function BarList({
  rows,
  color,
  empty = 'No data yet',
}: {
  rows: { label: string; count: number; suffix?: string }[];
  color: string;
  empty?: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-ink-soft">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <ol className="space-y-4">
      {rows.map((row) => (
        <li key={row.label}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-semibold text-ink">{row.label}</span>
            <span className="shrink-0 text-ink-soft">
              {row.count}
              {row.suffix}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full origin-left rounded-full ${color} animate-[grow_600ms_var(--ease-out)_backwards]`}
              style={{ width: `${(row.count / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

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

  const header = (
    <PageHeader
      title="Admin dashboard"
      description="Platform activity and sustainability impact."
      actions={
        <button type="button" onClick={fetchStats} disabled={isLoading} className="btn-secondary">
          <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} aria-hidden="true" />
          Refresh
        </button>
      }
    />
  );

  if (isLoading && !stats) {
    return (
      <div>
        {header}
        <div className="card grid grid-cols-2 lg:grid-cols-3" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="p-6">
              <div className="skeleton mb-3 h-4 w-24" />
              <div className="skeleton h-8 w-16" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error && !stats) {
    return (
      <div>
        {header}
        <Alert onRetry={fetchStats}>{error}</Alert>
      </div>
    );
  }

  if (!stats) return null;

  const overview = [
    { label: 'Students', value: stats.overview.totalUsers },
    { label: 'Rides posted', value: stats.overview.totalRides, note: `${stats.overview.activeRides} active` },
    {
      label: 'Seat fill rate',
      value: `${stats.seats.fillRate}%`,
      note: `${stats.seats.filled} of ${stats.seats.totalOffered} seats`,
    },
    {
      label: 'Housing listings',
      value: stats.overview.totalListings,
      note: `${stats.overview.activeListings} active, ${stats.overview.totalInquiries} inquiries`,
    },
    {
      label: 'Marketplace items',
      value: stats.overview.totalItems,
      note: `${stats.overview.activeItems} listed, ${stats.overview.soldItems} sold, ${stats.overview.totalOffers} offers`,
    },
    {
      label: 'Lost & found posts',
      value: stats.overview.totalLostFound,
      note: `${stats.overview.activeLostFound} open, ${stats.overview.resolvedLostFound} resolved`,
    },
    { label: 'Open reports', value: stats.overview.pendingReports },
  ];

  const months = stats.monthlyTrends;
  const maxMonth = Math.max(...months.map((m) => m.count), 1);

  return (
    <div className="space-y-6">
      {header}
      {error && <Alert onRetry={fetchStats}>{error}</Alert>}

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-panel bg-line shadow-card lg:grid-cols-3">
        {overview.map((item) => (
          <div key={item.label} className="bg-surface p-5 sm:p-6">
            <dt className="text-sm text-ink-soft">{item.label}</dt>
            <dd className="mt-1 text-[1.75rem] font-bold leading-tight text-whitman-blue">{item.value}</dd>
            {item.note && <dd className="text-sm text-ink-soft">{item.note}</dd>}
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-6" aria-labelledby="top-dest">
          <h2 id="top-dest" className="mb-5 text-subhead">
            Top destinations
          </h2>
          <BarList
            color="bg-whitman-fill"
            rows={stats.topDestinations.slice(0, 5).map((d) => ({ label: d.destination, count: d.count }))}
          />
        </section>

        <section className="card p-6" aria-labelledby="peak-dates">
          <h2 id="peak-dates" className="mb-5 text-subhead">
            Busiest travel days
          </h2>
          <BarList
            color="bg-whitman-gold"
            rows={stats.peakDates.slice(0, 5).map((d) => ({
              label: new Date(d.date).toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              }),
              count: d.count,
              suffix: d.count === 1 ? ' ride' : ' rides',
            }))}
          />
        </section>
      </div>

      <section className="card p-6" aria-labelledby="monthly">
        <h2 id="monthly" className="mb-5 text-subhead">
          Rides per month
        </h2>
        {months.length === 0 ? (
          <p className="text-sm text-ink-soft">No data yet</p>
        ) : (
          <div className="flex h-48 items-stretch gap-2">
            {months.map((month) => {
              const [year, monthNum] = month.month.split('-');
              const label = new Date(parseInt(year), parseInt(monthNum) - 1).toLocaleDateString('en-US', {
                month: 'short',
              });
              return (
                <div key={month.month} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className="flex w-full flex-1 flex-col items-center justify-end gap-1 border-b border-line">
                    <span className="text-xs font-semibold text-ink-soft">{month.count}</span>
                    <div
                      className="w-full max-w-[48px] origin-bottom rounded-t-md bg-whitman-fill animate-[rise_600ms_var(--ease-out)_backwards]"
                      style={{ height: `${Math.max((month.count / maxMonth) * 85, 2)}%` }}
                    />
                  </div>
                  <span className="text-xs text-ink-soft">{label}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="card p-6" aria-labelledby="impact">
        <div className="mb-5 flex items-center gap-2.5">
          <Leaf size={20} className="text-emerald-700" aria-hidden="true" />
          <h2 id="impact" className="text-subhead">
            Sustainability impact
          </h2>
        </div>
        <dl className="grid gap-6 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-ink-soft">Vehicle miles saved</dt>
            <dd className="mt-1 text-[1.75rem] font-bold leading-tight text-emerald-800">
              {stats.sustainability.vehicleMilesSaved.toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-ink-soft">CO₂ avoided</dt>
            <dd className="mt-1 text-[1.75rem] font-bold leading-tight text-emerald-800">
              {stats.sustainability.co2AvoidedKg.toLocaleString()} kg
            </dd>
            <dd className="text-sm text-ink-soft">{stats.sustainability.co2AvoidedLbs.toLocaleString()} lbs</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-soft">Equivalent trees planted</dt>
            <dd className="mt-1 text-[1.75rem] font-bold leading-tight text-emerald-800">
              {stats.sustainability.equivalentTreesPlanted}
            </dd>
            <dd className="text-sm text-ink-soft">One year of absorption</dd>
          </div>
        </dl>
        <p className="mt-6 border-t border-line pt-4 text-sm text-ink-soft">
          Based on the EPA factor of 0.404 kg CO₂ per vehicle mile and 21.77 kg CO₂ absorbed per tree per year.
        </p>
      </section>
    </div>
  );
}
