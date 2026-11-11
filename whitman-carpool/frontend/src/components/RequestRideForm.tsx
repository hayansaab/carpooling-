import { useState } from 'react';
import { api } from '../utils/api';
import { latestPostDate } from '../utils/format';
import { useTimeZone } from '../hooks/useTimeZone';
import { zoneLongName } from '../utils/timezone';
import { Alert, Spinner } from './ui';

export interface RequestPrefill {
  destination?: string;
  preferredDate?: string;
  notes?: string;
}

/**
 * Posts a ride request; shown in Home's side panel while browsing requests.
 * `prefill` comes from another service, like "Get a ride" on an event.
 */
export default function RequestRideForm({
  onPosted,
  onCancel,
  prefill,
}: {
  onPosted?: () => void;
  // Shows a Cancel button that hands the reset back to the parent
  onCancel?: () => void;
  prefill?: RequestPrefill | null;
}) {
  const viewerZone = useTimeZone();
  const [origin, setOrigin] = useState('Whitman College');
  const [destination, setDestination] = useState(prefill?.destination ?? '');
  const [preferredDate, setPreferredDate] = useState(prefill?.preferredDate ?? '');
  const [flexibleDates, setFlexibleDates] = useState('');
  const [notes, setNotes] = useState(prefill?.notes ?? '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const today = new Date().toISOString().split('T')[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError('');
    setNotice('');
    try {
      await api.createRideRequest({
        origin,
        destination,
        preferredDate,
        flexibleDates: flexibleDates || undefined,
        notes: notes || undefined,
      });
      setDestination('');
      setPreferredDate('');
      setFlexibleDates('');
      setNotes('');
      setNotice('Request posted. Drivers heading your way can now see it.');
      onPosted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create request');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="card space-y-5 p-5" aria-busy={isSubmitting}>
      {notice && (
        <Alert tone="success" onDismiss={() => setNotice('')}>
          {notice}
        </Alert>
      )}
      {error && <Alert onDismiss={() => setError('')}>{error}</Alert>}

      <div>
        <label className="label" htmlFor="req-origin">
          Leaving from
        </label>
        <input
          id="req-origin"
          type="text"
          value={origin}
          onChange={(e) => setOrigin(e.target.value)}
          className="input"
          required
        />
      </div>
      <div>
        <label className="label" htmlFor="req-destination">
          Going to
        </label>
        <input
          id="req-destination"
          type="text"
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          className="input"
          placeholder="Seattle, PDX…"
          required
        />
      </div>

      <div>
        <label className="label" htmlFor="req-date">
          Preferred date
        </label>
        <input
          id="req-date"
          type="date"
          value={preferredDate}
          onChange={(e) => setPreferredDate(e.target.value)}
          min={today}
          max={latestPostDate()}
          className="input"
          aria-describedby="req-date-zone"
          required
        />
        <p id="req-date-zone" className="hint">
          Your time zone: {zoneLongName(viewerZone)}. Drivers see the date and agree on a time with you.
        </p>
      </div>

      <div>
        <label className="label" htmlFor="req-flex">
          Flexibility <span className="font-normal text-ink-soft">(optional)</span>
        </label>
        <input
          id="req-flex"
          type="text"
          value={flexibleDates}
          onChange={(e) => setFlexibleDates(e.target.value)}
          className="input"
          placeholder="Friday or Saturday works"
        />
      </div>

      <div>
        <label className="label" htmlFor="req-notes">
          Notes <span className="font-normal text-ink-soft">(optional)</span>
        </label>
        <textarea
          id="req-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="input min-h-[88px] resize-y"
          placeholder="One suitcase, any time of day"
        />
      </div>

      <div className="flex gap-3">
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={isSubmitting} className="btn-secondary flex-1">
            Cancel
          </button>
        )}
        <button type="submit" disabled={isSubmitting} className="btn-primary flex-1">
          {isSubmitting && <Spinner />}
          {isSubmitting ? 'Posting…' : 'Post request'}
        </button>
      </div>
    </form>
  );
}
