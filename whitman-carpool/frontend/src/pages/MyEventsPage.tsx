import { CSSProperties, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck } from 'lucide-react';
import { eventsApi } from '../data/events';
import { CampusEvent } from '../types';
import { useNow } from '../hooks/useNow';
import { plural } from '../utils/format';
import EventCard from '../components/EventCard';
import { Alert, EmptyState, PageHeader } from '../components/ui';

/** Events you've said you're going to or are interested in, soonest first. */
export default function MyEventsPage() {
  const now = useNow(30_000);
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setIsLoading(true);
    setError('');
    try {
      const { events } = await eventsApi.getEvents();
      setEvents(events.filter((e) => e.myRsvp));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t load your events');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const going = events.filter((e) => e.myRsvp === 'GOING');
  const interested = events.filter((e) => e.myRsvp === 'INTERESTED');

  const section = (title: string, list: CampusEvent[]) =>
    list.length > 0 && (
      <section aria-labelledby={`mine-${title}`} className="mb-10">
        <div className="mb-3 flex items-baseline gap-3">
          <h2 id={`mine-${title}`} className="text-subhead">
            {title}
          </h2>
          <span className="text-sm text-ink-soft">{plural(list.length, 'event')}</span>
        </div>
        <div className="stagger grid gap-3 xl:grid-cols-2">
          {list.map((e, i) => (
            <EventCard key={e.id} event={e} now={now} style={{ '--i': i } as CSSProperties} />
          ))}
        </div>
      </section>
    );

  return (
    <div>
      <PageHeader title="My events" description="What you’re going to and what you’ve starred." />
      {error && (
        <Alert className="mb-6" onRetry={load}>
          {error}
        </Alert>
      )}
      {isLoading ? (
        <div aria-hidden="true" className="grid gap-3 xl:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="card h-32 p-5">
              <div className="skeleton mb-3 h-4 w-24" />
              <div className="skeleton h-6 w-2/3" />
            </div>
          ))}
        </div>
      ) : error ? null : events.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck size={22} />}
          title="Nothing on your list yet"
          action={
            <Link to="/events" className="btn-primary">
              See what’s happening
            </Link>
          }
        >
          Tap “I’m going” or “Interested” on an event and it’ll show up here.
        </EmptyState>
      ) : (
        <>
          {section('Going', going)}
          {section('Interested', interested)}
        </>
      )}
    </div>
  );
}
