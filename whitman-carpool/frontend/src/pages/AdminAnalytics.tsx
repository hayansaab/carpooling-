import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Leaf, RefreshCw, XCircle } from 'lucide-react';
import { api } from '../utils/api';
import { AdminStats, Feedback, FeedbackStatus, Report, ReportStatus } from '../types';
import { Alert, PageHeader } from '../components/ui';
import ModeratorRemoveDialog from '../components/ModeratorRemoveDialog';
import { formatRelative, formatShortDate, splitPlace } from '../utils/format';

const KIND_LABEL: Record<Feedback['kind'], string> = { BUG: 'Bug', IDEA: 'Idea', QUESTION: 'Question', OTHER: 'Other' };
const STATUS_LABEL: Record<FeedbackStatus, string> = { NEW: 'New', READ: 'Read', DONE: 'Resolved' };

// Feedback students sent through the duck assistant.
export function FeedbackInbox() {
  const [feedback, setFeedback] = useState<Feedback[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<FeedbackStatus | 'ALL'>('NEW');

  const load = async () => {
    setError('');
    try {
      const data = await api.getFeedback();
      setFeedback(data.feedback);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load feedback');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const setStatus = async (id: string, status: FeedbackStatus) => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await api.updateFeedback(id, status);
      setFeedback((list) => list?.map((f) => (f.id === id ? { ...f, status } : f)) ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update feedback');
    } finally { setSaving(false); }
  };

  const shown = feedback?.filter((f) => filter === 'ALL' || f.status === filter) ?? [];

  return (
    <section className="card p-6" aria-labelledby="feedback">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 id="feedback" className="text-subhead">
          Feedback
        </h2>
        <div role="group" aria-label="Show" className="inline-flex flex-wrap rounded-[12px] border border-line bg-surface p-1">
          {(['NEW', 'READ', 'DONE', 'ALL'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              aria-pressed={filter === s}
              className={`rounded-[9px] px-3 py-1.5 text-sm font-semibold ${
                filter === s ? 'bg-whitman-blue text-white' : 'text-ink-soft hover:text-whitman-blue'
              }`}
            >
              {s === 'ALL' ? 'All' : STATUS_LABEL[s]}
              {s === 'NEW' && feedback ? ` (${feedback.filter((f) => f.status === 'NEW').length})` : ''}
            </button>
          ))}
        </div>
      </div>
      {error && <Alert onRetry={load}>{error}</Alert>}
      {!feedback ? (
        !error && <div className="skeleton h-16 w-full" aria-hidden="true" />
      ) : shown.length === 0 ? (
        <p className="text-sm text-ink-soft">Nothing here.</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((f) => (
            <li key={f.id} className="py-4 first:pt-0 last:pb-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="rounded-full bg-whitman-gold px-2 py-0.5 text-xs font-semibold text-whitman-navy">
                  {KIND_LABEL[f.kind]}
                </span>
                {f.status === 'DONE' && <span className="inline-flex items-center gap-1 text-emerald-700"><Check size={16} aria-hidden="true" />Resolved</span>}
                <span className="font-semibold text-ink">{f.user.name}</span>
                <span className="text-ink-soft">{f.user.email}</span>
                <span className="text-ink-soft">· {formatRelative(f.createdAt)}</span>
                {f.page && <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-ink-soft">{f.page}</code>}
              </div>
              <p className="whitespace-pre-wrap text-ink">{f.message}</p>
              <div className="mt-2 flex gap-2">
                {(['NEW', 'READ', 'DONE'] as const)
                  .filter((s) => s !== f.status)
                  .map((s) => (
                    <button key={s} type="button" disabled={saving} onClick={() => setStatus(f.id, s)} className="btn-secondary min-h-[32px] px-3 text-sm">
                      {s === 'DONE' && <Check size={16} aria-hidden="true" />}Mark {STATUS_LABEL[s].toLowerCase()}
                    </button>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  PENDING: 'Pending',
  REVIEWED: 'Reviewed',
  RESOLVED: 'Resolved',
  DISMISSED: 'Dismissed',
};
const REPORT_ACTION_LABEL: Record<ReportStatus, string> = {
  PENDING: 'Reopen',
  REVIEWED: 'Mark reviewed',
  RESOLVED: 'Mark resolved',
  DISMISSED: 'Dismiss',
};

// What a report is about, and where to look at it. Users have no public
// profile page, so a reported user is shown by name and email only.
const TAKEN_DOWN = ['REMOVED', 'CANCELLED'];

// The post a report is about, if it's still up and an admin can take it down.
function removableTarget(report: Report): { noun: string; remove: (reason: string) => Promise<unknown> } | null {
  const { reportedRide: ride, reportedRequest: request, reportedListing: listing, reportedItem: item, reportedPost: post } = report;
  if (ride && ride.status === 'ACTIVE') return { noun: 'ride', remove: (reason) => api.cancelRide(ride.id, reason) };
  if (request && request.status !== 'CANCELLED') return { noun: 'request', remove: (reason) => api.cancelRideRequest(request.id, reason) };
  if (listing && !TAKEN_DOWN.includes(listing.status)) return { noun: 'listing', remove: (reason) => api.removeListing(listing.id, reason) };
  if (item && !TAKEN_DOWN.includes(item.status)) return { noun: 'item', remove: (reason) => api.removeItem(item.id, reason) };
  if (post && !TAKEN_DOWN.includes(post.status)) return { noun: 'post', remove: (reason) => api.removeLostFoundPost(post.id, reason) };
  return null;
}

function ReportTarget({ report }: { report: Report }) {
  const { reportedRide: ride, reportedRequest: request, reportedListing: listing, reportedItem: item, reportedPost: post, reportedUser: user } = report;
  const targets: { kind: string; label: string; to?: string; down?: boolean }[] = [];
  if (ride)
    targets.push({
      kind: 'Ride',
      label: `${splitPlace(ride.origin).name} → ${splitPlace(ride.destination).name}, ${formatShortDate(ride.departureDate)}`,
      to: `/rides/${ride.id}`,
      down: ride.status === 'CANCELLED',
    });
  if (request)
    targets.push({
      kind: 'Ride request',
      label: `${splitPlace(request.origin).name} → ${splitPlace(request.destination).name}, ${formatShortDate(request.preferredDate)}`,
      to: '/rides?view=requests',
      down: request.status === 'CANCELLED',
    });
  if (listing) targets.push({ kind: 'Housing', label: listing.title, to: `/housing/${listing.id}`, down: TAKEN_DOWN.includes(listing.status) });
  if (item) targets.push({ kind: 'Marketplace', label: item.title, to: `/marketplace/${item.id}`, down: TAKEN_DOWN.includes(item.status) });
  if (post) targets.push({ kind: 'Lost & found', label: post.title, to: `/lost-found/${post.id}`, down: TAKEN_DOWN.includes(post.status) });
  if (user) targets.push({ kind: 'User', label: `${user.name} (${user.email})` });

  if (targets.length === 0) return <p className="text-sm text-ink-soft">The reported post has since been deleted.</p>;
  return (
    <ul className="space-y-0.5 text-sm">
      {targets.map((t) => (
        <li key={t.kind}>
          <span className="text-ink-soft">{t.kind}: </span>
          {t.to ? (
            <Link to={t.to} className="link">
              {t.label}
            </Link>
          ) : (
            <span className="text-ink">{t.label}</span>
          )}
          {t.down && <span className="ml-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">Taken down</span>}
        </li>
      ))}
    </ul>
  );
}

// Reports students filed from a ride, listing, item or lost & found post.
export function ReportsInbox() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<ReportStatus | 'ALL'>('PENDING');
  const [removing, setRemoving] = useState<Report | null>(null);
  const [notice, setNotice] = useState('');
  const removal = removing ? removableTarget(removing) : null;

  const handleRemove = async (reason: string) => {
    if (!removal) return;
    setSaving(true);
    setError('');
    try {
      await removal.remove(reason);
      setNotice(`The ${removal.noun} was taken down, its owner was notified, and its open reports were resolved.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove it');
    } finally {
      setSaving(false);
      setRemoving(null);
    }
  };

  const load = async () => {
    setError('');
    try {
      const data = await api.getReports('all');
      setReports(data.reports);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reports');
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Optimistic: move the report now, put it back if the save fails.
  const setStatus = async (id: string, status: ReportStatus) => {
    if (saving) return;
    const previous = reports?.find((r) => r.id === id)?.status;
    if (!previous) return;
    setSaving(true);
    setError('');
    setReports((list) => list?.map((r) => (r.id === id ? { ...r, status } : r)) ?? null);
    try {
      await api.updateReport(id, status);
    } catch (err) {
      setReports((list) => list?.map((r) => (r.id === id ? { ...r, status: previous } : r)) ?? null);
      setError(err instanceof Error ? err.message : 'Failed to update report');
    } finally { setSaving(false); }
  };

  const shown = reports?.filter((r) => filter === 'ALL' || r.status === filter) ?? [];

  return (
    <section className="card p-6" aria-labelledby="reports">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 id="reports" className="text-subhead">
          Reports
        </h2>
        <div role="group" aria-label="Show" className="inline-flex flex-wrap rounded-[12px] border border-line bg-surface p-1">
          {(['PENDING', 'REVIEWED', 'RESOLVED', 'DISMISSED', 'ALL'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              aria-pressed={filter === s}
              className={`rounded-[9px] px-3 py-1.5 text-sm font-semibold ${
                filter === s ? 'bg-whitman-blue text-white' : 'text-ink-soft hover:text-whitman-blue'
              }`}
            >
              {s === 'ALL' ? 'All' : REPORT_STATUS_LABEL[s]}
              {s === 'PENDING' && reports ? ` (${reports.filter((r) => r.status === 'PENDING').length})` : ''}
            </button>
          ))}
        </div>
      </div>
      {error && <Alert onRetry={load}>{error}</Alert>}
      {notice && <Alert tone="success" onDismiss={() => setNotice('')}>{notice}</Alert>}
      {!reports ? (
        !error && <div className="skeleton h-16 w-full" aria-hidden="true" />
      ) : shown.length === 0 ? (
        <p className="text-sm text-ink-soft">Nothing here.</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((r) => (
            <li key={r.id} className="py-4 first:pt-0 last:pb-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="rounded-full bg-whitman-gold px-2 py-0.5 text-xs font-semibold text-whitman-navy">
                  {r.status === 'RESOLVED' && <Check size={14} className="mr-1 inline" aria-hidden="true" />}{REPORT_STATUS_LABEL[r.status]}
                </span>
                <span className="font-semibold text-ink">{r.reporter.name}</span>
                <span className="text-ink-soft">{r.reporter.email}</span>
                <span className="text-ink-soft">· {formatRelative(r.createdAt)}</span>
              </div>
              <ReportTarget report={r} />
              <p className="mt-2 whitespace-pre-wrap text-ink">{r.reason}</p>
              {r.description && <p className="mt-1 whitespace-pre-wrap text-sm text-ink-soft">{r.description}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {removableTarget(r) && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setRemoving(r)}
                    className="btn min-h-[32px] bg-[#B91C1C] px-3 text-sm text-white hover:bg-[#991B1B]"
                  >
                    <XCircle size={16} aria-hidden="true" />
                    Remove {removableTarget(r)!.noun}
                  </button>
                )}
                {(['REVIEWED', 'RESOLVED', 'DISMISSED', 'PENDING'] as const)
                  .filter((s) => s !== r.status)
                  .map((s) => (
                    <button key={s} type="button" disabled={saving} onClick={() => setStatus(r.id, s)} className="btn-secondary min-h-[32px] px-3 text-sm">
                      {s === 'RESOLVED' && <Check size={16} aria-hidden="true" />}{REPORT_ACTION_LABEL[s]}
                    </button>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ModeratorRemoveDialog
        open={removal !== null}
        title={`Remove this ${removal?.noun ?? 'post'}?`}
        description="It's taken down for everyone, its owner is notified with your reason, and open reports about it are marked resolved."
        confirmLabel={`Remove ${removal?.noun ?? 'post'}`}
        busy={saving}
        onConfirm={handleRemove}
        onCancel={() => setRemoving(null)}
      />
    </section>
  );
}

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

export default function AdminAnalytics() {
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
      title="Analytics"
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
    { label: 'Members', value: stats.overview.totalUsers },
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
    { label: 'New feedback', value: stats.overview.newFeedback ?? 0 },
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
