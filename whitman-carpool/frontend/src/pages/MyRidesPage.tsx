import { CSSProperties, KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Car, ChevronRight, Hand, Users } from 'lucide-react';
import { api } from '../utils/api';
import { formatShortDate, plural, splitPlace } from '../utils/format';
import { formatMoney } from '../utils/pricing';
import { Alert, Avatar, ConfirmDialog, EmptyState, PageHeader, StatusBadge } from '../components/ui';
import type { RideOffer } from '../types';
import { rideTimeText } from '../utils/timezone';
import { useTimeZone } from '../hooks/useTimeZone';

interface MyRidesData {
  driving: any[];
  riding: any[];
  requests: any[];
  offersMade: RideOffer[];
}

type TabId = 'driving' | 'riding' | 'requests';
const TAB_IDS: TabId[] = ['driving', 'riding', 'requests'];

// Pending offer actions that need a confirmation first
type OfferAction = { kind: 'decline' | 'withdraw'; offer: RideOffer };

/** Calendar-page date block used at the start of each trip row. */
export function DateStub({ date }: { date: string }) {
  const d = new Date(date);
  return (
    <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-control bg-primary-50 text-whitman-blue">
      <span className="text-xs font-semibold leading-none">
        {d.toLocaleDateString('en-US', { month: 'short' })}
      </span>
      <span className="mt-1 text-xl font-bold leading-none">{d.getDate()}</span>
    </div>
  );
}

function TripRow({
  to,
  date,
  origin,
  destination,
  meta,
  status,
  children,
  style,
}: {
  style?: CSSProperties;
  to?: string;
  date: string;
  origin: string;
  destination: string;
  meta?: ReactNode;
  status: string;
  children?: ReactNode;
}) {
  const dest = splitPlace(destination);
  const body = (
    <div className="flex items-center gap-4">
      <DateStub date={date} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 font-bold text-whitman-blue">
            {dest.name}
            {dest.code && <span className="ml-1.5 text-sm font-semibold text-ink-soft">{dest.code}</span>}
          </p>
          <StatusBadge status={status} />
        </div>
        <p className="text-sm text-ink-soft">
          From {origin}
          {meta && <>, {meta}</>}
        </p>
      </div>
      {to && <ChevronRight size={20} className="shrink-0 text-ink-faint transition-transform duration-base group-hover:translate-x-0.5" aria-hidden="true" />}
    </div>
  );

  return (
    <li style={style}>
      {to ? (
        <Link to={to} className="card-hover group block p-4 sm:p-5">
          {body}
        </Link>
      ) : (
        <div className="card p-4 sm:p-5">
          {body}
          {children}
        </div>
      )}
    </li>
  );
}

