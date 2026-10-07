import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, CalendarDays, Hand, Plus } from 'lucide-react';
import { api } from '../utils/api';
import { RideRequest } from '../types';
import { formatShortDate } from '../utils/format';
import { Alert, Avatar, Dialog, EmptyState, PageHeader, RouteLine, Spinner, StatusBadge } from '../components/ui';

interface RideRequestsPageProps {
  // When rendered inside Browse as a toggleable panel
  embedded?: boolean;
  onOfferRide?: (request: RideRequest) => void;
}

export default function RideRequestsPage({ embedded = false, onOfferRide }: RideRequestsPageProps = {}) {
  const [requests, setRequests] = useState<RideRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Form state
  const [origin, setOrigin] = useState('Whitman College');
  const [destination, setDestination] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [flexibleDates, setFlexibleDates] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const destinationRef = useRef<HTMLInputElement>(null);

  const fetchRequests = async () => {
    setIsLoading(true);
    setError('');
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

  const openCreate = () => {
    setFormError('');
    setShowCreateModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setFormError('');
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
      setNotice('Request posted. Drivers heading your way can now see it.');
      fetchRequests();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create request');
    } finally {
      setIsSubmitting(false);
    }
  };

  const today = new Date().toISOString().split('T')[0];

  return (
    <div>
      {/* When embedded, the Browse page header shows the title instead */}
      {embedded ? (
        <div className="mb-6 flex sm:justify-end">
          <button type="button" onClick={openCreate} className="btn-primary">
            <Plus size={18} aria-hidden="true" />
            Request a ride
          </button>
        </div>
      ) : (
        <PageHeader
          title="Ride requests"
          description="Students who still need a ride. If you’re driving their way, offer them a seat."
          actions={
            <button type="button" onClick={openCreate} className="btn-primary">
              <Plus size={18} aria-hidden="true" />
              Request a ride
            </button>
          }
        />
      )}

      <div className="mb-6 space-y-3 empty:hidden">
        {notice && (
          <Alert tone="success" onDismiss={() => setNotice('')}>
            {notice}
          </Alert>
        )}
        {error && <Alert onRetry={fetchRequests}>{error}</Alert>}
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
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
        <EmptyState
          icon={<Hand size={22} />}
          title="No open requests"
          action={
            <button type="button" onClick={openCreate} className="btn-primary">
              Request a ride
            </button>
          }
        >
          Can’t find a ride on the Browse page? Post where you’re headed and when.
        </EmptyState>
      ) : (
        <ul className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                {request.status === 'OPEN' && onOfferRide ? (
                  <button
                    type="button"
                    onClick={() => onOfferRide(request)}
                    className="btn-secondary min-h-[40px] shrink-0 px-3 text-sm"
                    aria-label={`Offer ${request.requester.name} a ride`}
                  >
                    Offer a ride
                  </button>
                ) : request.status === 'OPEN' && (
                  <Link
                    to="/post-ride"
                    state={{ request }}
                    className="btn-secondary min-h-[40px] shrink-0 px-3 text-sm"
                    aria-label={`Offer ${request.requester.name} a ride`}
                  >
                    Offer a ride
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={showCreateModal}
        onClose={() => !isSubmitting && setShowCreateModal(false)}
        title="Request a ride"
        description="Drivers will see where you’re headed and when."
        initialFocusRef={destinationRef}
      >
        {formError && <Alert className="mb-5">{formError}</Alert>}
        <form onSubmit={handleSubmit} className="space-y-5" aria-busy={isSubmitting}>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="req-origin">
                Leaving from
              </label>
              <input
                id="req-origin"
                type="text"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                className="input"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="req-destination">
                Going to
              </label>
              <input
                ref={destinationRef}
                id="req-destination"
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                className="input"
                placeholder="Seattle, PDX…"
                required
              />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="req-date">
              Preferred date
            </label>
            <input
              id="req-date"
              type="date"
              value={preferredDate}
              onChange={(e) => setPreferredDate(e.target.value)}
              min={today}
              className="input"
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="req-flex">
              Flexibility <span className="font-normal text-ink-soft">(optional)</span>
            </label>
            <input
              id="req-flex"
              type="text"
              value={flexibleDates}
              onChange={(e) => setFlexibleDates(e.target.value)}
              className="input"
              placeholder="Friday or Saturday works"
            />
          </div>

          <div>
            <label className="label" htmlFor="req-notes">
              Notes <span className="font-normal text-ink-soft">(optional)</span>
            </label>
            <textarea
              id="req-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="input min-h-[88px] resize-y"
              placeholder="One suitcase, any time of day"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              disabled={isSubmitting}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting} className="btn-primary">
              {isSubmitting && <Spinner />}
              {isSubmitting ? 'Posting…' : 'Post request'}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
