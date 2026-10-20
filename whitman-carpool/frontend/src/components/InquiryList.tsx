import { ReactNode } from 'react';
import { BadgeCheck, Check, Mail, Phone, X } from 'lucide-react';
import { Inquiry, InquiryStatus, Person } from '../types';
import { formatRelative } from '../utils/format';
import { Avatar, Spinner } from './ui';

/** Anything someone sent the owner to accept or decline: a housing inquiry or a marketplace offer. */
interface Response {
  id: string;
  status: InquiryStatus;
  message: string;
  createdAt: string;
}

function PersonLine({ person, createdAt }: { person: Person; createdAt: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={person.name} src={person.avatarUrl} size="sm" />
      <div className="min-w-0">
        <p className="flex items-center gap-1 truncate font-semibold text-ink">
          <span className="truncate">{person.name}</span>
          {person.isVerified && <BadgeCheck size={15} className="shrink-0 text-sky" aria-label="Verified Whitman account" />}
        </p>
        <p className="truncate text-sm text-ink-soft">
          {[person.classYear && `Class of ${person.classYear}`, person.pronouns, formatRelative(createdAt)]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
    </div>
  );
}

// Renders whatever contact details the server sent. Housing shares them as
// soon as someone asks; the marketplace only once the seller accepts.
function ContactLinks({ person, compact = false }: { person: Person; compact?: boolean }) {
  if (!person.phone && !person.email) return null;
  if (compact) {
    return (
      <div className="flex shrink-0">
        {person.phone && (
          <a href={`tel:${person.phone}`} className="btn-ghost btn-icon" aria-label={`Call ${person.name}`}>
            <Phone size={17} />
          </a>
        )}
        {person.email && (
          <a href={`mailto:${person.email}`} className="btn-ghost btn-icon" aria-label={`Email ${person.name}`}>
            <Mail size={17} />
          </a>
        )}
      </div>
    );
  }
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-sky">
      {person.phone && (
        <a href={`tel:${person.phone}`} className="inline-flex items-center gap-1.5 hover:underline">
          <Phone size={13} aria-hidden="true" />
          {person.phone}
        </a>
      )}
      {person.email && (
        <a href={`mailto:${person.email}`} className="inline-flex min-w-0 items-center gap-1.5 hover:underline">
          <Mail size={13} aria-hidden="true" />
          <span className="truncate">{person.email}</span>
        </a>
      )}
    </div>
  );
}

/**
 * The people who asked about a listing or item, for its owner: pending ones
 * to accept or decline, then accepted, then a collapsed list of declined.
 */
export default function InquiryList<T extends Response = Inquiry>({
  inquiries,
  busyId,
  canAccept = true,
  onRespond,
  personOf = (r) => (r as unknown as Inquiry).inquirer!,
  detail,
  emptyLabel = 'No new inquiries right now.',
  acceptNote = 'Accepting shares your contact details and the address with them.',
}: {
  inquiries: T[];
  busyId: string | null;
  // False once the listing is filled or expired; declining still works.
  canAccept?: boolean;
  onRespond: (inquiryId: string, status: 'ACCEPTED' | 'DECLINED') => void;
  personOf?: (r: T) => Person;
  /** Extra line beside each person, such as an offer amount. */
  detail?: (r: T) => ReactNode;
  emptyLabel?: string;
  acceptNote?: string;
}) {
  const pending = inquiries.filter((i) => i.status === 'PENDING');
  const accepted = inquiries.filter((i) => i.status === 'ACCEPTED');
  const declined = inquiries.filter((i) => i.status === 'DECLINED');

  return (
    <div>
      <h3 className="text-sm font-semibold text-ink-soft">
        Waiting for you{pending.length > 0 && ` (${pending.length})`}
      </h3>
      {pending.length === 0 ? (
        <p className="mt-2 text-sm text-ink-soft">{emptyLabel}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {pending.map((inquiry) => (
            <li key={inquiry.id} className="animate-pop rounded-control border border-amber-200 bg-amber-50/60 p-3">
              <PersonLine person={personOf(inquiry)} createdAt={inquiry.createdAt} />
              {detail && <div className="mt-2">{detail(inquiry)}</div>}
              <p className="mt-2 whitespace-pre-line text-sm text-ink">{inquiry.message}</p>
              <ContactLinks person={personOf(inquiry)} />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onRespond(inquiry.id, 'DECLINED')}
                  disabled={busyId === inquiry.id}
                  className="btn-secondary"
                  aria-label={`Decline ${personOf(inquiry).name}`}
                >
                  <X size={16} aria-hidden="true" />
                  Decline
                </button>
                <button
                  type="button"
                  onClick={() => onRespond(inquiry.id, 'ACCEPTED')}
                  disabled={busyId === inquiry.id || !canAccept}
                  className="btn-primary"
                  aria-label={`Accept ${personOf(inquiry).name}`}
                >
                  {busyId === inquiry.id ? <Spinner /> : <Check size={16} aria-hidden="true" />}
                  Accept
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {pending.length > 0 && (
        <p className="mt-2 text-xs text-ink-soft">{acceptNote}</p>
      )}

      <h3 className="mt-6 text-sm font-semibold text-ink-soft">
        Accepted{accepted.length > 0 && ` (${accepted.length})`}
      </h3>
      {accepted.length === 0 ? (
        <p className="mt-2 text-sm text-ink-soft">Nobody yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {accepted.map((inquiry) => (
            <li key={inquiry.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <PersonLine person={personOf(inquiry)} createdAt={inquiry.createdAt} />
                {detail && <div className="mt-1.5 pl-12">{detail(inquiry)}</div>}
              </div>
              <ContactLinks person={personOf(inquiry)} compact />
            </li>
          ))}
        </ul>
      )}

      {declined.length > 0 && (
        <details className="mt-5 text-sm">
          <summary className="cursor-pointer font-semibold text-ink-soft">Show {declined.length} declined</summary>
          <ul className="mt-2 divide-y divide-line">
            {declined.map((inquiry) => (
              <li key={inquiry.id} className="py-3 opacity-70">
                <PersonLine person={personOf(inquiry)} createdAt={inquiry.createdAt} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
