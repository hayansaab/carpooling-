import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock3,
  Flag,
  Hourglass,
  Phone,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../utils/api';
import { Ride, RideParticipant } from '../types';
import { formatLongDate, plural } from '../utils/format';
import { formatMoney, segmentPrice, segmentSeats } from '../utils/pricing';
import { mapsEnabled } from '../utils/mapbox';
import { Alert, Avatar, ConfirmDialog, Dialog, EmptyState, RouteLine, Spinner } from '../components/ui';
import ReportReasonField, { reportReasonValid } from '../components/ReportReasonField';
import MessageButton from '../components/MessageButton';
import ModeratorRemoveDialog from '../components/ModeratorRemoveDialog';
import { useAuth } from '../context/AuthContext';
import { rideTime } from '../utils/timezone';
import { useTimeZone } from '../hooks/useTimeZone';

const RouteMap = lazy(() => import('../components/RouteMap'));

/** "Pasco, WA → Seattle · $33" for a passenger's part of the route. */
function tripLabel(ride: Ride, p: Pick<RideParticipant, 'pickupStop' | 'dropoffStop' | 'quotedPrice'>): string {
  const from = p.pickupStop?.name ?? ride.origin;
  const to = p.dropoffStop?.name ?? ride.destination;
  const partial = p.pickupStop || p.dropoffStop;
  return [partial ? `${from} → ${to}` : null, p.quotedPrice != null ? formatMoney(p.quotedPrice) : null]
    .filter(Boolean)
    .join(' · ');
}

type Confirming = 'cancel-ride' | 'cancel-claim' | null;

