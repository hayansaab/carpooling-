import { CSSProperties, KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, House, MessageCircle, UserSearch } from 'lucide-react';
import { api } from '../utils/api';
import { Inquiry, Listing } from '../types';
import InquiryList from '../components/InquiryList';
import { TYPE_LABELS } from '../components/ListingCard';
import { Alert, ConfirmDialog, EmptyState, PageHeader, StatusBadge } from '../components/ui';
import { DateStub } from './MyRidesPage';

type TabId = 'listed' | 'inquiries' | 'looking';

/** The date-only move-in date as local midnight, for DateStub. */
const moveIn = (iso: string) => `${iso.slice(0, 10)}T00:00`;

/** A listing's status as people should read it: an active listing past its dates is expired. */
const shownStatus = (listing: Listing) => (listing.status === 'ACTIVE' && listing.expired ? 'EXPIRED' : listing.status);

function Row({
  to,
  date,
  title,
  status,
  meta,
  children,
  style,
}: {
  to: string;
  date: string;
  title: string;
  status: string;
  meta?: ReactNode;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  const body = (
    <div className="flex items-center gap-4">
      <DateStub date={moveIn(date)} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 font-bold text-whitman-blue">{title}</p>
          <StatusBadge status={status} />
        </div>
        {meta && <p className="text-sm text-ink-soft">{meta}</p>}
      </div>
      {!children && (
        <ChevronRight
          size={20}
          className="shrink-0 text-ink-faint transition-transform duration-base group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      )}
    </div>
  );

  return (
    <li style={style}>
      {children ? (
        <div className="card p-4 sm:p-5">
          <Link to={to} className="group block rounded-control">
            {body}
          </Link>
          {children}
        </div>
      ) : (
        <Link to={to} className="card-hover group block p-4 sm:p-5">
          {body}
        </Link>
      )}
    </li>
  );
}

export default function MyHousingPage() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [activeTab, setActiveTab] = useState<TabId>('listed');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ listed: null, inquiries: null, looking: null });

  const load = async () => {
    const data = await api.getMyHousing();
    setListings(data.listings);
    setInquiries(data.inquiries);
  };

  const fetchData = async () => {
    setIsLoading(true);
    setError('');
    try {
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your housing');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const listed = listings.filter((l) => l.type !== 'ROOMMATE_WANTED');
  const looking = listings.filter((l) => l.type === 'ROOMMATE_WANTED');

  const tabs = [
    { id: 'listed' as const, label: 'Listed', icon: House, count: listed.length },
    { id: 'inquiries' as const, label: 'Inquiries', icon: MessageCircle, count: inquiries.length },
    { id: 'looking' as const, label: 'Looking', icon: UserSearch, count: looking.length },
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

  const respond = async (listingId: string, inquiryId: string, status: 'ACCEPTED' | 'DECLINED') => {
    setBusyId(inquiryId);
    setActionError('');
    try {
      await api.respondToInquiry(listingId, inquiryId, status);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to answer inquiry');
    } finally {
      setBusyId(null);
    }
  };

  const handleWithdraw = async () => {
    if (!withdrawing) return;
    setBusyId(withdrawing);
    setActionError('');
    try {
      await api.withdrawInquiry(withdrawing);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to withdraw');
    } finally {
      setBusyId(null);
      setWithdrawing(null);
    }
  };

  // Owned listings, with their inquiries a click away so owners don't have to
  // open each one.
  const ownedRows = (rows: Listing[]) => (
    <ul className="stagger space-y-3">
      {rows.map((listing, i) => {
        const all = listing.inquiries ?? [];
        const pending = all.filter((q) => q.status === 'PENDING').length;
        const accepted = all.filter((q) => q.status === 'ACCEPTED').length;
        const open = expanded === listing.id;
        const meta = [
          `$${listing.rentMonthly.toLocaleString('en-US')}/mo`,
          pending > 0 && `${pending} waiting for you`,
          accepted > 0 && `${accepted} accepted`,
        ]
          .filter(Boolean)
          .join(', ');
        return (
          <Row
            key={listing.id}
            style={{ '--i': i } as CSSProperties}
            to={`/housing/${listing.id}`}
            date={listing.availableFrom}
            title={listing.title}
            status={shownStatus(listing)}
            meta={meta}
          >
            {all.length > 0 && (
              <div className="mt-3 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={() => setExpanded(open ? null : listing.id)}
                  aria-expanded={open}
                  aria-controls={`inquiries-${listing.id}`}
                  className="btn-ghost min-h-[40px] text-sm"
                >
                  {pending > 0 && <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />}
                  {open ? 'Hide inquiries' : pending > 0 ? `Review ${pending} new` : 'Show inquiries'}
                  <ChevronDown
                    size={16}
                    className={`transition-transform duration-base ${open ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {open && (
                  <div id={`inquiries-${listing.id}`} className="animate-fade-in mt-3">
                    <InquiryList
                      inquiries={all}
                      busyId={busyId}
                      canAccept={listing.status === 'ACTIVE' && !listing.expired}
                      onRespond={(inquiryId, status) => respond(listing.id, inquiryId, status)}
                    />
                  </div>
                )}
              </div>
            )}
          </Row>
        );
      })}
    </ul>
  );

  return (
    <div>
      <PageHeader
        title="My housing"
        description="Places you’ve listed, places you’ve asked about, and what you’re looking for."
      />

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
            aria-label="My housing"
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
            {activeTab === 'listed' &&
              (listed.length === 0 ? (
                <EmptyState
                  icon={<House size={22} />}
                  title="You haven’t listed a place"
                  action={
                    <Link to="/housing/new" className="btn-primary">
                      List a place
                    </Link>
                  }
                >
                  Have a room to fill or a place to sublet? Post it and students can ask about it.
                </EmptyState>
              ) : (
                ownedRows(listed)
              ))}

            {activeTab === 'inquiries' &&
              (inquiries.length === 0 ? (
                <EmptyState
                  icon={<MessageCircle size={22} />}
                  title="You haven’t asked about any places"
                  action={
                    <Link to="/housing" className="btn-primary">
                      Browse housing
                    </Link>
                  }
                >
                  When you message someone about a listing, it shows up here with their answer.
                </EmptyState>
              ) : (
                <ul className="stagger space-y-3">
                  {inquiries.map((inquiry, i) => {
                    const listing = inquiry.listing!;
                    const closed = listing.status !== 'ACTIVE' || listing.expired;
                    return (
                      <Row
                        key={inquiry.id}
                        style={{ '--i': i } as CSSProperties}
                        to={`/housing/${listing.id}`}
                        date={listing.availableFrom}
                        title={listing.title}
                        status={inquiry.status}
                        meta={[
                          TYPE_LABELS[listing.type],
                          `$${listing.rentMonthly.toLocaleString('en-US')}/mo`,
                          `posted by ${listing.owner.name}`,
                          closed && 'no longer listed',
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      >
                        {inquiry.status !== 'DECLINED' && (
                          <div className="mt-3 flex justify-end border-t border-line pt-3">
                            <button
                              type="button"
                              onClick={() => setWithdrawing(listing.id)}
                              className="btn-ghost min-h-[40px] text-sm text-red-700 hover:bg-red-50 hover:text-red-800"
                            >
                              Withdraw
                            </button>
                          </div>
                        )}
                      </Row>
                    );
                  })}
                </ul>
              ))}

            {activeTab === 'looking' &&
              (looking.length === 0 ? (
                <EmptyState
                  icon={<UserSearch size={22} />}
                  title="You’re not looking for anything"
                  action={
                    <Link to="/housing?view=wanted" className="btn-primary">
                      Post what you’re looking for
                    </Link>
                  }
                >
                  Need a room or a roommate? Post it so people with space can reach out.
                </EmptyState>
              ) : (
                ownedRows(looking)
              ))}
          </div>
        </>
      )}

      <ConfirmDialog
        open={withdrawing !== null}
        title="Withdraw your inquiry?"
        description="They won’t see your message anymore."
        confirmLabel="Withdraw"
        busy={busyId === withdrawing}
        onConfirm={handleWithdraw}
        onCancel={() => setWithdrawing(null)}
      />
    </div>
  );
}
