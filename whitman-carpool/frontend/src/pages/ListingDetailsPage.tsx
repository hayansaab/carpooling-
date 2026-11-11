import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  Flag,
  Hourglass,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { InquiryStatus, Listing } from '../types';
import { formatDateRange } from '../utils/format';
import { mapsEnabled } from '../utils/mapbox';
import InquiryList from '../components/InquiryList';
import { factsLine, locationLine, Rent, TYPE_LABELS } from '../components/ListingCard';
import { Alert, Avatar, ConfirmDialog, Dialog, EmptyState, Spinner } from '../components/ui';
import { moveThumb } from '../utils/keyboard';
import ModeratorRemoveDialog from '../components/ModeratorRemoveDialog';
import ReportReasonField, { reportReasonValid } from '../components/ReportReasonField';
import MessageButton from '../components/MessageButton';

const RouteMap = lazy(() => import('../components/RouteMap'));

type Confirming = 'remove' | 'withdraw' | 'fill' | null;

const MIN_MESSAGE = 10;
const MAX_MESSAGE = 1000;

export default function ListingDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [listing, setListing] = useState<Listing | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [message, setMessage] = useState('');
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [photoIndex, setPhotoIndex] = useState(0);
  const reportRef = useRef<HTMLTextAreaElement>(null);

  const fetchListing = async (showSkeleton = true) => {
    if (!id) return;
    if (showSkeleton) setIsLoading(true);
    setLoadError('');
    try {
      const { listing } = await api.getListing(id);
      setListing(listing);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load listing');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchListing();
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

  const handleSendInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || message.trim().length < MIN_MESSAGE) return;
    const ok = await runAction('inquire', () => api.sendInquiry(id, message.trim()), 'Failed to send your message');
    if (ok) {
      setMessage('');
      setNotice('Message sent. You’ll see their answer here and in My housing.');
      await fetchListing(false);
    }
  };

  const handleRespond = async (inquiryId: string, status: 'ACCEPTED' | 'DECLINED') => {
    if (!id) return;
    const ok = await runAction(inquiryId, () => api.respondToInquiry(id, inquiryId, status), 'Failed to answer inquiry');
    if (ok) await fetchListing(false);
  };

  const handleSetStatus = async (status: 'ACTIVE' | 'FILLED') => {
    if (!id) return;
    const ok = await runAction('status', () => api.updateListing(id, { status }), 'Failed to update listing');
    setConfirming(null);
    if (ok) {
      setNotice(status === 'FILLED' ? 'Marked as filled. It’s off the list now.' : 'Reopened. It’s back on the list.');
      await fetchListing(false);
    }
  };

  const handleRemove = async (reason?: string) => {
    if (!id || !listing) return;
    const ok = await runAction('remove', () => api.removeListing(id, reason), 'Failed to remove listing');
    setConfirming(null);
    if (ok) navigate(listing.isOwner ? '/housing/mine' : '/housing');
  };

  const handleWithdraw = async () => {
    if (!id) return;
    const ok = await runAction('withdraw', () => api.withdrawInquiry(id), 'Failed to withdraw');
    setConfirming(null);
    if (ok) {
      setNotice('Your inquiry was withdrawn.');
      await fetchListing(false);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !reportReasonValid(reportReason)) return;
    const ok = await runAction(
      'report',
      () => api.submitReport({ reportedListingId: id, reason: reportReason.trim() }),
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

  if (loadError || !listing) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon={<XCircle size={22} />}
          title={loadError ? 'This listing couldn’t be loaded' : 'Listing not found'}
          action={
            <div className="flex gap-2">
              {loadError && (
                <button type="button" onClick={() => fetchListing()} className="btn-secondary">
                  Try again
                </button>
              )}
              <Link to="/housing" className="btn-primary">
                Back to housing
              </Link>
            </div>
          }
        >
          {loadError || 'It may have been taken down.'}
        </EmptyState>
      </div>
    );
  }

  const { isOwner, userInquiry, owner } = listing;
  const wanted = listing.type === 'ROOMMATE_WANTED';
  const firstName = owner.name.split(' ')[0];
  const open = listing.status === 'ACTIVE' && !listing.expired;
  const canInquire = !isOwner && !userInquiry && open;
  const facts = factsLine(listing);
  const place = locationLine(listing);
  const photos = listing.photoUrls ?? [];
  // A listing edited down to fewer photos can leave the index past the end.
  const shown = Math.min(photoIndex, Math.max(photos.length - 1, 0));
  const hasPin = listing.lat != null && listing.lng != null;
  const closedNote =
    listing.status === 'REMOVED'
      ? 'An admin took this listing down.'
      : listing.status === 'CANCELLED'
        ? 'This listing was taken down.'
        : listing.status === 'FILLED'
          ? 'This listing has been filled.'
          : listing.expired
            ? 'This listing’s dates have passed.'
            : null;

  return (
    <div className={canInquire ? 'pb-20 md:pb-0' : ''}>
      <Link
        to={wanted ? '/housing?view=wanted' : '/housing'}
        className="-ml-2 mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-control px-2 font-semibold text-ink-soft transition-colors hover:text-whitman-blue"
      >
        <ArrowLeft size={18} aria-hidden="true" />
        All housing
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
          {photos.length > 0 && (
            <>
              <div
                className="bg-primary-50"
              >
                <img
                  src={photos[shown]}
                  alt={`${listing.title}, ${shown + 1} of ${photos.length}`}
                  className="aspect-[4/3] max-h-[560px] w-full object-contain sm:aspect-[16/10]"
                />
              </div>
              {photos.length > 1 && (
                <div role="toolbar" aria-label="Photos" onKeyDown={(e) => moveThumb(e, setPhotoIndex)} className="flex gap-2 overflow-x-auto border-b border-line px-4 py-3 sm:px-6">
                  {photos.map((src, i) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setPhotoIndex(i)}
                      aria-pressed={shown === i}
                      aria-label={`Show photo ${i + 1}`}
                      className={`h-16 w-16 shrink-0 overflow-hidden rounded-control transition-shadow ${
                        shown === i ? 'ring-2 ring-sky ring-offset-2' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img src={src} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          <header className="bg-whitman-fill px-6 pb-7 pt-6 text-white sm:px-8">
            <p className="mb-4 text-primary-100">
              {TYPE_LABELS[listing.type]} ·{' '}
              <span className="font-semibold text-white">{formatDateRange(listing.availableFrom, listing.availableTo)}</span>
            </p>
            <h1 className="text-heading text-white">{listing.title}</h1>
            <Rent listing={listing} className="mt-3 text-heading font-bold text-white" />
            {place && (
              <p className="mt-3 flex items-center gap-1.5 text-white/80">
                <MapPin size={16} className="shrink-0" aria-hidden="true" />
                {place}
              </p>
            )}
          </header>

          <dl className="grid gap-x-8 gap-y-6 px-6 py-6 sm:grid-cols-2 sm:px-8">
            <div>
              <dt className="text-sm text-ink-soft">{wanted ? 'Budget' : 'Rent'}</dt>
              <dd className="mt-1 font-semibold">
                {wanted ? 'Up to ' : ''}${listing.rentMonthly.toLocaleString('en-US')} a month
                {!wanted && (listing.utilitiesIncluded ? ', utilities included' : ', plus utilities')}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ink-soft">{wanted ? 'Dates' : 'Available'}</dt>
              <dd className="mt-1 font-semibold">{formatDateRange(listing.availableFrom, listing.availableTo)}</dd>
            </div>
            {!wanted && (
              <div>
                <dt className="text-sm text-ink-soft">Rooms open</dt>
                <dd className="mt-1 font-semibold">{listing.status === 'FILLED' ? 'Filled' : listing.roomsAvailable}</dd>
              </div>
            )}
            {facts.length > 0 && (
              <div>
                <dt className="text-sm text-ink-soft">Details</dt>
                <dd className="mt-1 font-semibold">{facts.join(' · ')}</dd>
              </div>
            )}
          </dl>

          {!wanted && (
            <section className="border-t border-line px-6 py-6 sm:px-8" aria-labelledby="location-heading">
              <h2 id="location-heading" className="mb-3 text-base font-bold">
                Location
              </h2>
              {mapsEnabled && hasPin && (
                <Suspense fallback={<div className="mb-4 h-64 rounded-control bg-primary-50" />}>
                  <RouteMap pin={{ lat: listing.lat!, lng: listing.lng! }} className="mb-4 h-64" />
                </Suspense>
              )}
              {listing.address ? (
                <p className="font-semibold text-ink">{listing.address}</p>
              ) : (
                <p className="flex items-start gap-2 text-ink-soft">
                  <Lock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  {isOwner
                    ? 'You didn’t add an address.'
                    : `${firstName} shares the exact address once they accept your inquiry.`}
                </p>
              )}
            </section>
          )}

          <section className="border-t border-line px-6 py-6 sm:px-8">
            <h2 className="mb-2 text-base font-bold">{wanted ? `About ${firstName}` : 'About this place'}</h2>
            <p className="max-w-prose whitespace-pre-line leading-relaxed text-ink">{listing.description}</p>
          </section>

          <section className="border-t border-line px-6 py-6 sm:px-8">
            <h2 className="mb-3 text-base font-bold">Posted by</h2>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Avatar name={owner.name} src={owner.avatarUrl} />
                <div>
                  <p className="flex items-center gap-1.5 font-semibold text-ink">
                    {owner.name}
                    {owner.isVerified && <BadgeCheck size={17} className="text-sky" aria-label="Verified Whitman account" />}
                  </p>
                  <p className="text-sm text-ink-soft">
                    {[owner.classYear && `Class of ${owner.classYear}`, owner.major, owner.pronouns].filter(Boolean).join(', ')}
                  </p>
                </div>
              </div>
              {!isOwner && (
                <div className="flex flex-wrap gap-2">
                  <MessageButton subjectType="HOUSING" subjectId={listing.id} name={owner.name} />
                  {owner.phone && (
                    <a href={`tel:${owner.phone}`} className="btn-secondary">
                      <Phone size={16} aria-hidden="true" />
                      Call {firstName}
                    </a>
                  )}
                  {owner.email && (
                    <a href={`mailto:${owner.email}`} className="btn-secondary">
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
              {isOwner && listing.status !== 'REMOVED' && listing.status !== 'CANCELLED' && (
                <>
                  <Link to={`/housing/${listing.id}/edit`} className="btn-ghost text-sm">
                    <Pencil size={15} aria-hidden="true" />
                    Edit
                  </Link>
                  {listing.status === 'FILLED' ? (
                    !listing.expired && (
                      <button
                        type="button"
                        onClick={() => handleSetStatus('ACTIVE')}
                        disabled={actionLoading === 'status'}
                        className="btn-ghost text-sm"
                      >
                        <RotateCcw size={15} aria-hidden="true" />
                        Reopen
                      </button>
                    )
                  ) : (
                    <button type="button" onClick={() => setConfirming('fill')} className="btn-ghost text-sm">
                      <CheckCircle2 size={15} aria-hidden="true" />
                      {wanted ? 'I found a place' : 'Mark as filled'}
                    </button>
                  )}
                </>
              )}
              {(isOwner || user?.isAdmin) && listing.status !== 'REMOVED' && listing.status !== 'CANCELLED' && (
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

        <aside className="space-y-4 lg:sticky lg:top-24" aria-label={isOwner ? 'Inquiries' : 'Get in touch'}>
          {isOwner ? (
            <div className="card p-6">
              <h2 className="mb-5 text-subhead">{wanted ? 'People who reached out' : 'Inquiries'}</h2>
              <InquiryList
                inquiries={listing.inquiries ?? []}
                busyId={actionLoading}
                canAccept={open}
                onRespond={handleRespond}
              />
            </div>
          ) : (
            <div className="card p-6">
              {userInquiry ? (
                <InquiryState
                  status={userInquiry.status}
                  name={firstName}
                  message={userInquiry.message}
                  busy={actionLoading === 'withdraw'}
                  onWithdraw={() => setConfirming('withdraw')}
                />
              ) : canInquire ? (
                <form onSubmit={handleSendInquiry}>
                  <h2 className="text-subhead">{wanted ? `Have a place for ${firstName}?` : 'Interested?'}</h2>
                  <p className="mt-1 text-ink-soft">
                    {firstName} will see your message and profile, and can accept or decline.
                    {!wanted && ' Accepting shares their contact details and the address with you.'}
                  </p>
                  <label className="label mt-5" htmlFor="inquiry-message">
                    Message
                  </label>
                  <textarea
                    ref={messageRef}
                    id="inquiry-message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="input min-h-[130px] resize-y"
                    placeholder={
                      wanted
                        ? 'I have a room open near campus from January…'
                        : 'Hi! I’m a junior looking for spring semester. When could I see it?'
                    }
                    maxLength={MAX_MESSAGE}
                    aria-describedby="inquiry-hint"
                    required
                  />
                  <p id="inquiry-hint" className="hint">
                    Your phone and Whitman email are shared with {firstName}.
                  </p>
                  <button
                    type="submit"
                    disabled={actionLoading === 'inquire' || message.trim().length < MIN_MESSAGE}
                    className="btn-primary mt-5 w-full"
                  >
                    {actionLoading === 'inquire' ? (
                      <>
                        <Spinner />
                        Sending…
                      </>
                    ) : (
                      'Send message'
                    )}
                  </button>
                </form>
              ) : (
                <>
                  <h2 className="text-subhead">No longer available</h2>
                  <p className="mt-1 text-ink-soft">
                    {wanted ? 'This post is closed.' : 'Post what you’re looking for and people with a room can reach out.'}
                  </p>
                  {!wanted && (
                    <Link to="/housing?view=wanted" className="btn-secondary mt-5 w-full">
                      Post what you’re looking for
                    </Link>
                  )}
                </>
              )}
            </div>
          )}

          {!isOwner && !wanted && (
            <div className="flex items-start gap-3 rounded-control border border-amber-200 bg-amber-50/60 p-4 text-sm text-amber-900">
              <ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>
                Never send a deposit or rent before you’ve seen the place and met the person. If something seems off,
                report it.
              </p>
            </div>
          )}
        </aside>
      </div>

      {/* On phones the message box sits below the listing, so keep a way to it in reach. */}
      {canInquire && (
        <div className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface px-4 py-3 md:hidden">
          <button
            type="button"
            onClick={() => {
              messageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              messageRef.current?.focus({ preventScroll: true });
            }}
            className="btn-primary w-full"
          >
            Message {firstName}
          </button>
        </div>
      )}

      {isOwner ? (
        <ConfirmDialog
          open={confirming === 'remove'}
          title="Remove this listing?"
          description='It comes off the list and pending inquiries are closed. This can’t be undone.'
          confirmLabel="Remove listing"
          busy={actionLoading === 'remove'}
          onConfirm={() => handleRemove()}
          onCancel={() => setConfirming(null)}
        />
      ) : (
        <ModeratorRemoveDialog
          open={confirming === 'remove'}
          title="Remove this listing?"
          description="This takes the listing down, closes pending inquiries, and hides its address and contact details. The lister is notified with your reason."
          confirmLabel="Remove listing"
          busy={actionLoading === 'remove'}
          onConfirm={handleRemove}
          onCancel={() => setConfirming(null)}
        />
      )}
      <ConfirmDialog
        open={confirming === 'fill'}
        title={wanted ? 'Mark that you found a place?' : 'Mark as filled?'}
        description={`It comes off the list and anyone still waiting is declined.${wanted ? '' : ' You can reopen it later.'}`}
        confirmLabel={wanted ? 'Found a place' : 'Mark as filled'}
        busy={actionLoading === 'status'}
        onConfirm={() => handleSetStatus('FILLED')}
        onCancel={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={confirming === 'withdraw'}
        title="Withdraw your inquiry?"
        description={`${firstName} won’t see your message anymore.`}
        confirmLabel="Withdraw"
        busy={actionLoading === 'withdraw'}
        onConfirm={handleWithdraw}
        onCancel={() => setConfirming(null)}
      />

      <Dialog
        open={showReportModal}
        onClose={() => setShowReportModal(false)}
        title="Report a problem"
        description="Tell us what happened. Reports go to Quack admins, not the person who posted."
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

function InquiryState({
  status,
  name,
  message,
  busy,
  onWithdraw,
}: {
  status: InquiryStatus;
  name: string;
  message: string;
  busy: boolean;
  onWithdraw: () => void;
}) {
  const content = {
    ACCEPTED: {
      Icon: CheckCircle2,
      color: 'text-emerald-700',
      title: `${name} accepted`,
      body: 'Their contact details are in “Posted by”. Reach out to set up a time.',
    },
    PENDING: {
      Icon: Hourglass,
      color: 'text-amber-700',
      title: `Waiting for ${name}`,
      body: 'You’ll get an email when they answer, and it shows here and in My housing.',
    },
    DECLINED: {
      Icon: XCircle,
      color: 'text-red-700',
      title: 'Not a match this time',
      body: 'Keep looking. New places get posted all the time.',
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
        {message}
      </blockquote>
      {status !== 'DECLINED' && (
        <button type="button" onClick={onWithdraw} disabled={busy} className="btn-danger mt-5 w-full">
          {busy && <Spinner />}
          Withdraw
        </button>
      )}
      {status === 'DECLINED' && (
        <Link to="/housing" className="btn-secondary mt-5 w-full">
          Browse places
        </Link>
      )}
    </div>
  );
}
