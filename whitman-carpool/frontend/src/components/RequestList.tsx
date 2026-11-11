import { useEffect, useRef, useState } from 'react';
import { BadgeCheck, CalendarDays, Flag, Hand, Search, XCircle } from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { RideRequest } from '../types';
import { formatShortDate, plural } from '../utils/format';
import { Alert, Avatar, Dialog, EmptyState, RouteLine, Spinner, StatusBadge } from './ui';
import ModeratorRemoveDialog from './ModeratorRemoveDialog';
import ReportReasonField, { reportReasonValid } from './ReportReasonField';

export interface RequestFilters {
  origin: string;
  destination: string;
  dateFrom: string;
  dateTo: string;
}

interface RequestListProps {
  filters: RequestFilters;
  // Bumped by Home after a new request is posted, to reload the list
  refreshKey: number;
  onOfferRide: (request: RideRequest) => void;
  onClearFilters: () => void;
}

/** Open ride requests, shown on Home's Requests view. */
export default function RequestList({ filters, refreshKey, onOfferRide, onClearFilters }: RequestListProps) {
  const { user } = useAuth();
  const [requests, setRequests] = useState<RideRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reporting, setReporting] = useState<RideRequest | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [removing, setRemoving] = useState<RideRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const reportRef = useRef<HTMLTextAreaElement>(null);

  const { origin, destination, dateFrom, dateTo } = filters;
  const applied = Boolean(origin || destination || dateFrom || dateTo);

  const fetchRequests = async () => {
    setIsLoading(true);
    setError('');
    try {
      const { requests } = await api.getRideRequests({
        destination: destination || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      });
      // The API doesn't filter by origin, so that one is matched here.
      const from = origin.trim().toLowerCase();
      setRequests(from ? requests.filter((r: RideRequest) => r.origin.toLowerCase().includes(from)) : requests);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load requests');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, [origin, destination, dateFrom, dateTo, refreshKey]);

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reporting || !reportReasonValid(reportReason)) return;
    setBusy(true);
    setActionError('');
    try {
      await api.submitReport({ reportedRequestId: reporting.id, reason: reportReason.trim() });
      setReporting(null);
      setReportReason('');
      setNotice('Report sent. A Quack admin will review it.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to submit report');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (reason: string) => {
    if (!removing) return;
    setBusy(true);
    setActionError('');
    try {
      await api.cancelRideRequest(removing.id, reason);
      setRemoving(null);
      setNotice('Request removed. The requester was notified.');
      await fetchRequests();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove request');
      setRemoving(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {error && (
        <Alert className="mb-6" onRetry={fetchRequests}>
          {error}
        </Alert>
      )}
      {actionError && (
        <Alert className="mb-6" onDismiss={() => setActionError('')}>
          {actionError}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" className="mb-6" onDismiss={() => setNotice('')}>
          {notice}
        </Alert>
      )}

      <p className="sr-only" aria-live="polite">
        {isLoading ? 'Loading requests' : error ? '' : `${plural(requests.length, 'request')} found`}
      </p>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="card p-5">
              <div className="skeleton mb-5 h-5 w-24" />
              <div className="skeleton mb-3 h-4 w-32" />
              <div className="skeleton h-6 w-44" />
              <div className="mt-5 flex items-center gap-3 border-t border-line pt-4">
                <div className="skeleton h-8 w-8 rounded-full" />
                <div className="skeleton h-4 w-24" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? null : requests.length === 0 ? (
        applied ? (
          <EmptyState
            icon={<Search size={22} />}
            title="No requests match those filters"
            action={
              <button type="button" onClick={onClearFilters} className="btn-secondary">
                Clear filters
              </button>
            }
          >
            Try a wider date range or a different place.
          </EmptyState>
        ) : (
          <EmptyState icon={<Hand size={22} />} title="No open requests">
            Students who need a ride will show up here.
          </EmptyState>
        )
      ) : (
        <ul className="stagger grid gap-4 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
          {requests.map((request, i) => (
            <li
              key={request.id}
              className="card flex flex-col p-5"
              style={{ '--i': i } as React.CSSProperties}
            >
              <div className="mb-4 flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 font-bold text-whitman-blue">
                  <CalendarDays size={17} aria-hidden="true" />
                  {formatShortDate(request.preferredDate)}
                </p>
                {request.status !== 'OPEN' && <StatusBadge status={request.status} />}
              </div>

              <RouteLine origin={request.origin} destination={request.destination} />

              {(request.flexibleDates || request.notes) && (
                <div className="mt-4 space-y-1 text-sm text-ink-soft">
                  {request.flexibleDates && <p>Flexible: {request.flexibleDates}</p>}
                  {request.notes && <p className="line-clamp-2">{request.notes}</p>}
                </div>
              )}

              <div className="min-h-5 flex-1" />
              <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={request.requester.name} src={request.requester.avatarUrl} size="sm" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-sm font-semibold text-ink">
                      <span className="truncate">{request.requester.name}</span>
                      {request.requester.isVerified && (
                        <BadgeCheck size={15} className="shrink-0 text-sky" aria-label="Verified Whitman account" />
                      )}
                    </p>
                    {request.requester.classYear && (
                      <p className="text-xs text-ink-soft">Class of {request.requester.classYear}</p>
                    )}
                  </div>
                </div>
                {request.requesterId === user?.id ? (
                  <span className="badge shrink-0 bg-sky-50 text-sky">Your request</span>
                ) : request.status === 'OPEN' && (
                  <button
                    type="button"
                    onClick={() => onOfferRide(request)}
                    className="btn-secondary min-h-[40px] shrink-0 px-3 text-sm"
                    aria-label={`Offer ${request.requester.name} a ride`}
                  >
                    Offer a ride
                  </button>
                )}
              </div>
              {request.requesterId !== user?.id && (
                <div className="-mb-2 mt-2 flex flex-wrap justify-end gap-1">
                  <button type="button" onClick={() => setReporting(request)} className="btn-ghost min-h-[32px] px-2 text-xs">
                    <Flag size={13} aria-hidden="true" />
                    Report
                  </button>
                  {user?.isAdmin && (
                    <button
                      type="button"
                      onClick={() => setRemoving(request)}
                      className="btn-ghost min-h-[32px] px-2 text-xs text-red-700 hover:bg-red-50 hover:text-red-800"
                    >
                      <XCircle size={13} aria-hidden="true" />
                      Remove as admin
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={reporting !== null}
        onClose={() => setReporting(null)}
        title="Report this request"
        description="Tell us what happened. Reports go to Quack admins, not the requester."
        initialFocusRef={reportRef}
      >
        <form onSubmit={handleReport}>
          <ReportReasonField value={reportReason} onChange={setReportReason} inputRef={reportRef} />
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setReporting(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={!reportReasonValid(reportReason) || busy} className="btn-primary">
              {busy && <Spinner />}
              Send report
            </button>
          </div>
        </form>
      </Dialog>
      <ModeratorRemoveDialog
        open={removing !== null}
        title="Remove this request?"
        description="It comes off the board and any pending offers are declined. The requester is notified with your reason."
        confirmLabel="Remove request"
        busy={busy}
        onConfirm={handleRemove}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
