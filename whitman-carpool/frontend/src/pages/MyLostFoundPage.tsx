import { CSSProperties, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronRight, PackageSearch } from 'lucide-react';
import { api } from '../utils/api';
import { LostFoundPost } from '../types';
import { LF_CATEGORY_LABELS, PostThumb, whenText } from '../components/LostFoundCard';
import { Alert, EmptyState, PageHeader, StatusBadge } from '../components/ui';

type TabId = 'open' | 'closed';

const isOpen = (post: LostFoundPost) => post.status === 'ACTIVE' && !post.expired;

/** A post's status as people should read it. */
const shownStatus = (post: LostFoundPost) =>
  post.status === 'ACTIVE' && post.expired ? 'EXPIRED' : post.status === 'RESOLVED' ? (post.kind === 'LOST' ? 'FOUND' : 'RETURNED') : post.status;

function Row({ post, style }: { post: LostFoundPost; style?: CSSProperties }) {
  const meta = [whenText(post), LF_CATEGORY_LABELS[post.category], post.expired && post.status === 'ACTIVE' && 'open it to renew']
    .filter(Boolean)
    .join(', ');
  return (
    <li style={style}>
      <Link to={`/lost-found/${post.id}`} className="card-hover group block p-4 sm:p-5">
        <div className="flex items-center gap-4">
          <PostThumb post={post} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="min-w-0 font-bold text-whitman-blue">{post.title}</p>
              <StatusBadge status={shownStatus(post)} />
            </div>
            <p className="text-sm text-ink-soft">{meta}</p>
          </div>
          <ChevronRight
            size={20}
            className="shrink-0 text-ink-faint transition-transform duration-base group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </div>
      </Link>
    </li>
  );
}

export default function MyLostFoundPage() {
  const [posts, setPosts] = useState<LostFoundPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<TabId>('open');
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ open: null, closed: null });

  const fetchData = async () => {
    setIsLoading(true);
    setError('');
    try {
      const { posts } = await api.getMyLostFound();
      setPosts(posts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your posts');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openPosts = posts.filter(isOpen);
  const closed = posts.filter((p) => !isOpen(p));

  const tabs = [
    { id: 'open' as const, label: 'Open', icon: PackageSearch, count: openPosts.length },
    { id: 'closed' as const, label: 'Resolved & closed', icon: CheckCircle2, count: closed.length },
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

  const rows = (list: LostFoundPost[]) => (
    <ul className="stagger space-y-3">
      {list.map((post, i) => (
        <Row key={post.id} post={post} style={{ '--i': i } as CSSProperties} />
      ))}
    </ul>
  );

  return (
    <div>
      <PageHeader title="My lost & found" description="Things you’ve lost or found, and what’s been sorted out." />

      {isLoading ? (
        <div aria-hidden="true">
          <div className="mb-6 flex gap-2">
            {[0, 1].map((i) => (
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
          <div role="tablist" aria-label="My lost & found" className="mb-6 flex gap-1 overflow-x-auto rounded-control bg-muted p-1 sm:inline-flex">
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

          <div key={activeTab} role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`} className="animate-fade-in">
            {activeTab === 'open' &&
              (openPosts.length === 0 ? (
                <EmptyState
                  icon={<PackageSearch size={22} />}
                  title="Nothing open"
                  action={
                    <Link to="/lost-found/new" className="btn-primary">
                      Post something
                    </Link>
                  }
                >
                  Lost something, or found something that isn’t yours? Post it and students can message you.
                </EmptyState>
              ) : (
                rows(openPosts)
              ))}

            {activeTab === 'closed' &&
              (closed.length === 0 ? (
                <EmptyState icon={<CheckCircle2 size={22} />} title="Nothing resolved yet">
                  Posts you mark found or returned, or that expire, show up here.
                </EmptyState>
              ) : (
                rows(closed)
              ))}
          </div>
        </>
      )}
    </div>
  );
}
