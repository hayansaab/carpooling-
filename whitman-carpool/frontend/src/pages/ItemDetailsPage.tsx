import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  CirclePause,
  Flag,
  Hourglass,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { InquiryStatus, Item, Offer } from '../types';
import { formatRelative } from '../utils/format';
import { parseMoney } from '../utils/pricing';
import InquiryList from '../components/InquiryList';
import { CATEGORY_LABELS, CONDITION_LABELS, ItemPhoto, Price } from '../components/ItemCard';
import { Alert, Avatar, ConfirmDialog, Dialog, EmptyState, MoneyInput, Spinner } from '../components/ui';
import { moveThumb } from '../utils/keyboard';
import ModeratorRemoveDialog from '../components/ModeratorRemoveDialog';
import ReportReasonField, { reportReasonValid } from '../components/ReportReasonField';
import MessageButton from '../components/MessageButton';

type Confirming = 'remove' | 'withdraw' | 'sold' | null;

const MIN_MESSAGE = 5;
const MAX_MESSAGE = 1000;

/** "Offers $35", "Asking price", or "Wants it" next to each offer. */
function offerPill(item: Pick<Item, 'price'>) {
  return (offer: Offer) => (
    <span className="badge bg-accent-100 text-accent-800">
      {item.price === 0 ? 'Wants it' : offer.offeredPrice != null ? `Offers $${offer.offeredPrice}` : `Asking price, $${item.price}`}
    </span>
  );
}