export default function MyRidesPage() {
  const viewerZone = useTimeZone();
  const [data, setData] = useState<MyRidesData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  // Notifications link straight to a tab, e.g. /my-rides?tab=requests
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as TabId | null;
  const [activeTab, setActiveTab] = useState<TabId>(tabParam && TAB_IDS.includes(tabParam) ? tabParam : 'driving');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [offerAction, setOfferAction] = useState<OfferAction | null>(null);
  const [busy, setBusy] = useState(false);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ driving: null, riding: null, requests: null });

  const fetchData = async () => {
    setIsLoading(true);
    setError('');
    try {
      setData(await api.getMyRides());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load rides');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (tabParam && TAB_IDS.includes(tabParam)) setActiveTab(tabParam);
  }, [tabParam]);

  const tabs = [
    { id: 'driving' as const, label: 'Driving', icon: Car, count: data?.driving.length || 0 },
    { id: 'riding' as const, label: 'Riding', icon: Users, count: data?.riding.length || 0 },
    { id: 'requests' as const, label: 'Requests', icon: Hand, count: data?.requests.length || 0 },
  ];

  // Arrow keys move between tabs, per the WAI-ARIA tabs pattern.
  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const ids = tabs.map((t) => t.id);
    const index = ids.indexOf(activeTab);
    let next: TabId | null = null;
    if (e.key === 'ArrowRight') next = ids[(index + 1) % ids.length];
    if (e.key === 'ArrowLeft') next = ids[(index - 1 + ids.length) % ids.length];
    if (e.key === 'Home') next = ids[0];
    if (e.key === 'End') next = ids[ids.length - 1];
    if (next) {
      e.preventDefault();
      setActiveTab(next);
      tabRefs.current[next]?.focus();
    }
  };

  const handleCancelRequest = async () => {
    if (!deleting) return;
    setBusy(true);
    setActionError('');
    try {
      await api.cancelRideRequest(deleting);
      setData(await api.getMyRides());
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete request');
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  // A driver matched this request; the requester can put it back on the board.
  const handleReopenRequest = async (id: string) => {
    setBusy(true);
    setActionError('');
    try {
      await api.reopenRideRequest(id);
      setData(await api.getMyRides());
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to reopen request');
    } finally {
      setBusy(false);
    }
  };

  const runOfferAction = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setActionError('');
    try {
      await action();
      setData(await api.getMyRides());
    } catch (err) {
      setActionError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
      setOfferAction(null);
    }
  };

  const handleAcceptOffer = (offer: RideOffer) =>
    runOfferAction(() => api.acceptRideOffer(offer.requestId, offer.id), 'Failed to accept offer');

  const handleOfferAction = () => {
    if (!offerAction) return;
    const { kind, offer } = offerAction;
    return kind === 'decline'
      ? runOfferAction(() => api.declineRideOffer(offer.requestId, offer.id), 'Failed to decline offer')
      : runOfferAction(() => api.withdrawRideOffer(offer.requestId, offer.id), 'Failed to withdraw offer');
  };

  return (
    <div>
      <PageHeader title="My rides" description="Trips you’re driving, seats you’ve requested, and your ride requests." />

      {isLoading ? (
        <div aria-hidden="true">
          <div className="mb-6 flex gap-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-11 w-28" />
            ))}
          </div>
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="card flex items-center gap-4 p-5">
                <div className="skeleton h-14 w-14" />
                <div className="flex-1">
                  <div className="skeleton mb-2 h-5 w-48" />
                  <div className="skeleton h-4 w-32" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : error ? (
        <Alert onRetry={fetchData}>{error}</Alert>
      ) : (
        <>
          <div
            role="tablist"
            aria-label="My rides"
            className="mb-6 flex gap-1 overflow-x-auto rounded-control bg-muted p-1 sm:inline-flex"
          >
            {tabs.map(({ id, label, icon: Icon, count }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  ref={(el) => (tabRefs.current[id] = el)}
                  role="tab"
                  id={`tab-${id}`}
                  aria-selected={selected}
                  aria-controls={`panel-${id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(id)}
                  onKeyDown={onTabKeyDown}
                  className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-2.5 sm:px-4 text-[0.9375rem] font-semibold transition-all duration-base ease-out-soft sm:flex-none ${
                    selected ? 'bg-surface text-whitman-blue shadow-card' : 'text-ink-soft hover:text-whitman-blue'
                  }`}
                >
                  <Icon size={17} className="hidden sm:block" aria-hidden="true" />
                  {label}
                  <span
                    className={`min-w-[1.5rem] rounded-full px-1.5 text-xs leading-5 ${
                      selected ? 'bg-whitman-fill text-white' : 'bg-surface/70 text-ink-soft'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {actionError && (
            <Alert className="mb-4" onDismiss={() => setActionError('')}>
              {actionError}
            </Alert>
          )}

          <div
            key={activeTab}
            role="tabpanel"
            id={`panel-${activeTab}`}
            aria-labelledby={`tab-${activeTab}`}
            className="animate-fade-in"
          >
            {activeTab === 'driving' && !!data?.offersMade.length && (
              <section aria-labelledby="offers-made-heading" className="mb-6">
                <h2 id="offers-made-heading" className="mb-3 text-sm font-semibold uppercase tracking-[0.08em] text-ink-soft">
                  Offers waiting on an answer
                </h2>
                <ul className="space-y-2">
                  {data.offersMade.map((offer) => (
                    <li key={offer.id} className="card flex flex-wrap items-center gap-3 p-4">
                      <Avatar name={offer.request!.requester.name} src={offer.request!.requester.avatarUrl} size="sm" />
                      <p className="min-w-0 flex-1 text-sm text-ink">
                        You offered <span className="font-semibold">{offer.request!.requester.name}</span> your ride to{' '}
                        {splitPlace(offer.ride.destination).name} on {formatShortDate(offer.ride.departureDate)}
                      </p>
                      <button
                        type="button"
                        onClick={() => setOfferAction({ kind: 'withdraw', offer })}
                        disabled={busy}
                        className="btn-ghost min-h-[40px] text-sm"
                      >
                        Withdraw
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {activeTab === 'driving' &&
              (data?.driving.length === 0 ? (
                <EmptyState
                  icon={<Car size={22} />}
                  title="You haven’t offered any rides"
                  action={
                    <Link to="/post-ride" className="btn-primary">
                      Offer a ride
                    </Link>
                  }
                >
                  Driving somewhere? Post the trip and other students can request a seat.
                </EmptyState>
              ) : (
                <ul className="stagger space-y-3">
                  {data?.driving.map((ride, i) => {
                    const pending = ride.participants?.filter((p: any) => p.status === 'PENDING').length || 0;
                    const confirmed = ride.participants?.filter((p: any) => p.status === 'CONFIRMED').length || 0;
                    const meta = [
                      rideTimeText(ride, viewerZone),
                      pending > 0 && `${pending} waiting for you`,
                      confirmed > 0 && `${confirmed} confirmed`,
                    ]
                      .filter(Boolean)
                      .join(', ');
                    return (
                      <TripRow
                        key={ride.id}
                        style={{ '--i': i } as CSSProperties}
                        to={`/rides/${ride.id}`}
                        date={ride.departureDate}
                        origin={ride.origin}
                        destination={ride.destination}
                        status={ride.status}
                        meta={meta}
                      />
                    );
                  })}
                </ul>
              ))}

            {activeTab === 'riding' &&
              (data?.riding.length === 0 ? (
                <EmptyState
                  icon={<Users size={22} />}
                  title="You haven’t joined any rides"
                  action={
                    <Link to="/rides" className="btn-primary">
                      Browse
                    </Link>
                  }
                >
                  When you request a seat, it shows up here with the driver’s answer.
                </EmptyState>
              ) : (
                <ul className="stagger space-y-3">
                  {data?.riding.map((ride, i) => (
                    <TripRow
                      key={ride.id}
                      style={{ '--i': i } as CSSProperties}
                      to={`/rides/${ride.id}`}
                      date={ride.departureDate}
                      origin={ride.pickupName ?? ride.origin}
                      destination={ride.dropoffName ?? ride.destination}
                      status={ride.participationStatus}
                      meta={`${rideTimeText(ride, viewerZone)}, driven by ${ride.driver.name}${
                        ride.quotedPrice != null ? `, ${formatMoney(ride.quotedPrice)}` : ''
                      }`}
                    />
                  ))}
                </ul>
              ))}

            {activeTab === 'requests' &&
              (data?.requests.length === 0 ? (
                <EmptyState
                  icon={<Hand size={22} />}
                  title="No ride requests"
                  action={
                    <Link to="/rides?view=requests" className="btn-primary">
                      Request a ride
                    </Link>
                  }
                >
                  Can’t find a ride? Post a request so drivers know where you’re headed.
                </EmptyState>
              ) : (
                <ul className="stagger space-y-3">
                  {data?.requests.map((request, i) => (
                    <TripRow
                      key={request.id}
                      style={{ '--i': i } as CSSProperties}
                      date={request.preferredDate}
                      origin={request.origin}
                      destination={request.destination}
                      status={request.status}
                      meta={
                        [
                          request.flexibleDates && `Flexible: ${request.flexibleDates}`,
                          request.offers?.length > 0 && `${plural(request.offers.length, 'offer')} to review`,
                        ]
                          .filter(Boolean)
                          .join(', ') || undefined
                      }
                    >
                      {request.notes && <p className="mt-3 text-sm text-ink-soft sm:pl-[4.5rem]">{request.notes}</p>}
                      {request.status === 'OPEN' && request.offers?.length > 0 && (
                        <ul className="mt-3 space-y-2 border-t border-line pt-3" aria-label="Offers from drivers">
                          {request.offers.map((offer: RideOffer) => (
                            <li key={offer.id} className="flex flex-wrap items-center gap-3 rounded-control bg-whitman-cream p-3">
                              <Avatar name={offer.driver!.name} src={offer.driver!.avatarUrl} size="sm" />
                              <div className="min-w-0 flex-1 text-sm">
                                <p className="text-ink">
                                  <span className="font-semibold">{offer.driver!.name}</span> offered a ride
                                </p>
                                <p className="text-ink-soft">
                                  {offer.ride.origin} → {offer.ride.destination}, {formatShortDate(offer.ride.departureDate)} at{' '}
                                  {rideTimeText(offer.ride, viewerZone)}{' '}
                                  <Link to={`/rides/${offer.ride.id}`} className="font-semibold text-whitman-blue hover:underline">
                                    View ride
                                  </Link>
                                </p>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => setOfferAction({ kind: 'decline', offer })}
                                  disabled={busy}
                                  className="btn-ghost min-h-[40px] text-sm"
                                >
                                  Decline
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAcceptOffer(offer)}
                                  disabled={busy}
                                  className="btn-primary min-h-[40px] text-sm"
                                >
                                  Accept
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                      {(request.fulfilledByRide || request.status !== 'CANCELLED') && (
                        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
                          {request.fulfilledByRide && (
                            <Link to={`/rides/${request.fulfilledByRide.id}`} className="btn-secondary min-h-[40px] text-sm">
                              View matched ride
                            </Link>
                          )}
                          {request.status === 'FULFILLED' && (
                            <button
                              type="button"
                              onClick={() => handleReopenRequest(request.id)}
                              disabled={busy}
                              className="btn-ghost min-h-[40px] text-sm"
                            >
                              Reopen request
                            </button>
                          )}
                          {request.status !== 'CANCELLED' && (
                            <button
                              type="button"
                              onClick={() => setDeleting(request.id)}
                              className="btn-ghost min-h-[40px] text-sm text-red-700 hover:bg-red-50 hover:text-red-800"
                            >
                              Delete request
                            </button>
                          )}
                        </div>
                      )}
                    </TripRow>
                  ))}
                </ul>
              ))}
          </div>
        </>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this request?"
        description="Drivers will no longer see it."
        confirmLabel="Delete request"
        busy={busy}
        onConfirm={handleCancelRequest}
        onCancel={() => setDeleting(null)}
      />

      <ConfirmDialog
        open={offerAction !== null}
        title={offerAction?.kind === 'decline' ? 'Decline this offer?' : 'Withdraw your offer?'}
        description={
          offerAction?.kind === 'decline'
            ? `${offerAction.offer.driver?.name ?? 'The driver'} will be told you passed. Your request stays open.`
            : 'The rider will be told your offer is off the table.'
        }
        confirmLabel={offerAction?.kind === 'decline' ? 'Decline offer' : 'Withdraw offer'}
        busy={busy}
        onConfirm={handleOfferAction}
        onCancel={() => setOfferAction(null)}
      />
    </div>
  );
}
