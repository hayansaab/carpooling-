import { CSSProperties, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LayoutGrid, PackageSearch, PanelRightClose, Plus, Search, X } from 'lucide-react';
import { api } from '../utils/api';
import { LostFoundCategory, LostFoundKind, LostFoundPost } from '../types';
import { plural } from '../utils/format';
import LostFoundCard, { LF_CATEGORIES, LF_CATEGORY_ICONS, LF_CATEGORY_LABELS } from '../components/LostFoundCard';
import { Alert, EmptyState, PageHeader } from '../components/ui';
import PostLostFoundPage from './PostLostFoundPage';

const KINDS: { value: LostFoundKind | ''; label: string }[] = [
  { value: '', label: 'Everything' },
  { value: 'LOST', label: 'Lost' },
  { value: 'FOUND', label: 'Found' },
];

export default function LostFoundPage() {
  // Lost/found and category live in the URL so links like /lost-found?kind=FOUND open them directly.
  const [searchParams, setSearchParams] = useSearchParams();
  const rawKind = searchParams.get('kind');
  const kind: LostFoundKind | '' = rawKind === 'LOST' || rawKind === 'FOUND' ? rawKind : '';
  const rawCategory = searchParams.get('category');
  const category = LF_CATEGORIES.includes(rawCategory as LostFoundCategory) ? (rawCategory as LostFoundCategory) : '';
  const setChip = (next: { kind?: LostFoundKind | ''; category?: LostFoundCategory | '' }) => {
    const params: Record<string, string> = {};
    const k = next.kind ?? kind;
    const c = next.category ?? category;
    if (k) params.kind = k;
    if (c) params.category = c;
    setSearchParams(params, { replace: true });
  };

  const [posts, setPosts] = useState<LostFoundPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  // Reloads the list after a post from the side panel
  const [version, setVersion] = useState(0);

  // The post panel stays hidden until asked for. On wide screens it sits beside
  // the list; on phones it opens inline, so scroll it into view.
  const [panelOpen, setPanelOpen] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const openPanel = () => {
    setPanelOpen(true);
    if (!window.matchMedia('(min-width: 1024px)').matches) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  };
  // Cancel in the panel remounts the form empty, hides the panel and goes
  // back to the list.
  const [formKey, setFormKey] = useState(0);
  const cancelForm = () => {
    setFormKey((k) => k + 1);
    setPanelOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // The draft is what's typed; `q` is what was searched.
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');

  const fetchPosts = async () => {
    setIsLoading(true);
    setError('');
    try {
      const { posts } = await api.getLostFoundPosts({
        kind: kind || undefined,
        category: category || undefined,
        q: q.trim() || undefined,
      });
      setPosts(posts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load lost & found');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPosts();
  }, [kind, category, q, version]);

  const clearSearch = () => {
    setDraft('');
    setQ('');
  };

  const clearAll = () => {
    clearSearch();
    setSearchParams({}, { replace: true });
  };

  const chipClass = (active: boolean) =>
    `inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[0.9375rem] font-semibold transition-colors duration-fast ${
      active
        ? 'bg-whitman-fill text-white shadow-sm'
        : 'border border-line bg-surface text-ink-soft hover:border-whitman-blue hover:text-whitman-blue'
    }`;

  const kindClass = (active: boolean) =>
    `flex min-h-[44px] flex-1 items-center justify-center rounded-lg px-4 text-[0.9375rem] font-semibold transition-all duration-base ease-out-soft sm:flex-none ${
      active ? 'bg-surface text-whitman-blue shadow-card' : 'text-ink-soft hover:text-whitman-blue'
    }`;

  const filtered = Boolean(kind || category || q);

  return (
    <div
      className={`grid items-start gap-x-8 lg:grid-rows-[auto_1fr] ${panelOpen ? 'lg:grid-cols-[minmax(0,1fr)_400px]' : ''}`}
    >
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
        <PageHeader
          title={category ? LF_CATEGORY_LABELS[category] : 'Lost & found'}
          description="Lost something on campus, or found something that isn’t yours? Help it get home."
          actions={
            <button
              type="button"
              onClick={() => (panelOpen ? setPanelOpen(false) : openPanel())}
              aria-expanded={panelOpen}
              aria-controls="lost-found-panel"
              className={panelOpen ? 'btn-secondary' : 'btn-primary'}
            >
              {panelOpen ? (
                <>
                  <PanelRightClose size={18} aria-hidden="true" />
                  Hide side panel
                </>
              ) : (
                <>
                  <Plus size={18} aria-hidden="true" />
                  Post something
                </>
              )}
            </button>
          }
        />

        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div role="group" aria-label="Lost or found" className="flex gap-1 rounded-control bg-muted p-1 sm:inline-flex">
            {KINDS.map(({ value, label }) => (
              <button key={label} type="button" onClick={() => setChip({ kind: value })} aria-pressed={kind === value} className={kindClass(kind === value)}>
                {label}
              </button>
            ))}
          </div>
          <form
            role="search"
            aria-label="Search lost & found"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(draft);
            }}
            className="relative flex-1 sm:max-w-sm"
          >
            <label className="sr-only" htmlFor="lf-q">
              Search
            </label>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint" size={18} aria-hidden="true" />
            <input
              id="lf-q"
              type="search"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (!e.target.value) setQ('');
              }}
              className="input pl-10"
              placeholder="AirPods, Reid, black North Face…"
            />
          </form>
        </div>

        {/* Categories apply right away; they don't need Search. */}
        <div role="group" aria-label="Category" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          <button type="button" onClick={() => setChip({ category: '' })} aria-pressed={!category} className={chipClass(!category)}>
            <LayoutGrid size={16} aria-hidden="true" />
            All
          </button>
          {LF_CATEGORIES.map((c) => {
            const Icon = LF_CATEGORY_ICONS[c];
            return (
              <button key={c} type="button" onClick={() => setChip({ category: c })} aria-pressed={category === c} className={chipClass(category === c)}>
                <Icon size={16} aria-hidden="true" />
                {LF_CATEGORY_LABELS[c]}
              </button>
            );
          })}
        </div>
      </div>

      <aside
        id="lost-found-panel"
        ref={panelRef}
        aria-labelledby="lost-found-panel-title"
        className={`${panelOpen ? 'block' : 'hidden'} mb-8 scroll-mt-24 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mb-0 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:rounded-panel lg:border lg:border-line lg:bg-surface/60 lg:p-4`}
      >
        <div className="mb-4">
          <h2 id="lost-found-panel-title" className="text-subhead">
            Post to lost & found
          </h2>
          <p className="mt-1 text-sm text-ink-soft">Students can message you if they recognize it.</p>
        </div>
        <PostLostFoundPage
          key={formKey}
          embedded
          onCancel={cancelForm}
          defaultKind={kind || undefined}
          defaultCategory={category || undefined}
          onPosted={() => setVersion((v) => v + 1)}
        />
      </aside>

      <div className="min-w-0 lg:col-start-1 lg:row-start-2">
        {error && (
          <Alert className="mb-6" onRetry={fetchPosts}>
            {error}
          </Alert>
        )}

        <p className="sr-only" aria-live="polite">
          {isLoading ? 'Loading posts' : error ? '' : `${plural(posts.length, 'post')} found`}
        </p>

        {isLoading ? (
          <div aria-hidden="true" className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] sm:gap-4">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="card overflow-hidden">
                <div className="skeleton aspect-[4/3] rounded-none" />
                <div className="p-4">
                  <div className="skeleton mb-3 h-5 w-24" />
                  <div className="skeleton mb-2 h-5 w-full" />
                  <div className="skeleton h-4 w-24" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? null : posts.length === 0 ? (
          filtered ? (
            <EmptyState
              icon={<Search size={22} />}
              title="Nothing matches"
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={openPanel} className="btn-primary">
                    Post something
                  </button>
                  <button type="button" onClick={clearAll} className="btn-secondary">
                    See everything
                  </button>
                </div>
              }
            >
              Try a different search, or post it so others can keep an eye out.
            </EmptyState>
          ) : (
            <EmptyState
              icon={<PackageSearch size={22} />}
              title="Nothing lost or found yet"
              action={
                <button type="button" onClick={openPanel} className="btn-primary">
                  Post something
                </button>
              }
            >
              Lost your keys or found someone’s water bottle? Post it here.
            </EmptyState>
          )
        ) : (
          <>
            {q && (
              <div className="mb-4 flex items-center gap-2 text-sm text-ink-soft">
                Results for “{q}”
                <button type="button" onClick={clearSearch} className="btn-ghost min-h-[36px] text-sm">
                  <X size={15} aria-hidden="true" />
                  Clear
                </button>
              </div>
            )}
            <div className="stagger grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] sm:gap-4">
              {posts.map((post, i) => (
                <LostFoundCard key={post.id} post={post} style={{ '--i': i } as CSSProperties} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
