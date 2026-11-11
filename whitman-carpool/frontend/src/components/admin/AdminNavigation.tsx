import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3, Check, Menu, MessageSquare, Settings, Users } from 'lucide-react';

const sections = [
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
  { key: 'members', label: 'Members', icon: Users },
  { key: 'reports', label: 'Reports and feedback', icon: MessageSquare },
  { key: 'settings', label: 'Website settings', icon: Settings },
];

export default function AdminNavigation() {
  const [open, setOpen] = useState(false);
  const [params] = useSearchParams();
  const current = params.get('section') || 'analytics';
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const pointer = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', pointer); document.removeEventListener('keydown', key); };
  }, [open]);
  return <div className="relative" ref={root}>
    <button ref={button} type="button" aria-label="Dashboard sections" aria-expanded={open} aria-controls="admin-sections" onClick={() => setOpen(!open)} className="flex h-11 w-11 items-center justify-center rounded-full text-whitman-blue hover:bg-muted">
      <Menu size={22} aria-hidden="true" />
    </button>
    {open && <nav id="admin-sections" aria-label="Dashboard sections" className="absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-panel bg-surface p-2 shadow-raised">
      <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-ink-soft">Admin dashboard</p>
      {sections.map(({ key, label, icon: Icon }) => <Link key={key} to={`/admin?section=${key}`} aria-current={key === current ? 'page' : undefined} onClick={() => { setOpen(false); button.current?.focus(); }} className={`flex min-h-12 items-center gap-3 rounded-lg px-3 py-3 font-semibold ${key === current ? 'bg-whitman-fill text-white' : 'text-ink hover:bg-muted'}`}>
        <Icon size={19} aria-hidden="true" /><span className="flex-1">{label}</span>{key === current && <Check size={17} aria-hidden="true" />}
      </Link>)}
      <Link to="/" onClick={() => setOpen(false)} className="mt-2 block border-t border-line px-3 py-3 text-sm text-ink-soft">Back to website</Link>
    </nav>}
  </div>;
}
