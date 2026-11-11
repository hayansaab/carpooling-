import { featureForPath, useSiteSettings } from '../context/SiteSettingsContext';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Car, House, PackageSearch, Store } from 'lucide-react';
import RoadScene from '../components/RoadScene';
import { useAuth } from '../context/AuthContext';

const TILES: { to: string; label: string; description: string; icon: typeof Car }[] = [
  { to: '/rides', label: 'Rides', description: 'Share rides in and out of town', icon: Car },
  { to: '/marketplace', label: 'Marketplace', description: 'Buy, sell, and give away', icon: Store },
  { to: '/events', label: 'Events', description: "What's happening on campus", icon: CalendarDays },
  { to: '/housing', label: 'Housing', description: 'Rooms, sublets, and roommates', icon: House },
  { to: '/lost-found', label: 'Lost & found', description: 'Lost it? Found it? Post it', icon: PackageSearch },
];

// The car rolls in once per page load, not every time someone comes back here.
let entranceShown = false;

/** Landing page after sign-in and behind the logo: the road scene and one big tile per service. */
export default function HubPage() {
  const { user } = useAuth();
  const { features, error, refresh } = useSiteSettings();
  const tiles = TILES.filter((tile) => { const key = featureForPath(tile.to); return key && features?.[key]; });
  const firstName = user?.name?.split(' ')[0];
  const [entrance] = useState(() => !entranceShown);
  useEffect(() => {
    entranceShown = true;
  }, []);

  return (
    <div>
      <section className="bg-whitman-fill text-white">
        <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 sm:pt-12 lg:px-8">
          <h1 className="text-title text-white">{firstName ? `Hi, ${firstName}.` : 'Welcome to Quack.'}</h1>
          <p className="mt-2 text-lg text-primary-100">Where are you headed today?</p>
        </div>
        <div className="mt-4 overflow-hidden">
          <RoadScene driving={false} entrance={entrance} dayNight />
        </div>
        <div className="h-6 bg-[#001a3a]" />
      </section>

      <nav aria-label="Quack services" className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        {!features && <p role="status" className="mb-4 text-ink-soft">{error || 'Loading sections…'}{error && <button className="btn-secondary ml-3" onClick={refresh}>Retry</button>}</p>}
        {features && tiles.length === 0 && <p className="card p-6 text-ink-soft">No sections are currently available. Please check back later.</p>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
          {tiles.map(({ to, label, description, icon: Icon }) => (
            <li key={to} className="last:odd:col-span-2 sm:last:odd:col-span-1">
              <Link
                to={to}
                className="group flex h-full min-h-[148px] flex-col rounded-panel bg-surface p-4 shadow-card transition-[box-shadow,transform] duration-base ease-out-soft hover:-translate-y-0.5 hover:shadow-raised sm:min-h-[188px] sm:p-6"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-whitman-fill text-white sm:h-14 sm:w-14">
                  <Icon size={26} aria-hidden="true" />
                </span>
                <span className="mt-auto flex items-center justify-between gap-2 pt-4 text-xl font-bold text-ink sm:text-2xl">
                  {label}
                  <ArrowRight
                    size={20}
                    className="shrink-0 text-ink-faint transition-transform duration-base ease-out-soft group-hover:translate-x-1 group-hover:text-whitman-blue"
                    aria-hidden="true"
                  />
                </span>
                <span className="mt-1 text-sm text-ink-soft">{description}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