export default function RideDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const viewerZone = useTimeZone();
  const [ride, setRide] = useState<Ride | null>(null);
  // Where the passenger gets on and off, as stop ids ('' = origin / destination).
  const [pickupId, setPickupId] = useState(searchParams.get('from') ?? '');
  const [dropoffId, setDropoffId] = useState(searchParams.get('to') ?? '');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const reportRef = useRef<HTMLTextAreaElement>(null);

  const fetchRide = async (showSkeleton = true) => {
    if (!id) return;
    if (showSkeleton) setIsLoading(true);
    setLoadError('');
    try {
      const { ride } = await api.getRide(id);
      setRide(ride);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load ride');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRide();
  }, [id]);

  const runAction = async (key: string, action: () => Promise<unknown>, fallback: string) => {
    setActionLoading(key);
    setActionError('');
    setNotice('');
    try {
      await action();
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : fallback);
      return false;
    } finally {
      setActionLoading(null);
    }
  };

  const handleClaimSeat = async () => {
    if (!id) return;
    const ok = await runAction(
      'claim',
      () => api.claimSeat(id, { pickupStopId: pickupId || null, dropoffStopId: dropoffId || null }),
      'Failed to request a seat'
    );
    if (ok) {
      setNotice('Seat requested. The driver will confirm it.');
      await fetchRide(false);
    }
  };

  const handleUpdateClaim = async (claimId: string, status: 'CONFIRMED' | 'REJECTED') => {
    if (!id) return;
    const ok = await runAction(claimId, () => api.updateClaim(id, claimId, status), 'Failed to update request');
    if (ok) await fetchRide(false);
  };

  const handleCancelRide = async (reason?: string) => {
    if (!id) return;
    const ok = await runAction('cancel', () => api.cancelRide(id, reason), 'Failed to cancel ride');
    setConfirming(null);
    if (ok) navigate(reason ? '/rides' : '/my-rides');
  };

  const handleCancelSeatClaim = async () => {
    if (!id) return;
    let requestReopened = false;
    const ok = await runAction('cancel-claim', async () => {
      requestReopened = !!(await api.cancelSeatClaim(id)).requestReopened;
    }, 'Failed to cancel seat request');
    setConfirming(null);
    if (ok) {
      setNotice(requestReopened ? 'Seat cancelled. Your ride request is back on the board.' : 'Your seat request was cancelled.');
      await fetchRide(false);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !reportReasonValid(reportReason)) return;
    const ok = await runAction(
      'report',
      () => api.submitReport({ reportedRideId: id, reason: reportReason.trim() }),
      'Failed to submit report'
    );
    if (ok) {
      setShowReportModal(false);
      setReportReason('');
      setNotice('Report sent. A Quack admin will review it.');
    }
  };

  if (isLoading) {
    return (
      <div aria-hidden="true">
        <div className="skeleton mb-6 h-5 w-24" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="card overflow-hidden">
            <div className="h-44 bg-primary-50" />
            <div className="grid gap-6 p-6 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i}>
                  <div className="skeleton mb-2 h-3 w-20" />
                  <div className="skeleton h-5 w-40" />
                </div>
              ))}
            </div>
          </div>
          <div className="card h-48 p-6">
            <div className="skeleton mb-4 h-5 w-32" />
            <div className="skeleton h-11 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !ride) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon={<XCircle size={22} />}
          title={loadError ? 'This ride couldn’t be loaded' : 'Ride not found'}
          action={
            <div className="flex gap-2">
              {loadError && (
                <button type="button" onClick={() => fetchRide()} className="btn-secondary">
                  Try again
                </button>
              )}
              <Link to="/rides" className="btn-primary">
                Back to rides
              </Link>
            </div>
          }
        >
          {loadError || 'It may have been cancelled or removed.'}
        </EmptyState>
      </div>
    );
  }

  const isDriver = ride.isDriver;
  const userParticipation = ride.userParticipation;
  const points = ride.points ?? [];
  const last = points.length - 1;
  const hasStops = points.length > 2;
  const fromIndex = Math.max(0, pickupId ? points.findIndex((p) => p.stopId === pickupId) : 0);
  const foundTo = dropoffId ? points.findIndex((p) => p.stopId === dropoffId) : last;
  const toIndex = foundTo > fromIndex ? foundTo : last;
  const tripPrice = points.length > 1 ? segmentPrice(points, fromIndex, toIndex, ride.minContribution) : ride.contributionAmount ?? null;
  const tripSeats = points.length > 1 ? segmentSeats(points, fromIndex, toIndex) : ride.availableSeats;
  const anySeatsOpen = points.length > 1 ? points.some((p) => (p.seatsOnward ?? 0) > 0) : ride.availableSeats > 0;
  const canClaim = !isDriver && !userParticipation && anySeatsOpen && ride.status === 'ACTIVE';
  const pendingRequests = ride.participants?.filter((p) => p.status === 'PENDING') || [];
  const confirmedPassengers = ride.participants?.filter((p) => p.status === 'CONFIRMED') || [];

  return (
    <div className={canClaim ? 'pb-20 md:pb-0' : ''}>
      <Link
        to="/rides"
        className="-ml-2 mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-control px-2 font-semibold text-ink-soft transition-colors hover:text-whitman-blue"
      >
        <ArrowLeft size={18} aria-hidden="true" />
        All rides
      </Link>

      <div className="space-y-4">
        {actionError && <Alert onDismiss={() => setActionError('')}>{actionError}</Alert>}
        {notice && (
          <Alert tone="success" onDismiss={() => setNotice('')}>
            {notice}
          </Alert>
        )}
        {ride.status !== 'ACTIVE' && (
          <Alert tone="info">This ride has been {ride.status === 'COMPLETED' ? 'completed' : 'cancelled'}.</Alert>
        )}
      </div>

      <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Trip */}
        <article className="card overflow-hidden">
          <header className="bg-whitman-fill px-6 pb-7 pt-6 text-white sm:px-8">
            <p className="mb-5 text-primary-100">
              {formatLongDate(ride.departureDate)} at{' '}
              <span className="font-semibold text-white">{rideTime(ride, viewerZone).label}</span>
              {rideTime(ride, viewerZone).local && (
                <span className="mt-1 block text-sm">That’s {rideTime(ride, viewerZone).local}.</span>
              )}
            </p>
            <h1 className="sr-only">
              Ride from {ride.origin} to {ride.destination}
            </h1>
            <RouteLine origin={ride.origin} destination={ride.destination} size="lg" tone="light" />
          </header>

          <dl className="grid gap-x-8 gap-y-6 px-6 py-6 sm:grid-cols-2 sm:px-8">
            <div>
              <dt className="text-sm text-ink-soft">Seats</dt>
              <dd className="mt-1 font-semibold">
                {ride.availableSeats > 0
                  ? `${ride.availableSeats} of ${ride.totalSeats} open`
                  : anySeatsOpen
                    ? 'Full for the whole trip, open on part of it'
                    : 'Full'}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ink-soft">Suggested contribution</dt>
              <dd className="mt-1 font-semibold">
                {ride.contributionAmount ? `${formatMoney(ride.contributionAmount)} per person for the whole trip` : 'None set'}
              </dd>
              {ride.contributionAmount ? (
                <dd className="mt-0.5 text-sm text-ink-soft">An estimate that assumes every seat is filled</dd>
              ) : null}
              {hasStops && ride.minContribution ? (
                <dd className="mt-0.5 text-sm text-ink-soft">At least {formatMoney(ride.minContribution)} for part of the way</dd>
              ) : null}
            </div>
            {ride.estimatedMiles ? (
              <div>
                <dt className="text-sm text-ink-soft">Distance</dt>
                <dd className="mt-1 font-semibold">About {ride.estimatedMiles} miles</dd>
              </div>
            ) : null}
          </dl>

          {(hasStops || (mapsEnabled && ride.routeGeometry?.length)) && (
            <section className="border-t border-line px-6 py-6 sm:px-8" aria-labelledby="route-heading">
              <h2 id="route-heading" className="mb-3 text-base font-bold">
                Route
              </h2>
              {mapsEnabled && ride.routeGeometry && ride.routeGeometry.length > 1 && (
                <Suspense fallback={<div className="mb-4 h-64 rounded-control bg-primary-50" />}>
                  <RouteMap
                    route={ride.routeGeometry}
                    origin={ride.originLat != null && ride.originLng != null ? { lat: ride.originLat, lng: ride.originLng } : null}
                    destination={
                      ride.destinationLat != null && ride.destinationLng != null
                        ? { lat: ride.destinationLat, lng: ride.destinationLng }
                        : null
                    }
                    stops={ride.stops}
                    className="mb-4 h-64"
                  />
                </Suspense>
              )}
              {hasStops && (
                <ol className="space-y-2">
                  {points.map((pt, i) => (
                    <li key={`${pt.stopId ?? i}`} className="flex items-baseline justify-between gap-4 text-sm">
                      <span className={i === 0 || i === last ? 'font-semibold text-ink' : 'text-ink'}>
                        {pt.name}
                        <span className="ml-2 text-ink-soft">{Math.round(pt.miles)} mi</span>
                      </span>
                      {pt.price != null && i > 0 && (
                        <span className="shrink-0 text-ink-soft">{formatMoney(pt.price)} per person from start</span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}

          {ride.notes && (
            <section className="border-t border-line px-6 py-6 sm:px-8">
              <h2 className="mb-2 text-base font-bold">Notes from the driver</h2>
              <p className="max-w-prose whitespace-pre-line leading-relaxed text-ink">{ride.notes}</p>
            </section>
          )}

          <section className="border-t border-line px-6 py-6 sm:px-8">
            <h2 className="mb-3 text-base font-bold">Driver</h2>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Avatar name={ride.driver.name} src={ride.driver.avatarUrl} />
                <div>
                  <p className="flex items-center gap-1.5 font-semibold text-ink">
                    {ride.driver.name}
                    {ride.driver.isVerified && (
                      <BadgeCheck size={17} className="text-sky" aria-label="Verified Whitman account" />
                    )}
                  </p>
                  <p className="text-sm text-ink-soft">
                    {[ride.driver.classYear && `Class of ${ride.driver.classYear}`, ride.driver.major, ride.driver.pronouns]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>
              </div>
              {!isDriver && (
                <div className="flex flex-wrap gap-2">
                  <MessageButton subjectType="RIDE" subjectId={ride.id} name={ride.driver.name} />
                  {ride.driver.phone && (
                    <a href={`tel:${ride.driver.phone}`} className="btn-secondary">
                      <Phone size={16} aria-hidden="true" />
                      Call {ride.driver.name.split(' ')[0]}
                    </a>
                  )}
                </div>
              )}
            </div>
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 sm:px-6">
            <button type="button" onClick={() => setShowReportModal(true)} className="btn-ghost text-sm">
              <Flag size={15} aria-hidden="true" />
              Report a problem
            </button>
            {(isDriver || user?.isAdmin) && ride.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => setConfirming('cancel-ride')}
                className="btn-ghost text-sm text-red-700 hover:bg-red-50 hover:text-red-800"
              >
                <XCircle size={15} aria-hidden="true" />
                {isDriver ? 'Cancel this ride' : 'Cancel as admin'}
              </button>
            )}
          </footer>
        </article>

        {/* Actions */}
        <aside className="space-y-4 lg:sticky lg:top-24" aria-label="Your seat">
          {!isDriver && (
            <div className="card p-6">
              {userParticipation ? (
                <ParticipationStatus
                  status={userParticipation.status}
                  seats={userParticipation.seatsRequested}
                  trip={tripLabel(ride, userParticipation)}
                  busy={actionLoading === 'cancel-claim'}
                  onCancel={() => setConfirming('cancel-claim')}
                />
              ) : canClaim ? (
                <>
                  <h2 className="text-subhead">Want a seat?</h2>
                  <p className="mt-1 text-ink-soft">
                    {ride.driver.name.split(' ')[0]} will see your request and confirm it.
                  </p>
                  {hasStops && (
                    <div className="mt-5 space-y-4">
                      <div>
                        <label className="label" htmlFor="pickup">
                          Get on at
                        </label>
                        <select
                          id="pickup"
                          value={points[fromIndex].stopId ?? ''}
                          onChange={(e) => setPickupId(e.target.value)}
                          className="input"
                        >
                          {points.slice(0, last).map((pt) => (
                            <option key={pt.stopId ?? 'origin'} value={pt.stopId ?? ''}>
                              {pt.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="label" htmlFor="dropoff">
                          Get off at
                        </label>
                        <select
                          id="dropoff"
                          value={points[toIndex].stopId ?? ''}
                          onChange={(e) => setDropoffId(e.target.value)}
                          className="input"
                        >
                          {points.slice(fromIndex + 1).map((pt) => (
                            <option key={pt.stopId ?? 'destination'} value={pt.stopId ?? ''}>
                              {pt.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                  <dl className="mt-5 flex justify-between gap-4 rounded-control bg-primary-50 px-4 py-3 text-sm" aria-live="polite">
                    <div>
                      <dt className="text-ink-soft">Your contribution, per person</dt>
                      <dd className="text-base font-bold text-ink">{tripPrice != null ? formatMoney(tripPrice) : 'None set'}</dd>
                    </div>
                    <div className="text-right">
                      <dt className="text-ink-soft">Seats open</dt>
                      <dd className={`text-base font-bold ${tripSeats === 0 ? 'text-red-700' : 'text-ink'}`}>
                        {tripSeats === 0 ? 'Full' : tripSeats}
                      </dd>
                    </div>
                  </dl>
                  {tripPrice != null && (
                    <p className="mt-2 text-xs text-ink-soft">An estimate that assumes every seat is filled.</p>
                  )}
                  <button
                    type="button"
                    onClick={handleClaimSeat}
                    disabled={actionLoading === 'claim' || tripSeats === 0}
                    className="btn-primary mt-5 w-full"
                  >
                    {actionLoading === 'claim' ? (
                      <>
                        <Spinner />
                        Requesting…
                      </>
                    ) : (
                      'Request a seat'
                    )}
                  </button>
                </>
              ) : ride.status === 'ACTIVE' ? (
                <>
                  <h2 className="text-subhead">This ride is full</h2>
                  <p className="mt-1 text-ink-soft">Post a request and drivers heading the same way can offer you a seat.</p>
                  <Link to="/rides?view=requests" className="btn-secondary mt-5 w-full">
                    Request a ride
                  </Link>
                </>
              ) : (
                <p className="text-ink-soft">Seat requests are closed for this ride.</p>
              )}
            </div>
          )}

          {isDriver && (
            <div className="card p-6">
              <h2 className="text-subhead">Your passengers</h2>

              <h3 className="mt-5 text-sm font-semibold text-ink-soft">
                Waiting for you{pendingRequests.length > 0 && ` (${pendingRequests.length})`}
              </h3>
              {pendingRequests.length === 0 ? (
                <p className="mt-2 text-sm text-ink-soft">No seat requests right now.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {pendingRequests.map((participant) => (
                    <li key={participant.id} className="animate-pop rounded-control border border-amber-200 bg-amber-50/60 p-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={participant.passenger.name} src={participant.passenger.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink">{participant.passenger.name}</p>
                          <p className="text-sm text-ink-soft">
                            {[plural(participant.seatsRequested, 'seat'), tripLabel(ride, participant)].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                      </div>
                      {participant.passenger.phone && (
                        <a
                          href={`tel:${participant.passenger.phone}`}
                          className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-sky hover:underline"
                        >
                          <Phone size={13} aria-hidden="true" />
                          {participant.passenger.phone}
                        </a>
                      )}
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleUpdateClaim(participant.id, 'REJECTED')}
                          disabled={actionLoading === participant.id}
                          className="btn-secondary"
                          aria-label={`Decline ${participant.passenger.name}`}
                        >
                          <X size={16} aria-hidden="true" />
                          Decline
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateClaim(participant.id, 'CONFIRMED')}
                          disabled={actionLoading === participant.id}
                          className="btn-primary"
                          aria-label={`Accept ${participant.passenger.name}`}
                        >
                          {actionLoading === participant.id ? <Spinner /> : <Check size={16} aria-hidden="true" />}
                          Accept
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <h3 className="mt-6 text-sm font-semibold text-ink-soft">
                Confirmed{confirmedPassengers.length > 0 && ` (${confirmedPassengers.length})`}
              </h3>
              {confirmedPassengers.length === 0 ? (
                <p className="mt-2 text-sm text-ink-soft">No confirmed passengers yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-line">
                  {confirmedPassengers.map((participant) => (
                    <li key={participant.id} className="flex items-center gap-3 py-3">
                      <Avatar name={participant.passenger.name} src={participant.passenger.avatarUrl} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink">{participant.passenger.name}</p>
                        <p className="text-sm text-ink-soft">
                          {[plural(participant.seatsRequested, 'seat'), tripLabel(ride, participant)].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      {participant.passenger.phone && (
                        <a
                          href={`tel:${participant.passenger.phone}`}
                          className="btn-ghost btn-icon"
                          aria-label={`Call ${participant.passenger.name}`}
                        >
                          <Phone size={17} />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* On phones the seat panel sits below the trip, so keep the main action in reach. */}
      {canClaim && (
        <div className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface px-4 py-3 md:hidden">
          <button
            type="button"
            onClick={handleClaimSeat}
            disabled={actionLoading === 'claim' || tripSeats === 0}
            data-loading={actionLoading === 'claim' || undefined}
            className="btn-primary w-full"
          >
            {actionLoading === 'claim' ? (
              <>
                <Spinner />
                Requesting…
              </>
            ) : (
              `Request a seat${tripPrice != null ? `, ${formatMoney(tripPrice)}` : ''}, ${tripSeats} open`
            )}
          </button>
        </div>
      )}

      {isDriver ? (
        <ConfirmDialog
          open={confirming === 'cancel-ride'}
          title="Cancel this ride?"
          description="Passengers who requested seats will no longer see it. This can’t be undone."
          confirmLabel="Cancel ride"
          busy={actionLoading === 'cancel'}
          onConfirm={() => handleCancelRide()}
          onCancel={() => setConfirming(null)}
        />
      ) : (
        <ModeratorRemoveDialog
          open={confirming === 'cancel-ride'}
          title="Cancel this ride?"
          description="This cancels the ride for everyone and tells passengers. The driver is notified with your reason."
          confirmLabel="Cancel ride"
          busy={actionLoading === 'cancel'}
          onConfirm={handleCancelRide}
          onCancel={() => setConfirming(null)}
        />
      )}
      <ConfirmDialog
        open={confirming === 'cancel-claim'}
        title="Cancel your seat request?"
        description="Your spot will open up for other students."
        confirmLabel="Cancel request"
        busy={actionLoading === 'cancel-claim'}
        onConfirm={handleCancelSeatClaim}
        onCancel={() => setConfirming(null)}
      />

      <Dialog
        open={showReportModal}
        onClose={() => setShowReportModal(false)}
        title="Report a problem"
        description="Tell us what happened. Reports go to Quack admins, not the driver."
        initialFocusRef={reportRef}
      >
        <form onSubmit={handleReport}>
          <ReportReasonField value={reportReason} onChange={setReportReason} inputRef={reportRef} />
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setShowReportModal(false)} className="btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              disabled={!reportReasonValid(reportReason) || actionLoading === 'report'}
              className="btn-primary"
            >
              {actionLoading === 'report' && <Spinner />}
              Send report
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

function ParticipationStatus({
  status,
  seats,
  trip,
  busy,
  onCancel,
}: {
  status: 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'CANCELLED';
  seats: number;
  trip: string;
  busy: boolean;
  onCancel: () => void;
}) {
  const content = {
    CONFIRMED: {
      Icon: CheckCircle2,
      color: 'text-emerald-700',
      title: 'Your seat is confirmed',
      body: `You have ${plural(seats, 'seat')} on this ride.`,
    },
    PENDING: {
      Icon: Hourglass,
      color: 'text-amber-700',
      title: 'Waiting for the driver',
      body: 'You’ll see the confirmation here and in My rides.',
    },
    REJECTED: {
      Icon: XCircle,
      color: 'text-red-700',
      title: 'Request not accepted',
      body: 'The driver couldn’t take you on this trip. Try another ride or post a request.',
    },
    CANCELLED: {
      Icon: Clock3,
      color: 'text-ink-soft',
      title: 'Request cancelled',
      body: 'You cancelled your seat request.',
    },
  }[status];

  return (
    <div className="animate-pop">
      <div className="flex items-start gap-3">
        <content.Icon size={24} className={`mt-0.5 shrink-0 ${content.color}`} aria-hidden="true" />
        <div>
          <h2 className="text-subhead">{content.title}</h2>
          <p className="mt-1 text-ink-soft">{content.body}</p>
          {trip && <p className="mt-2 text-sm font-semibold text-ink">{trip}</p>}
        </div>
      </div>
      {(status === 'PENDING' || status === 'CONFIRMED') && (
        <button type="button" onClick={onCancel} disabled={busy} className="btn-danger mt-5 w-full">
          {busy && <Spinner />}
          Cancel my request
        </button>
      )}
    </div>
  );
}
