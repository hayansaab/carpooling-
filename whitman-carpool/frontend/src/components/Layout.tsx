import AdminNavigation from './admin/AdminNavigation';
import { useSiteSettings, featureForPath, FEATURE_LABELS } from '../context/SiteSettingsContext';
import { RefObject, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BarChart3, Bell, MessageCircle, CalendarCheck, CalendarDays, Car, Check, ChevronDown, ChevronRight, Home, House, ListChecks, LogOut, Menu, Moon, PackageSearch, Store, Sun, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Avatar, Wordmark } from './ui';
import DuckAssistant from './DuckAssistant';
import TimeZonePrompt from './TimeZonePrompt';
import { useTheme } from '../hooks/useTheme';
import { api } from '../utils/api';
import { formatRelative } from '../utils/format';
import type { Notification } from '../types';

type Section = 'carpool' | 'housing' | 'marketplace' | 'lostfound' | 'events';

// Each service has its own nav. Ride requests and posting a ride live inside
// Home, so its tab also stays active on the standalone post-ride route; the
// same goes for the Housing and Marketplace browse tabs and their post routes.
const NAVS: Record<Section, { to: string; label: string; short: string; icon: typeof Home; alsoActiveOn: string[]; end?: boolean }[]> = {
  carpool: [
    { to: '/rides', label: 'Home', short: 'Home', icon: Home, alsoActiveOn: ['/post-ride'] },
    { to: '/my-rides', label: 'My rides', short: 'My rides', icon: ListChecks, alsoActiveOn: [] },
  ],
  housing: [
    { to: '/housing', label: 'Browse', short: 'Browse', icon: House, alsoActiveOn: ['/housing/new'], end: true },
    { to: '/housing/mine', label: 'My housing', short: 'My housing', icon: ListChecks, alsoActiveOn: [] },
  ],
  marketplace: [
    { to: '/marketplace', label: 'Browse', short: 'Browse', icon: Store, alsoActiveOn: ['/marketplace/new'], end: true },
    { to: '/marketplace/mine', label: 'My marketplace', short: 'My items', icon: ListChecks, alsoActiveOn: [] },
  ],
  lostfound: [
    { to: '/lost-found', label: 'Browse', short: 'Browse', icon: PackageSearch, alsoActiveOn: ['/lost-found/new'], end: true },
    { to: '/lost-found/mine', label: 'My lost & found', short: 'My posts', icon: ListChecks, alsoActiveOn: [] },
  ],
  events: [
    { to: '/events', label: 'What’s happening', short: 'Happening', icon: CalendarDays, alsoActiveOn: [], end: true },
    { to: '/events/going', label: 'My events', short: 'My events', icon: CalendarCheck, alsoActiveOn: [] },
  ],
};

const PRODUCT: Record<Section, string> = { carpool: 'Rides', housing: 'Housing', marketplace: 'Marketplace', lostfound: 'Lost & found', events: 'Events' };

// Profile and admin pages belong to no service, so they keep the nav of the
// one the person came from.
const SECTION_KEY = 'lastSection';
function rememberedSection(): Section {
  try {
    const saved = sessionStorage.getItem(SECTION_KEY);
    return saved && saved in NAVS ? (saved as Section) : 'carpool';
  } catch {
    return 'carpool';
  }
}

function sectionFor(pathname: string): Section | null {
  if (pathname.startsWith('/housing')) return 'housing';
  if (pathname.startsWith('/marketplace')) return 'marketplace';
  if (pathname.startsWith('/lost-found')) return 'lostfound';
  if (pathname.startsWith('/events')) return 'events';
  if (pathname.startsWith('/rides') || pathname === '/post-ride' || pathname === '/my-rides') return 'carpool';
  return null;
}

// Quack services reachable from the menu.
const SERVICES: { key?: Section; label: string; description: string; icon: typeof Car; to?: string }[] = [
  { key: 'carpool', label: 'Rides', description: 'Share rides in and out of town', icon: Car, to: '/rides' },
  { key: 'housing', label: 'Housing', description: 'Rooms, sublets, and roommates', icon: House, to: '/housing' },
  { key: 'marketplace', label: 'Marketplace', description: 'Buy, sell, and give away', icon: Store, to: '/marketplace' },
  { key: 'lostfound', label: 'Lost & found', description: 'Lost it? Found it? Post it', icon: PackageSearch, to: '/lost-found' },
  { key: 'events', label: 'Events', description: "What's happening on campus", icon: CalendarDays, to: '/events' },
];

/** Closes a dropdown on an outside click or Escape, returning focus to its button. */
function useDismiss(
  open: boolean,
  setOpen: (open: boolean) => void,
  wrapRef: RefObject<HTMLElement>,
  buttonRef: RefObject<HTMLButtonElement>
) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen, wrapRef, buttonRef]);
}

