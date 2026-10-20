import { CSSProperties, KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ChevronRight, HandCoins, Tag } from 'lucide-react';
import { api } from '../utils/api';
import { Item, Offer } from '../types';
import InquiryList from '../components/InquiryList';
import { ItemThumb, priceText } from '../components/ItemCard';
import { Alert, ConfirmDialog, EmptyState, PageHeader, StatusBadge } from '../components/ui';

type TabId = 'selling' | 'offers' | 'closed';

/** An item's status as people should read it: a listed item left unrenewed is expired. */
const shownStatus = (item: Item) =>
  (item.status === 'ACTIVE' || item.status === 'RESERVED') && item.expired ? 'EXPIRED' : item.status;

const isOpen = (item: Item) => (item.status === 'ACTIVE' || item.status === 'RESERVED') && !item.expired;

function Row({
  item,
  status,
  meta,
  children,
  style,
}: {
  item: Item;
  status: string;
  meta?: ReactNode;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  const to = `/marketplace/${item.id}`;
  const body = (
    <div className="flex items-center gap-4">
      <ItemThumb item={item} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 font-bold text-whitman-blue">{item.title}</p>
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

export default function MyMarketplacePage() {
  const [items, setItems] = useState<Item[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [activeTab, setActiveTab] = useState<TabId>('selling');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [selling, setSelling] = useState<Item | null>(null);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ selling: null, offers: null, closed: null });

  const load = async () => {
    const data = await api.getMyMarketplace();
    setItems(data.items);
    setOffers(data.offers);
  };

  const fetchData = async () => {
    setIsLoading(true);
    setError('');
    try {
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your items');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const listed = items.filter(isOpen);
  const closed = items.filter((i) => !isOpen(i));

  const tabs = [
    { id: 'selling' as const, label: 'Selling', icon: Tag, count: listed.length },
    { id: 'offers' as const, label: 'My offers', icon: HandCoins, count: offers.length },
    { id: 'closed' as const, label: 'Sold & closed', icon: CheckCircle2, count: closed.length },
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

  const run = async (key: string, action: () => Promise<unknown>, fallback: string) => {
    setBusyId(key);
    setActionError('');
    try {
      await action();
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusyId(null);
    }
  };

  const respond = (itemId: string, offerId: string, status: 'ACCEPTED' | 'DECLINED') =>
    run(offerId, () => api.respondToOffer(itemId, offerId, status), 'Failed to answer offer');

  const handleWithdraw = async () => {
    if (!withdrawing) return;
    await run(withdrawing, () => api.withdrawOffer(withdrawing), 'Failed to withdraw');
    setWithdrawing(null);
  };

  const handleSold = async () => {
    if (!selling) return;
    await run(selling.id, () => api.updateItem(selling.id, { status: 'SOLD' }), 'Failed to update item');
    setSelling(null);
  };

  const sellingRows = (rows: Item[]) => (
    <ul className="stagger space-y-3">
      {rows.map((item, i) => {
        const all = item.offers ?? [];
        const pending = all.filter((o) => o.status === 'PENDING').length;
        const accepted = all.filter((o) => o.status === 'ACCEPTED').length;
        const open = expanded === item.id;
        const meta = [priceText(item), pending > 0 && `${pending} waiting for you`, accepted > 0 && `${accepted} accepted`]
          .filter(Boolean)
          .join(', ');
        return (
          <Row key={item.id} style={{ '--i': i } as CSSProperties} item={item} status={shownStatus(item)} meta={meta}>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              {all.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setExpanded(open ? null : item.id)}
                  aria-expanded={open}
                  aria-controls={`offers-${item.id}`}
                  className="btn-ghost min-h-[40px] text-sm"
                >
                  {pending > 0 && <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />}
                  {open ? 'Hide offers' : pending > 0 ? `Review ${pending} new` : 'Show offers'}
                  <ChevronDown size={16} className={`transition-transform duration-base ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
              ) : (
                <span className="px-2 text-sm text-ink-soft">No offers yet</span>
              )}
              <button type="button" onClick={() => setSelling(item)} className="btn-ghost min-h-[40px] text-sm">
                <CheckCircle2 size={15} aria-hidden="true" />
                {item.price === 0 ? 'Given away' : 'Mark sold'}
              </button>
            </div>
            {open && (
              <div id={`offers-${item.id}`} className="animate-fade-in mt-3">
                <InquiryList<Offer>
                  inquiries={all}
                  busyId={busyId}
                  canAccept={isOpen(item)}
                  onRespond={(offerId, status) => respond(item.id, offerId, status)}
                  personOf={(o) => o.buyer!}
                  detail={(o) => (
                    <span className="badge bg-accent-100 text-accent-800">
                      {item.price === 0 ? 'Wants it' : o.offeredPrice != null ? `Offers $${o.offeredPrice}` : `Asking price, $${item.price}`}
                    </span>
                  )}
                  emptyLabel="No new offers right now."
                  acceptNote="Accepting swaps phone numbers and emails so you can set up pickup."
                />
              </div>
            )}
          </Row>
        );
      })}
    </ul>
  );

  return (
    <div>
      <PageHeader title="My marketplace" description="What you’re selling, offers you’ve made, and what’s sold." />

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
          <div role="tablist" aria-label="My marketplace" className="mb-6 flex gap-1 overflow-x-auto rounded-control bg-muted p-1 sm:inline-flex">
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

          <div key={activeTab} role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`} className="animate-fade-in">
            {activeTab === 'selling' &&
              (listed.length === 0 ? (
                <EmptyState
                  icon={<Tag size={22} />}
                  title="You’re not selling anything"
                  action={
                    <Link to="/marketplace/new" className="btn-primary">
                      Sell something
                    </Link>
                  }
                >
                  Moving out or done with a class? Post it and students can make an offer.
                </EmptyState>
              ) : (
                sellingRows(listed)
              ))}

            {activeTab === 'offers' &&
              (offers.length === 0 ? (
                <EmptyState
                  icon={<HandCoins size={22} />}
                  title="You haven’t made any offers"
                  action={
                    <Link to="/marketplace" className="btn-primary">
                      Browse marketplace
                    </Link>
                  }
                >
                  When you make an offer on something, it shows up here with the seller’s answer.
                </EmptyState>
              ) : (
                <ul className="stagger space-y-3">
                  {offers.map((offer, i) => {
                    const item = offer.item!;
                    return (
                      <Row
                        key={offer.id}
                        style={{ '--i': i } as CSSProperties}
                        item={item}
                        status={offer.status}
                        meta={[
                          offer.offeredPrice != null ? `You offered $${offer.offeredPrice}, asking ${priceText(item)}` : priceText(item),
                          `sold by ${item.seller.name}`,
                          !isOpen(item) && 'no longer listed',
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      >
                        {offer.status !== 'DECLINED' && (
                          <div className="mt-3 flex justify-end border-t border-line pt-3">
                            <button
                              type="button"
                              onClick={() => setWithdrawing(item.id)}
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

            {activeTab === 'closed' &&
              (closed.length === 0 ? (
                <EmptyState icon={<CheckCircle2 size={22} />} title="Nothing sold yet">
                  Items you sell, give away, or that expire show up here.
                </EmptyState>
              ) : (
                <ul className="stagger space-y-3">
                  {closed.map((item, i) => (
                    <Row
                      key={item.id}
                      style={{ '--i': i } as CSSProperties}
                      item={item}
                      status={shownStatus(item)}
                      meta={[priceText(item), item.expired && item.status !== 'SOLD' && 'open it to renew'].filter(Boolean).join(', ')}
                    />
                  ))}
                </ul>
              ))}
          </div>
        </>
      )}

      <ConfirmDialog
        open={withdrawing !== null}
        title="Withdraw your offer?"
        description="The seller won’t see it anymore."
        confirmLabel="Withdraw"
        busy={busyId === withdrawing}
        onConfirm={handleWithdraw}
        onCancel={() => setWithdrawing(null)}
      />
      <ConfirmDialog
        open={selling !== null}
        title={selling?.price === 0 ? 'Mark as given away?' : 'Mark as sold?'}
        description="It comes off the list and anyone still waiting is declined. You can relist it later."
        confirmLabel={selling?.price === 0 ? 'Given away' : 'Mark as sold'}
        busy={busyId === selling?.id}
        onConfirm={handleSold}
        onCancel={() => setSelling(null)}
      />
    </div>
  );
}