export default function ItemDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [item, setItem] = useState<Item | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [message, setMessage] = useState('');
  const [offer, setOffer] = useState('');
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const reportRef = useRef<HTMLTextAreaElement>(null);

  const fetchItem = async (showSkeleton = true) => {
    if (!id) return;
    if (showSkeleton) setIsLoading(true);
    setLoadError('');
    try {
      const { item } = await api.getItem(id);
      setItem(item);
      if (showSkeleton) {
        setPhotoIndex(0);
        setOffer(item.negotiable && item.price > 0 ? String(item.price) : '');
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load item');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchItem();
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

  const offerValue = parseMoney(offer);
  const takesOffers = !!item && item.negotiable && item.price > 0;
  const offerError =
    !takesOffers || offerValue == null
      ? null
      : Number.isNaN(offerValue) || !Number.isInteger(offerValue)
        ? 'Offer a whole dollar amount, like 30.'
        : offerValue > item!.price
          ? 'That’s more than they’re asking.'
          : null;

  const handleSendOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || message.trim().length < MIN_MESSAGE || offerError) return;
    const offeredPrice = takesOffers && offerValue != null && offerValue !== item!.price ? offerValue : null;
    const ok = await runAction('offer', () => api.sendOffer(id, { message: message.trim(), offeredPrice }), 'Failed to send your offer');
    if (ok) {
      setMessage('');
      setNotice('Sent. You’ll see their answer here and in My marketplace.');
      await fetchItem(false);
    }
  };

  const handleRespond = async (offerId: string, status: 'ACCEPTED' | 'DECLINED') => {
    if (!id) return;
    const ok = await runAction(offerId, () => api.respondToOffer(id, offerId, status), 'Failed to answer offer');
    if (ok) await fetchItem(false);
  };

  const handleUpdate = async (data: { status?: 'ACTIVE' | 'RESERVED' | 'SOLD'; renew?: true }, done: string) => {
    if (!id) return;
    const ok = await runAction('status', () => api.updateItem(id, data), 'Failed to update item');
    setConfirming(null);
    if (ok) {
      setNotice(done);
      await fetchItem(false);
    }
  };

  const handleRemove = async (reason?: string) => {
    if (!id || !item) return;
    const ok = await runAction('remove', () => api.removeItem(id, reason), 'Failed to remove item');
    setConfirming(null);
    if (ok) navigate(item.isOwner ? '/marketplace/mine' : '/marketplace');
  };

  const handleWithdraw = async () => {
    if (!id) return;
    const ok = await runAction('withdraw', () => api.withdrawOffer(id), 'Failed to withdraw');
    setConfirming(null);
    if (ok) {
      setNotice('Your offer was withdrawn.');
      await fetchItem(false);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !reportReasonValid(reportReason)) return;
    const ok = await runAction('report', () => api.submitReport({ reportedItemId: id, reason: reportReason.trim() }), 'Failed to submit report');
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
            <div className="skeleton aspect-[16/10] rounded-none" />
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

  if (loadError || !item) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon={<XCircle size={22} />}
          title={loadError ? 'This item couldn’t be loaded' : 'Item not found'}
          action={
            <div className="flex gap-2">
              {loadError && (
                <button type="button" onClick={() => fetchItem()} className="btn-secondary">
                  Try again
                </button>
              )}
              <Link to="/marketplace" className="btn-primary">
                Back to marketplace
              </Link>
            </div>
          }
        >
          {loadError || 'It may have been taken down.'}
        </EmptyState>
      </div>
    );
  }

  const { isOwner, userOffer, seller } = item;
  const isFree = item.price === 0;
  const firstName = seller.name.split(' ')[0];
  const takenDown = item.status === 'REMOVED' || item.status === 'CANCELLED';
  const open = (item.status === 'ACTIVE' || item.status === 'RESERVED') && !item.expired;
  const canOffer = !isOwner && !userOffer && open;
  const photos = item.photoUrls;
  const closedNote =
    item.status === 'REMOVED'
      ? 'An admin took this item down.'
      : item.status === 'CANCELLED'
        ? 'This item was taken down.'
        : item.status === 'SOLD'
          ? isFree
            ? 'This has been given away.'
            : 'This item has been sold.'
          : item.expired
            ? isOwner
              ? 'This item has been up for 60 days, so it’s hidden from browse. Renew it to put it back.'
              : 'This listing has expired.'
            : item.status === 'RESERVED'
              ? `${firstName} has someone lined up, but you can still make a backup offer.`
              : null;

  const facts = [
    { label: 'Price', value: isFree ? 'Free' : `$${item.price.toLocaleString('en-US')}${item.negotiable ? ', open to offers' : ', firm'}` },
    { label: 'Condition', value: CONDITION_LABELS[item.condition] },
    { label: 'Category', value: CATEGORY_LABELS[item.category] },
    item.courseCode && { label: 'Course', value: item.courseCode },
    { label: 'Pickup', value: [item.pickupArea || 'Arrange with seller', item.canDeliver && 'can drop off on campus'].filter(Boolean).join(', ') },
    { label: 'Posted', value: formatRelative(item.createdAt) },
  ].filter(Boolean) as { label: string; value: string }[];

  return (
    <div className={canOffer ? 'pb-20 md:pb-0' : ''}>
      <Link
        to="/marketplace"
        className="-ml-2 mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-control px-2 font-semibold text-ink-soft transition-colors hover:text-whitman-blue"
      >
        <ArrowLeft size={18} aria-hidden="true" />
        All items
      </Link>

      <div className="space-y-4">
        {actionError && <Alert onDismiss={() => setActionError('')}>{actionError}</Alert>}
        {notice && (
          <Alert tone="success" onDismiss={() => setNotice('')}>
            {notice}
          </Alert>
        )}
        {closedNote && <Alert tone="info">{closedNote}</Alert>}
      </div>

      <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <article className="card overflow-hidden">
          {/* Gallery */}
          <div
            className="relative bg-primary-50"
          >
            <ItemPhoto
              src={photos[photoIndex]}
              category={item.category}
              alt={photos.length ? `${item.title}, ${photoIndex + 1} of ${photos.length}` : ''}
              className="aspect-[4/3] max-h-[560px] w-full !object-contain sm:aspect-[16/10]"
            />
            {item.status === 'SOLD' && (
              <span className="absolute left-4 top-4 rounded-full bg-whitman-navy px-3 py-1 text-sm font-bold text-white">
                {isFree ? 'Given away' : 'Sold'}
              </span>
            )}
          </div>
          {photos.length > 1 && (
            <div role="toolbar" aria-label="Photos" onKeyDown={(e) => moveThumb(e, setPhotoIndex)} className="flex gap-2 overflow-x-auto border-b border-line px-4 py-3 sm:px-6">
              {photos.map((src, i) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setPhotoIndex(i)}
                  aria-pressed={photoIndex === i}
                  aria-label={`Show photo ${i + 1}`}
                  className={`h-16 w-16 shrink-0 overflow-hidden rounded-control transition-shadow ${
                    photoIndex === i ? 'ring-2 ring-sky ring-offset-2' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={src} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}

          <header className="bg-whitman-fill px-6 pb-7 pt-6 text-white sm:px-8">
            <p className="mb-3 text-primary-100">
              {CATEGORY_LABELS[item.category]} · <span className="font-semibold text-white">{CONDITION_LABELS[item.condition]}</span>
            </p>
            <h1 className="text-heading text-white">{item.title}</h1>
            <Price item={item} className="mt-3 text-heading font-bold text-white" />
            {item.pickupArea && (
              <p className="mt-3 flex items-center gap-1.5 text-white/80">
                <MapPin size={16} className="shrink-0" aria-hidden="true" />
                {item.pickupArea}
              </p>
            )}
          </header>

          <dl className="grid gap-x-8 gap-y-6 px-6 py-6 sm:grid-cols-2 sm:px-8">
            {facts.map(({ label, value }) => (
              <div key={label}>
                <dt className="text-sm text-ink-soft">{label}</dt>
                <dd className="mt-1 font-semibold">{value}</dd>
              </div>
            ))}
          </dl>

          <section className="border-t border-line px-6 py-6 sm:px-8">
            <h2 className="mb-2 text-base font-bold">About this item</h2>
            <p className="max-w-prose whitespace-pre-line leading-relaxed text-ink">{item.description}</p>
          </section>

          <section className="border-t border-line px-6 py-6 sm:px-8">
            <h2 className="mb-3 text-base font-bold">{isFree ? 'Offered by' : 'Sold by'}</h2>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Avatar name={seller.name} src={seller.avatarUrl} />
                <div>
                  <p className="flex items-center gap-1.5 font-semibold text-ink">
                    {seller.name}
                    {seller.isVerified && <BadgeCheck size={17} className="text-sky" aria-label="Verified Whitman account" />}
                  </p>
                  <p className="text-sm text-ink-soft">
                    {[seller.classYear && `Class of ${seller.classYear}`, seller.major, seller.pronouns].filter(Boolean).join(', ')}
                  </p>
                </div>
              </div>
              {!isOwner && (
                <div className="flex flex-wrap gap-2">
                  <MessageButton subjectType="MARKET" subjectId={item.id} name={seller.name} />
                  {seller.phone && (
                    <a href={`tel:${seller.phone}`} className="btn-secondary">
                      <Phone size={16} aria-hidden="true" />
                      Call {firstName}
                    </a>
                  )}
                  {seller.email && (
                    <a href={`mailto:${seller.email}`} className="btn-secondary">
                      <Mail size={16} aria-hidden="true" />
                      Email
                    </a>
                  )}
                </div>
              )}
            </div>
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 sm:px-6">
            {!isOwner ? (
              <button type="button" onClick={() => setShowReportModal(true)} className="btn-ghost text-sm">
                <Flag size={15} aria-hidden="true" />
                Report a problem
              </button>
            ) : (
              <span />
            )}
            <div className="flex flex-wrap gap-1">
              {isOwner && !takenDown && (
                <>
                  <Link to={`/marketplace/${item.id}/edit`} className="btn-ghost text-sm">
                    <Pencil size={15} aria-hidden="true" />
                    Edit
                  </Link>
                  {item.expired && item.status !== 'SOLD' && (
                    <button
                      type="button"
                      onClick={() => handleUpdate({ renew: true }, 'Renewed. It’s back on the list for another 60 days.')}
                      disabled={actionLoading === 'status'}
                      className="btn-ghost text-sm"
                    >
                      <RefreshCw size={15} aria-hidden="true" />
                      Renew
                    </button>
                  )}
                  {item.status === 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() => handleUpdate({ status: 'RESERVED' }, 'On hold. Others can still make backup offers.')}
                      disabled={actionLoading === 'status'}
                      className="btn-ghost text-sm"
                    >
                      <CirclePause size={15} aria-hidden="true" />
                      Put on hold
                    </button>
                  )}
                  {item.status === 'RESERVED' && (
                    <button
                      type="button"
                      onClick={() => handleUpdate({ status: 'ACTIVE' }, 'Available again.')}
                      disabled={actionLoading === 'status'}
                      className="btn-ghost text-sm"
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                      Make available
                    </button>
                  )}
                  {item.status === 'SOLD' ? (
                    <button
                      type="button"
                      onClick={() => handleUpdate({ status: 'ACTIVE' }, 'Relisted. It’s back on the list.')}
                      disabled={actionLoading === 'status'}
                      className="btn-ghost text-sm"
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                      Relist
                    </button>
                  ) : (
                    <button type="button" onClick={() => setConfirming('sold')} className="btn-ghost text-sm">
                      <CheckCircle2 size={15} aria-hidden="true" />
                      {isFree ? 'Mark as given away' : 'Mark as sold'}
                    </button>
                  )}
                </>
              )}
              {(isOwner || user?.isAdmin) && !takenDown && (
                <button
                  type="button"
                  onClick={() => setConfirming('remove')}
                  className="btn-ghost text-sm text-red-700 hover:bg-red-50 hover:text-red-800"
                >
                  <XCircle size={15} aria-hidden="true" />
                  {isOwner ? 'Remove' : 'Remove as admin'}
                </button>
              )}
            </div>
          </footer>
        </article>

        <aside className="space-y-4 lg:sticky lg:top-24" aria-label={isOwner ? 'Offers' : 'Get in touch'}>
          {isOwner ? (
            <div className="card p-6">
              <h2 className="mb-5 text-subhead">{isFree ? 'People who want it' : 'Offers'}</h2>
              <InquiryList<Offer>
                inquiries={item.offers ?? []}
                busyId={actionLoading}
                canAccept={open}
                onRespond={handleRespond}
                personOf={(o) => o.buyer!}
                detail={offerPill(item)}
                emptyLabel={isFree ? 'Nobody’s asked yet.' : 'No offers yet.'}
                acceptNote="Accepting swaps phone numbers and emails so you can set up pickup."
              />
            </div>
          ) : (
            <div className="card p-6">
              {userOffer ? (
                <OfferState
                  status={userOffer.status}
                  name={firstName}
                  message={userOffer.message}
                  offeredPrice={userOffer.offeredPrice}
                  busy={actionLoading === 'withdraw'}
                  onWithdraw={() => setConfirming('withdraw')}
                />
              ) : canOffer ? (
                <form onSubmit={handleSendOffer} noValidate>
                  <h2 className="text-subhead">{isFree ? 'Want it?' : takesOffers ? 'Make an offer' : 'Interested?'}</h2>
                  <p className="mt-1 text-ink-soft">
                    {isFree
                      ? `${firstName} is giving this away. Say when you could pick it up.`
                      : takesOffers
                        ? `Asking $${item.price}. ${firstName} is open to offers.`
                        : `Asking $${item.price}, firm.`}
                  </p>
                  {takesOffers && (
                    <>
                      <label className="label mt-5" htmlFor="offer-amount">
                        Your offer
                      </label>
                      <MoneyInput
                        id="offer-amount"
                        value={offer}
                        onChange={setOffer}
                        placeholder={String(item.price)}
                        invalid={!!offerError}
                        describedBy={offerError ? 'offer-error' : undefined}
                      />
                      {offerError && (
                        <p id="offer-error" className="field-error">
                          {offerError}
                        </p>
                      )}
                    </>
                  )}
                  <label className="label mt-5" htmlFor="offer-message">
                    Message
                  </label>
                  <textarea
                    ref={messageRef}
                    id="offer-message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="input min-h-[110px] resize-y"
                    placeholder="Hi! Could I pick it up Thursday after class?"
                    maxLength={MAX_MESSAGE}
                    aria-describedby="offer-hint"
                    required
                  />
                  <p id="offer-hint" className="hint">
                    Your phone and Whitman email are shared with {firstName} if they accept.
                  </p>
                  <button
                    type="submit"
                    disabled={actionLoading === 'offer' || message.trim().length < MIN_MESSAGE || !!offerError}
                    className="btn-primary mt-5 w-full"
                  >
                    {actionLoading === 'offer' ? (
                      <>
                        <Spinner />
                        Sending…
                      </>
                    ) : isFree ? (
                      'Ask for it'
                    ) : takesOffers ? (
                      'Send offer'
                    ) : (
                      `Message ${firstName}`
                    )}
                  </button>
                </form>
              ) : (
                <>
                  <h2 className="text-subhead">No longer available</h2>
                  <p className="mt-1 text-ink-soft">New things get posted all the time.</p>
                  <Link to={`/marketplace?category=${item.category}`} className="btn-secondary mt-5 w-full">
                    More {CATEGORY_LABELS[item.category].toLowerCase()}
                  </Link>
                </>
              )}
            </div>
          )}

          {!isOwner && (
            <div className="flex items-start gap-3 rounded-control border border-amber-200 bg-amber-50/60 p-4 text-sm text-amber-900">
              <ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>
                Meet somewhere public on campus, like Reid. Look the item over before you pay, and never pay ahead or by
                gift card. If something seems off, report it.
              </p>
            </div>
          )}
        </aside>
      </div>

      {/* On phones the offer form sits below the item, so keep a way to it in reach. */}
      {canOffer && (
        <div className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface px-4 py-3 md:hidden">
          <button
            type="button"
            onClick={() => {
              messageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              messageRef.current?.focus({ preventScroll: true });
            }}
            className="btn-primary w-full"
          >
            {isFree ? 'Ask for it' : takesOffers ? 'Make an offer' : `Message ${firstName}`}
          </button>
        </div>
      )}

      {isOwner ? (
        <ConfirmDialog
          open={confirming === 'remove'}
          title="Remove this item?"
          description='It comes off the list and pending offers are closed. This can’t be undone.'
          confirmLabel="Remove item"
          busy={actionLoading === 'remove'}
          onConfirm={() => handleRemove()}
          onCancel={() => setConfirming(null)}
        />
      ) : (
        <ModeratorRemoveDialog
          open={confirming === 'remove'}
          title="Remove this item?"
          description="This takes the item down, closes pending offers, and hides the seller’s contact details. The seller is notified with your reason."
          confirmLabel="Remove item"
          busy={actionLoading === 'remove'}
          onConfirm={handleRemove}
          onCancel={() => setConfirming(null)}
        />
      )}
      <ConfirmDialog
        open={confirming === 'sold'}
        title={isFree ? 'Mark as given away?' : 'Mark as sold?'}
        description="It comes off the list and anyone still waiting is declined. You can relist it later."
        confirmLabel={isFree ? 'Given away' : 'Mark as sold'}
        busy={actionLoading === 'status'}
        onConfirm={() => handleUpdate({ status: 'SOLD' }, isFree ? 'Marked as given away.' : 'Marked as sold. Nice.')}
        onCancel={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={confirming === 'withdraw'}
        title="Withdraw your offer?"
        description={`${firstName} won’t see it anymore.`}
        confirmLabel="Withdraw"
        busy={actionLoading === 'withdraw'}
        onConfirm={handleWithdraw}
        onCancel={() => setConfirming(null)}
      />

      <Dialog
        open={showReportModal}
        onClose={() => setShowReportModal(false)}
        title="Report a problem"
        description="Tell us what happened. Reports go to Quack admins, not the seller."
        initialFocusRef={reportRef}
      >
        <form onSubmit={handleReport}>
          <ReportReasonField value={reportReason} onChange={setReportReason} inputRef={reportRef} />
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setShowReportModal(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={!reportReasonValid(reportReason) || actionLoading === 'report'} className="btn-primary">
              {actionLoading === 'report' && <Spinner />}
              Send report
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

function OfferState({
  status,
  name,
  message,
  offeredPrice,
  busy,
  onWithdraw,
}: {
  status: InquiryStatus;
  name: string;
  message: string;
  offeredPrice: number | null;
  busy: boolean;
  onWithdraw: () => void;
}) {
  const content = {
    ACCEPTED: {
      Icon: CheckCircle2,
      color: 'text-emerald-700',
      title: `${name} accepted`,
      body: 'Their contact details are under the seller’s name. Reach out to set up pickup.',
    },
    PENDING: {
      Icon: Hourglass,
      color: 'text-amber-700',
      title: `Waiting for ${name}`,
      body: 'You’ll get an email when they answer, and it shows here and in My marketplace.',
    },
    DECLINED: {
      Icon: XCircle,
      color: 'text-red-700',
      title: 'Not this time',
      body: 'It went to someone else, or they passed. New things get posted all the time.',
    },
  }[status];

  return (
    <div className="animate-pop">
      <div className="flex items-start gap-3">
        <content.Icon size={24} className={`mt-0.5 shrink-0 ${content.color}`} aria-hidden="true" />
        <div className="min-w-0">
          <h2 className="text-subhead">{content.title}</h2>
          <p className="mt-1 text-ink-soft">{content.body}</p>
        </div>
      </div>
      <blockquote className="mt-4 whitespace-pre-line rounded-control bg-whitman-cream px-4 py-3 text-sm text-ink">
        {offeredPrice != null && <p className="mb-1 font-semibold">You offered ${offeredPrice}</p>}
        {message}
      </blockquote>
      {status !== 'DECLINED' ? (
        <button type="button" onClick={onWithdraw} disabled={busy} className="btn-danger mt-5 w-full">
          {busy && <Spinner />}
          Withdraw
        </button>
      ) : (
        <Link to="/marketplace" className="btn-secondary mt-5 w-full">
          Browse more
        </Link>
      )}
    </div>
  );
}
