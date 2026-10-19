import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Lock, ShieldAlert } from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { LostFoundCategory, LostFoundForm, LostFoundKind, LostFoundPost } from '../types';
import LostFoundCard, { LF_CATEGORIES, LF_CATEGORY_ICONS, LF_CATEGORY_LABELS } from '../components/LostFoundCard';
import PhotoPicker from '../components/PhotoPicker';
import { Alert, EmptyState, PageHeader, Spinner } from '../components/ui';

interface PostLostFoundPageProps {
  // When rendered in Lost & found's side panel
  embedded?: boolean;
  // Called after posting instead of opening the new post
  onPosted?: () => void;
  // Shows a Cancel button that hands the reset back to the parent
  onCancel?: () => void;
  // Starts the form on what's being browsed
  defaultKind?: LostFoundKind;
  defaultCategory?: LostFoundCategory;
}

const MAX_DESCRIPTION = 2000;

/** Today as "YYYY-MM-DD" in local time. */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function PostLostFoundPage({ embedded = false, onPosted, onCancel, defaultKind, defaultCategory }: PostLostFoundPageProps = {}) {
  const { id } = useParams<{ id: string }>();
  const editing = Boolean(id) && !embedded;
  const navigate = useNavigate();
  const { user } = useAuth();
  const topRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  const [loadError, setLoadError] = useState('');
  const [isLoadingPost, setIsLoadingPost] = useState(editing);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // Shown only after a submit attempt, so the form isn't red before it's touched.
  const [showErrors, setShowErrors] = useState(false);

  const [kind, setKind] = useState<LostFoundKind>(defaultKind ?? 'LOST');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<LostFoundCategory | ''>(defaultCategory ?? '');
  const [location, setLocation] = useState('');
  const [happenedOn, setHappenedOn] = useState(today());
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [description, setDescription] = useState('');

  // The panel follows what's being browsed until someone picks.
  useEffect(() => {
    if (!editing && defaultKind) setKind(defaultKind);
  }, [editing, defaultKind]);
  useEffect(() => {
    if (!editing && defaultCategory) setCategory((c) => c || defaultCategory);
  }, [editing, defaultCategory]);

  // Editing starts from the saved post.
  useEffect(() => {
    if (!editing || !id) return;
    let cancelled = false;
    setIsLoadingPost(true);
    api
      .getLostFoundPost(id)
      .then(({ post }) => {
        if (cancelled) return;
        if (!post.isOwner) {
          setLoadError('Only the person who posted this can edit it.');
          return;
        }
        if (post.status === 'CANCELLED' || post.status === 'REMOVED') {
          setLoadError('This post has been taken down.');
          return;
        }
        setKind(post.kind);
        setTitle(post.title);
        setCategory(post.category);
        setLocation(post.location ?? '');
        setHappenedOn(post.happenedOn.slice(0, 10));
        setPhotoUrls(post.photoUrls);
        setDescription(post.description);
      })
      .catch((err) => !cancelled && setLoadError(err instanceof Error ? err.message : 'Failed to load post'))
      .finally(() => !cancelled && setIsLoadingPost(false));
    return () => {
      cancelled = true;
    };
  }, [editing, id]);

  const isLost = kind === 'LOST';
  const errors: string[] = [];
  if (title.trim().length < 3) errors.push('Give it a title of at least 3 characters.');
  if (!category) errors.push('Pick a category.');
  if (!happenedOn) errors.push(`Add the day you ${isLost ? 'lost' : 'found'} it.`);
  else if (happenedOn > today()) errors.push('That date is in the future.');
  if (description.trim().length < 10) errors.push('Add a short description (10+ characters).');

  const formData = (): LostFoundForm => ({
    kind,
    title: title.trim(),
    description: description.trim(),
    category: category || 'OTHER',
    location: location.trim() || null,
    happenedOn,
    photoUrls,
  });

  const reset = () => {
    setTitle('');
    setLocation('');
    setHappenedOn(today());
    setPhotoUrls([]);
    setDescription('');
    setShowErrors(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    if (errors.length > 0) {
      setShowErrors(true);
      return;
    }
    inFlight.current = true;
    setIsSaving(true);
    setError('');
    setNotice('');
    try {
      if (editing && id) {
        await api.updateLostFoundPost(id, formData());
        navigate(`/lost-found/${id}`);
      } else {
        const { post } = await api.createLostFoundPost(formData());
        if (onPosted) {
          reset();
          setNotice('Posted. It’s on the list now.');
          onPosted();
        } else {
          navigate(`/lost-found/${post.id}`);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save post');
      topRef.current?.scrollIntoView({ block: 'start' });
    } finally {
      inFlight.current = false;
      setIsSaving(false);
    }
  };

  if (isLoadingPost) {
    return (
      <div aria-hidden="true">
        <div className="skeleton mb-6 h-8 w-48" />
        <div className="card space-y-4 p-8">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-11 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon={<Lock size={22} />}
          title="This post can’t be edited"
          action={
            <Link to="/lost-found" className="btn-primary">
              Back to lost & found
            </Link>
          }
        >
          {loadError}
        </EmptyState>
      </div>
    );
  }

  const pad = embedded ? 'p-5' : 'p-6 sm:p-8';
  const pairGrid = embedded ? 'grid gap-5' : 'grid gap-5 sm:grid-cols-2';
  const tileClass = (active: boolean) =>
    `flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-control border px-1 py-2 text-xs font-semibold transition-colors duration-fast ${
      active
        ? 'border-whitman-fill bg-whitman-fill text-white shadow-sm'
        : 'border-line bg-surface text-ink-soft hover:border-whitman-blue hover:text-whitman-blue'
    }`;
  const kindClass = (active: boolean) =>
    `flex min-h-[48px] flex-1 items-center justify-center rounded-lg px-3 text-[0.9375rem] font-semibold transition-all duration-base ease-out-soft ${
      active ? 'bg-surface text-whitman-blue shadow-card' : 'text-ink-soft hover:text-whitman-blue'
    }`;

  const preview: LostFoundPost = {
    ...formData(),
    id: 'preview',
    posterId: user?.id ?? '',
    title: title || 'Your post',
    happenedOn: happenedOn || today(),
    status: 'ACTIVE',
    createdAt: new Date().toISOString(),
    poster: {
      id: user?.id ?? '',
      name: user?.name ?? 'You',
      avatarUrl: user?.avatarUrl,
      classYear: user?.classYear,
      isVerified: user?.isVerified ?? false,
    },
  };

  return (
    <div ref={topRef} className="scroll-mt-24">
      {!embedded && (
        <>
          {editing && (
            <Link
              to={`/lost-found/${id}`}
              className="-ml-2 mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-control px-2 font-semibold text-ink-soft transition-colors hover:text-whitman-blue"
            >
              <ArrowLeft size={18} aria-hidden="true" />
              Back to post
            </Link>
          )}
          <PageHeader
            title={editing ? 'Edit post' : 'Post to lost & found'}
            description={editing ? 'Changes show up right away.' : 'Lost something, or found something that isn’t yours? Post it here.'}
          />
        </>
      )}

      {error && (
        <Alert className="mb-6" onDismiss={() => setError('')}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" className="mb-6" onDismiss={() => setNotice('')}>
          {notice}
        </Alert>
      )}

      <div className={embedded ? '' : 'grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]'}>
        <form onSubmit={handleSubmit} className="card divide-y divide-line" aria-busy={isSaving} noValidate>
          <section className={`space-y-5 ${pad}`} aria-labelledby="post-heading">
            <h2 id="post-heading" className="text-subhead">
              What happened
            </h2>
            <div role="group" aria-label="Lost or found" className="flex gap-1 rounded-control bg-muted p-1">
              <button type="button" onClick={() => setKind('LOST')} aria-pressed={isLost} className={kindClass(isLost)}>
                I lost something
              </button>
              <button type="button" onClick={() => setKind('FOUND')} aria-pressed={!isLost} className={kindClass(!isLost)}>
                I found something
              </button>
            </div>
            <div>
              <label className="label" htmlFor="post-title">
                Title
              </label>
              <input
                id="post-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input"
                maxLength={80}
                placeholder={isLost ? 'Blue Hydro Flask with stickers' : 'Set of keys on a Whitman lanyard'}
                required
              />
            </div>
            <fieldset>
              <legend className="label">Category</legend>
              <div
                className={`grid gap-2 ${embedded ? 'grid-cols-3' : 'grid-cols-3 sm:grid-cols-5'} ${
                  showErrors && !category ? 'rounded-control ring-2 ring-red-300 ring-offset-2' : ''
                }`}
              >
                {LF_CATEGORIES.map((c) => {
                  const Icon = LF_CATEGORY_ICONS[c];
                  return (
                    <button key={c} type="button" onClick={() => setCategory(c)} aria-pressed={category === c} className={tileClass(category === c)}>
                      <Icon size={20} aria-hidden="true" />
                      {LF_CATEGORY_LABELS[c]}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <div className={pairGrid}>
              <div>
                <label className="label" htmlFor="post-location">
                  {isLost ? 'Where you last had it' : 'Where you found it'} <span className="font-normal text-ink-soft">(optional)</span>
                </label>
                <input
                  id="post-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="input"
                  maxLength={100}
                  placeholder="Reid, Penrose Library, Ankeny Field…"
                />
              </div>
              <div>
                <label className="label" htmlFor="post-date">
                  {isLost ? 'Day you lost it' : 'Day you found it'}
                </label>
                <input
                  id="post-date"
                  type="date"
                  value={happenedOn}
                  max={today()}
                  onChange={(e) => setHappenedOn(e.target.value)}
                  className="input"
                  required
                />
              </div>
            </div>
          </section>

          <section className={`space-y-3 ${pad}`} aria-labelledby="photos-heading">
            <h2 id="photos-heading" className="text-subhead">
              Photos <span className="text-base font-normal text-ink-soft">(optional)</span>
            </h2>
            <PhotoPicker
              id="post-photos"
              photos={photoUrls}
              onChange={setPhotoUrls}
              describedBy="photos-hint"
              upload={(photo) => api.uploadLostFoundPhoto(photo)}
            />
            <p id="photos-hint" className="hint">
              Up to 6. The first one is the cover.
            </p>
          </section>

          <section className={pad}>
            <label className="label" htmlFor="post-description">
              Description
            </label>
            <textarea
              id="post-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input min-h-[120px] resize-y"
              placeholder={
                isLost
                  ? 'Color, brand, anything that makes it yours, and the best way to get it back to you…'
                  : 'What it looks like and where it is now, e.g. “left it at the Reid front desk”…'
              }
              maxLength={MAX_DESCRIPTION}
              aria-describedby={isLost ? 'post-description-count' : 'post-description-hint post-description-count'}
              required
            />
            {!isLost && (
              <p id="post-description-hint" className="hint">
                Leave out one detail, like what’s inside or a name on it, so the owner can prove it’s theirs.
              </p>
            )}
            <p id="post-description-count" className="hint text-right">
              {description.length}/{MAX_DESCRIPTION}
            </p>
          </section>

          <div className={`space-y-4 ${pad}`}>
            <p className="flex items-start gap-2 text-sm text-ink-soft">
              <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                Don’t post photos of ID numbers, card numbers, or anything else someone could misuse. Found a Whitman ID or
                keys? You can also drop them at Campus Security.
              </span>
            </p>
            {showErrors && errors.length > 0 && (
              <Alert>
                <ul className="space-y-1">
                  {errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </Alert>
            )}
            <div className={`flex gap-3 ${embedded ? '' : 'sm:justify-end'}`}>
              {onCancel && (
                <button type="button" onClick={onCancel} disabled={isSaving} className="btn-secondary flex-1 sm:flex-none">
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                data-loading={isSaving || undefined}
                className="btn-primary flex-1 sm:min-w-[160px] sm:flex-none"
              >
                {isSaving ? (
                  <>
                    <Spinner />
                    {editing ? 'Saving…' : 'Posting…'}
                  </>
                ) : editing ? (
                  'Save changes'
                ) : isLost ? (
                  'Post lost item'
                ) : (
                  'Post found item'
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Live preview of the card other students will see */}
        {!embedded && (
          <aside className="hidden lg:sticky lg:top-24 lg:block" aria-label="Preview">
            <p className="mb-3 text-sm font-semibold text-ink-soft">Preview</p>
            <LostFoundCard post={preview} preview />
          </aside>
        )}
      </div>
    </div>
  );
}