function ServicesMenu({ current }: { current: Section }) {
  const { features } = useSiteSettings();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useDismiss(open, setOpen, wrapRef, buttonRef);

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={menuId}
        className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-whitman-blue transition-colors hover:bg-whitman-blue/5"
      >
        <Menu size={22} aria-hidden="true" />
        <span className="sr-only">Quack services</span>
      </button>

      {open && (
        <div
          id={menuId}
          className="menu-enter absolute left-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-panel bg-surface p-2 shadow-raised"
        >
          <p className="px-3 pb-2 pt-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-ink-soft">
            Quack
          </p>
          {SERVICES.filter((service) => { const key = featureForPath(service.to || ''); return key && features?.[key]; }).map(({ key, label, description, icon: Icon, to }) => {
            const isCurrent = key === current;
            const body = (
              <>
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                    isCurrent ? 'bg-whitman-fill text-white' : 'bg-whitman-cream text-whitman-blue'
                  }`}
                >
                  <Icon size={20} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{label}</span>
                  <span className="block truncate text-sm text-ink-soft">{description}</span>
                </span>
                {isCurrent ? (
                  <Check size={18} className="shrink-0 text-whitman-blue" aria-label="Current" />
                ) : to ? (
                  <ChevronRight size={18} className="shrink-0 text-ink-faint" aria-hidden="true" />
                ) : (
                  <span className="shrink-0 rounded-full bg-whitman-cream px-2 py-0.5 text-xs font-semibold text-ink-soft">
                    Soon
                  </span>
                )}
              </>
            );
            const rowClass = 'flex min-h-[56px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors';
            return to ? (
              <Link
                key={label}
                to={to}
                onClick={() => setOpen(false)}
                aria-current={isCurrent ? 'page' : undefined}
                className={`${rowClass} hover:bg-whitman-cream`}
              >
                {body}
              </Link>
            ) : (
              // Not built yet: shown so people know it's coming, but does nothing.
              <button key={label} type="button" aria-disabled="true" className={`${rowClass} cursor-default`}>
                {body}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AccountMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useDismiss(open, setOpen, wrapRef, buttonRef);

  const itemClass =
    'flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-[0.9375rem] font-medium text-ink transition-colors hover:bg-whitman-cream';

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={menuId}
        className="flex min-h-[44px] items-center gap-2 rounded-full py-1 pl-1 pr-2.5 transition-colors hover:bg-whitman-blue/5"
      >
        <Avatar name={user?.name ?? '?'} src={user?.avatarUrl} size="sm" />
        <span className="hidden text-[0.9375rem] font-semibold text-ink sm:inline">
          {user?.name?.split(' ')[0]}
        </span>
        <ChevronDown
          size={16}
          className={`text-ink-soft transition-transform duration-base ease-out-soft ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
        <span className="sr-only">Account menu</span>
      </button>

      {open && (
        <div
          id={menuId}
          className="menu-enter absolute right-0 top-full z-50 mt-2 w-64 rounded-panel bg-surface p-2 shadow-raised"
        >
          <div className="border-b border-line px-3 pb-3 pt-2">
            <p className="truncate font-semibold text-ink">{user?.name}</p>
            <p className="truncate text-sm text-ink-soft">{user?.email}</p>
          </div>
          <div className="pt-2">
            <Link to="/profile" onClick={() => setOpen(false)} className={itemClass}>
              <User size={18} className="text-ink-soft" aria-hidden="true" />
              Profile
            </Link>
            {user?.isAdmin && (
              <Link to="/admin" onClick={() => setOpen(false)} className={itemClass}>
                <BarChart3 size={18} className="text-ink-soft" aria-hidden="true" />
                Admin dashboard
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login');
              }}
              className={itemClass}
            >
              <LogOut size={18} className="text-ink-soft" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const POLL_MS = 30_000;

// Fired by the inbox page after it marks a thread read, so the badge updates right away
export const INBOX_CHANGED = 'quack:inbox-changed';

function InboxButton() {
  const { pathname } = useLocation();
  const [unread, setUnread] = useState(0);

  const refresh = useCallback(() => {
    if (document.hidden) return;
    api.getUnreadMessageCount().then(({ unreadCount }) => setUnread(unreadCount)).catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, POLL_MS);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener(INBOX_CHANGED, refresh);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener(INBOX_CHANGED, refresh);
    };
  }, [refresh]);

  const current = pathname.startsWith('/inbox');
  return (
    <Link
      to="/inbox"
      aria-current={current ? 'page' : undefined}
      className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-whitman-blue/5 hover:text-whitman-blue ${
        current ? 'text-whitman-blue' : 'text-ink-soft'
      }`}
    >
      <MessageCircle size={20} aria-hidden="true" />
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="absolute right-1.5 top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[0.6875rem] font-bold leading-none text-white"
        >
          {unread > 9 ? '9+' : unread}
        </span>
      )}
      <span className="sr-only">{unread > 0 ? `Inbox, ${unread} unread` : 'Inbox'}</span>
    </Link>
  );
}

function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<Notification[] | null>(null);
  const [failed, setFailed] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useDismiss(open, setOpen, wrapRef, buttonRef);

  const refreshCount = useCallback(() => {
    if (document.hidden) return;
    api.getUnreadCount().then(({ unreadCount }) => setUnread(unreadCount)).catch(() => {});
  }, []);

  // Poll while the tab is visible, and catch up as soon as it comes back
  useEffect(() => {
    refreshCount();
    const id = setInterval(refreshCount, POLL_MS);
    document.addEventListener('visibilitychange', refreshCount);
    window.addEventListener('focus', refreshCount);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', refreshCount);
      window.removeEventListener('focus', refreshCount);
    };
  }, [refreshCount]);

  useEffect(() => {
    if (!open) return;
    setFailed(false);
    api
      .getNotifications()
      .then(({ notifications, unreadCount }) => {
        setItems(notifications);
        setUnread(unreadCount);
      })
      .catch(() => setFailed(true));
  }, [open]);

  const openItem = (n: Notification) => {
    setOpen(false);
    if (!n.readAt) {
      const readAt = new Date().toISOString();
      setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, readAt } : x)) ?? null);
      setUnread((c) => Math.max(0, c - 1));
      api.markNotificationRead(n.id).catch(() => {});
    }
    navigate(n.link);
  };

  const markAll = () => {
    const readAt = new Date().toISOString();
    setItems((list) => list?.map((x) => ({ ...x, readAt: x.readAt ?? readAt })) ?? null);
    setUnread(0);
    api.markAllNotificationsRead().catch(() => {});
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={menuId}
        className="relative flex h-11 w-11 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-whitman-blue/5 hover:text-whitman-blue"
      >
        <Bell size={20} aria-hidden="true" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-1.5 top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[0.6875rem] font-bold leading-none text-white"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
        <span className="sr-only">{unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}</span>
      </button>

      {open && (
        <div
          id={menuId}
          className="menu-enter absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-panel bg-surface p-2 shadow-raised"
        >
          <div className="flex items-center justify-between border-b border-line px-3 pb-2 pt-1.5">
            <p className="font-semibold text-ink">Notifications</p>
            {unread > 0 && (
              <button type="button" onClick={markAll} className="text-sm font-semibold text-whitman-blue hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto pt-1">
            {failed ? (
              <p className="px-3 py-6 text-center text-sm text-ink-soft">Couldn’t load notifications.</p>
            ) : items === null ? (
              <p className="px-3 py-6 text-center text-sm text-ink-soft">Loading…</p>
            ) : items.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-ink-soft">
                Nothing yet. You’ll hear here when someone offers you a ride or answers a request.
              </p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => openItem(n)}
                  className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-whitman-cream"
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? 'bg-transparent' : 'bg-whitman-blue'}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm ${n.readAt ? 'text-ink-soft' : 'font-medium text-ink'}`}>
                      {n.message}
                      {!n.readAt && <span className="sr-only"> (unread)</span>}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-faint">{formatRelative(n.createdAt)}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ThemeToggle() {
  const { dark, toggle } = useTheme();
  const Icon = dark ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-whitman-blue/5 hover:text-whitman-blue"
    >
      <Icon size={20} aria-hidden="true" />
    </button>
  );
}

export default function Layout() {
  const { pathname } = useLocation();
  const isHub = pathname === '/';
  const isAdmin = pathname === '/admin';
  const { features, blocked, error: settingsError, refresh: refreshSettings } = useSiteSettings();
  const pageFeature = featureForPath(pathname);
  const unavailable = pageFeature && features?.[pageFeature] === false;
  const section = sectionFor(pathname) ?? rememberedSection();
  // The hub belongs to no service, so it shows no service nav.
  const sectionFeature = section === 'carpool' ? 'rides' : section === 'lostfound' ? 'lostFound' : section;
  const nav = isHub || isAdmin || !features?.[sectionFeature] ? [] : NAVS[section];
  // Browse pages span the whole window so their side panel sits at the right edge.
  const fullWidth = pathname === '/rides' || pathname === '/housing' || pathname === '/marketplace' || pathname === '/lost-found' || pathname === '/events';
  const active = (isActive: boolean, alsoActiveOn: string[]) => isActive || alsoActiveOn.includes(pathname);

  // Keep each new page starting at the top, and tell screen readers a new page
  // loaded: an SPA route change is silent otherwise. Focus moves to the page's
  // heading (or the main region while it loads) and the tab title follows it.
  const firstRender = useRef(true);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      const main = document.getElementById('main');
      if (!main || main.contains(document.activeElement)) return;
      const heading = main.querySelector<HTMLElement>('h1');
      const target = heading ?? main;
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }, 50);
    return () => window.clearTimeout(t);
  }, [pathname]);

  // Name the browser tab after the page so it's announced and findable.
  // Watches the heading, since detail pages only render it once data arrives.
  useEffect(() => {
    const main = document.getElementById('main');
    if (!main) return;
    const sync = () => {
      const heading = main.querySelector('h1')?.textContent?.trim();
      const title = heading ? `${heading} · Quack` : 'Quack';
      if (document.title !== title) document.title = title;
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(main, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(SECTION_KEY, section);
    } catch {
      // Private mode: Profile just falls back to the Rides nav.
    }
  }, [section]);

  return (
    <div className="flex min-h-screen flex-col bg-whitman-cream">
      <a
        href="#main"
        className="sr-only z-[70] rounded-control bg-surface px-4 py-2 font-semibold text-whitman-blue shadow-raised focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-50 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center gap-6 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            {isAdmin ? <AdminNavigation /> : <ServicesMenu current={section} />}
            <Link to="/" className="rounded-control" aria-label="Quack, home">
              <Wordmark product={isAdmin ? 'Admin' : isHub ? undefined : PRODUCT[section]} />
            </Link>
          </div>

          <nav aria-label="Main" className="hidden h-full items-stretch gap-1 md:flex">
            {nav.map(({ to, label, alsoActiveOn, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `group relative flex items-center px-3 text-[0.9375rem] font-semibold transition-colors duration-fast ${
                    active(isActive, alsoActiveOn) ? 'text-whitman-blue' : 'text-ink-soft hover:text-whitman-blue'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {label}
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-whitman-blue transition-transform duration-base ease-out-soft ${
                        active(isActive, alsoActiveOn) ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-50'
                      }`}
                    />
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-1">
            {!isAdmin && <><InboxButton /><NotificationBell /></>}
            <ThemeToggle />
            <AccountMenu />
          </div>
        </div>
      </header>

      <main
        id="main"
        className={
          isHub
            ? 'w-full flex-1'
            : `mx-auto w-full flex-1 px-4 pb-28 pt-6 sm:px-6 sm:pt-10 md:pb-16 ${fullWidth ? 'lg:pl-8 lg:pr-4' : 'max-w-6xl lg:px-8'}`
        }
      >
        {!isAdmin && <TimeZonePrompt className={isHub ? 'mx-4 mt-6 sm:mx-auto sm:max-w-3xl' : ''} />}
        <div key={pathname} className="route-enter">
          {pageFeature && !features ? <div className="card p-6" role="status">{settingsError || 'Loading website settings…'}{settingsError && <button className="btn-secondary ml-3" onClick={refreshSettings}>Retry</button>}</div> : unavailable ? <section className="card p-8">{blocked.includes(pageFeature) ? <><h1 className="text-heading">You don’t have access to {FEATURE_LABELS[pageFeature]}</h1><p className="mt-3 text-ink-soft">A Quack admin has limited which sections your account can use. Contact an admin if you think this is a mistake.</p></> : <><h1 className="text-heading">{FEATURE_LABELS[pageFeature]} is currently turned off</h1><p className="mt-3 text-ink-soft">This section is unavailable. Please check back later.</p></>}<Link to="/" className="btn-primary mt-6">Back to home</Link></section> : <Outlet />}
        </div>
      </main>

      {/* Thumb-reach navigation on phones */}
      {nav.length > 0 && (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          <div className="grid grid-cols-2">
            {nav.map(({ to, short, icon: Icon, alsoActiveOn, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `relative flex min-h-[60px] flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors duration-fast ${
                    active(isActive, alsoActiveOn) ? 'text-whitman-blue' : 'text-ink-soft'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-6 top-0 h-[3px] rounded-b-full bg-whitman-blue transition-transform duration-base ease-out-soft ${
                        active(isActive, alsoActiveOn) ? 'scale-x-100' : 'scale-x-0'
                      }`}
                    />
                    <Icon size={22} strokeWidth={active(isActive, alsoActiveOn) ? 2.4 : 2} aria-hidden="true" />
                    {short}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      )}

      {!isAdmin && <DuckAssistant raised={nav.length > 0} />}
    </div>
  );
}
