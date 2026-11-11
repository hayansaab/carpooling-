import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, CheckCircle2, Flag, MapPin, Pencil, RefreshCw, RotateCcw, ShieldAlert, XCircle } from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { LostFoundPost } from '../types';
import { formatLongDate, formatRelative, localDate } from '../utils/format';
import { KIND_LABELS, LF_CATEGORY_LABELS, PostPhoto, whenText } from '../components/LostFoundCard';
import { Alert, Avatar, ConfirmDialog, Dialog, EmptyState, Spinner } from '../components/ui';
import { moveThumb } from '../utils/keyboard';
import ModeratorRemoveDialog from '../components/ModeratorRemoveDialog';
import ReportReasonField, { reportReasonValid } from '../components/ReportReasonField';
import MessageButton from '../components/MessageButton';

type Confirming = 'remove' | 'resolve' | null;

export default function LostFoundDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [post, setPost] = useState<LostFoundPost | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const reportRef = useRef<HTMLTextAreaElement>(null);

  const fetchPost = async (showSkeleton = true) => {
    if (!id) return;
    if (showSkeleton) setIsLoading(true);
    setLoadError('');
    try {
      const { post } = await api.getLostFoundPost(id);
      setPost(post);
      if (showSkeleton) setPhotoIndex(0);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load post');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPost();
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

  const handleUpdate = async (data: { status?: 'ACTIVE' | 'RESOLVED'; renew?: true }, done: string) => {
    if (!id) return;
    const ok = await runAction('status', () => api.updateLostFoundPost(id, data), 'Failed to update post');
    setConfirming(null);
    if (ok) {
      setNotice(done);
      await fetchPost(false);
    }
  };

  const handleRemove = async (reason?: string) => {
    if (!id || !post) return;
    const ok = await runAction('remove', () => api.removeLostFoundPost(id, reason), 'Failed to remove post');
    setConfirming(null);
    if (ok) navigate(post.isOwner ? '/lost-found/mine' : '/lost-found');
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !reportReasonValid(reportReason)) return;
    const ok = await runAction('report', () => api.submitReport({ reportedPostId: id, reason: reportReason.trim() }), 'Failed to submit report');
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

  if (loadError || !post) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon={<XCircle size={22} />}
          title={loadError ? 'This post couldn’t be loaded' : 'Post not found'}
          action={
            <div className="flex gap-2">
              {loadError && (
                <button type="button" onClick={() => fetchPost()} className="btn-secondary">
                  Try again
                </button>
              )}
              <Link to="/lost-found" className="btn-primary">
                Back to lost & found
              </Link>
            </div>
          }
        >
          {loadError || 'It may have been taken down.'}
        </EmptyState>
      </div>
    );
  }

  const { isOwner, poster } = post;
  const isLost = post.kind === 'LOST';
  const firstName = poster.name.split(' ')[0];
  const takenDown = post.status === 'REMOVED' || post.status === 'CANCELLED';
  const open = post.status === 'ACTIVE' && !post.expired;
  const photos = post.photoUrls;
  const resolvedLabel = isLost ? 'Found' : 'Returned';
  const closedNote =
    post.status === 'REMOVED'
      ? 'An admin took this post down.'
      : post.status === 'CANCELLED'
        ? 'This post was taken down.'
        : post.status === 'RESOLVED'
          ? isLost
            ? `${isOwner ? 'You' : firstName} got it back.`
            : 'This has been returned to its owner.'
          : post.expired
            ? isOwner
              ? 'This post has been up for 60 days, so it’s hidden from browse. Renew it to put it back.'
              : 'This post has expired.'
            : null;

  const facts = [
    { label: isLost ? 'Lost on' : 'Found on', value: formatLongDate(localDate(post.happenedOn).toISOString()) },
    { label: isLost ? 'Last seen' : 'Found at', value: post.location || 'Not given' },
    { label: 'Category', value: LF_CATEGORY_LABELS[post.category] },
    { label: 'Posted', value: formatRelative(post.createdAt) },
  ];

  return (
    <div>
      <Link
        to="/lost-found"
        className="-ml-2 mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-control px-2 font-semibold text-ink-soft transition-colors hover:text-whitman-blue"
      >
        <ArrowLeft size={18} aria-hidden="true" />
        Lost & found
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
            <PostPhoto
              src={photos[photoIndex]}
              category={post.category}
              alt={photos.length ? `${post.title}, ${photoIndex + 1} of ${photos.length}` : ''}
              className="aspect-[4/3] max-h-[560px] w-full !object-contain sm:aspect-[16/10]"
            />
            {post.status === 'RESOLVED' && (
              <span className="absolute left-4 top-4 rounded-full bg-whitman-navy px-3 py-1 text-sm font-bold text-white">{resolvedLabel}</span>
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
              <span className="font-semibold text-white">{KIND_LABELS[post.kind]}</span> · {LF_CATEGORY_LABELS[post.category]}
            </p>
            <h1 className="text-heading text-white">{post.title}</h1>
            <p className="mt-3 font-semibold text-white">{whenText(post)}</p>
            {post.location && (
              <p className="mt-2 flex items-center gap-1.5 text-white/80">
                <MapPin size={16} className="shrink-0" aria-hidden="true" />
                {post.location}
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
            <h2 className="mb-2 text-base font-bold">Details</h2>
            <p className="max-w-prose whitespace-pre-line leading-relaxed text-ink">{post.description}</p>
          </section>

          <section className="border-t border-line px-6 py-6 sm:px-8">
            <h2 className="mb-3 text-base font-bold">Posted by</h2>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Avatar name={poster.name} src={poster.avatarUrl} />
                <div>
                  <p className="flex items-center gap-1.5 font-semibold text-ink">
                    {poster.name}
                    {poster.isVerified && <BadgeCheck size={17} className="text-sky" aria-label="Verified Whitman account" />}
                  </p>
                  <p className="text-sm text-ink-soft">
                    {[poster.classYear && `Class of ${poster.classYear}`, poster.major, poster.pronouns].filter(Boolean).join(', ')}
                  </p>
                </div>
              </div>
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
                  <Link to={`/lost-found/${post.id}/edit`} className="btn-ghost text-sm">
                    <Pencil size={15} aria-hidden="true" />
                    Edit
                  </Link>
                  {post.expired && post.status === 'ACTIVE' && (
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
                  {post.status === 'RESOLVED' ? (
                    <button
                      type="button"
                      onClick={() => handleUpdate({ status: 'ACTIVE' }, 'Reopened. It’s back on the list.')}
                      disabled={actionLoading === 'status'}
                      className="btn-ghost text-sm"
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                      Reopen
                    </button>
                  ) : (
                    <button type="button" onClick={() => setConfirming('resolve')} className="btn-ghost text-sm">
                      <CheckCircle2 size={15} aria-hidden="true" />
                      {isLost ? 'I got it back' : 'Mark as returned'}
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

        <aside className="space-y-4 lg:sticky lg:top-24" aria-label="Get in touch">
          {!isOwner && (
            <div className="card p-6">
              {open ? (
                <>
                  <h2 className="text-subhead">{isLost ? 'Seen it?' : 'Is this yours?'}</h2>
                  <p className="mt-1 text-ink-soft">
                    {isLost
                      ? `Message ${firstName} if you’ve found it or know where it is.`
                      : `Message ${firstName} and describe something only the owner would know, like what’s inside or a mark on it.`}
                  </p>
                  <div className="mt-5 [&>span]:flex [&_button]:w-full">
                    <MessageButton subjectType="LOST_FOUND" subjectId={post.id} name={poster.name} primary />
                  </div>
                </>
              ) : (
                <>
                  <h2 className="text-subhead">No longer open</h2>
                  <p className="mt-1 text-ink-soft">New things get posted all the time.</p>
                  <Link to="/lost-found" className="btn-secondary mt-5 w-full">
                    Browse lost & found
                  </Link>
                </>
              )}
            </div>
          )}

          {isOwner && open && (
            <div className="card p-6">
              <h2 className="text-subhead">{isLost ? 'Hoping it turns up' : 'Waiting for the owner'}</h2>
              <p className="mt-1 text-ink-soft">
                Messages about this post show up in your inbox. Mark it {isLost ? 'found' : 'returned'} once it’s sorted.
              </p>
              <Link to="/inbox" className="btn-secondary mt-5 w-full">
                Open inbox
              </Link>
            </div>
          )}

          {!isOwner && (
            <div className="flex items-start gap-3 rounded-control border border-amber-200 bg-amber-50/60 p-4 text-sm text-amber-900">
              <ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>
                Hand things off somewhere public on campus, like Reid. Never pay a “reward” up front to get something back. If
                something seems off, report it.
              </p>
            </div>
          )}
        </aside>
      </div>

      {isOwner ? (
        <ConfirmDialog
          open={confirming === 'remove'}
          title="Remove this post?"
          description='It comes off the list. This can’t be undone.'
          confirmLabel="Remove post"
          busy={actionLoading === 'remove'}
          onConfirm={() => handleRemove()}
          onCancel={() => setConfirming(null)}
        />
      ) : (
        <ModeratorRemoveDialog
          open={confirming === 'remove'}
          title="Remove this post?"
          description="This takes the post down for everyone. The poster is notified with your reason."
          confirmLabel="Remove post"
          busy={actionLoading === 'remove'}
          onConfirm={handleRemove}
          onCancel={() => setConfirming(null)}
        />
      )}
      <ConfirmDialog
        open={confirming === 'resolve'}
        title={isLost ? 'Got it back?' : 'Mark as returned?'}
        description="It comes off the list. You can reopen it later."
        confirmLabel={isLost ? 'I got it back' : 'Mark as returned'}
        busy={actionLoading === 'status'}
        onConfirm={() => handleUpdate({ status: 'RESOLVED' }, isLost ? 'Glad it turned up.' : 'Marked as returned. Thanks for helping out.')}
        onCancel={() => setConfirming(null)}
      />

      <Dialog
        open={showReportModal}
        onClose={() => setShowReportModal(false)}
        title="Report a problem"
        description="Tell us what happened. Reports go to Quack admins, not the poster."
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
