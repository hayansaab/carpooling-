import { useEffect, useId, useRef, useState } from 'react';
import { Dialog, Spinner } from './ui';

// Mirrors the reason limits in backend/src/services/moderation.ts.
const MIN = 5;
const MAX = 500;

/**
 * Confirm step for an admin taking down someone else's post. The reason is
 * required and is sent to the owner in their notification.
 */
export default function ModeratorRemoveDialog({
  open,
  title,
  description,
  confirmLabel,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const length = reason.trim().length;
  const valid = length >= MIN && length <= MAX;

  useEffect(() => {
    if (open) setReason('');
  }, [open]);

  return (
    <Dialog open={open} onClose={busy ? () => {} : onCancel} title={title} description={description} initialFocusRef={fieldRef} size="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy) onConfirm(reason.trim());
        }}
      >
        <label className="label" htmlFor={`${id}-reason`}>
          Reason (sent to the owner)
        </label>
        <textarea
          ref={fieldRef}
          id={`${id}-reason`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="input min-h-[96px] resize-y"
          minLength={MIN}
          maxLength={MAX}
          placeholder="e.g. Selling prohibited items, harassment, spam"
          aria-describedby={`${id}-count`}
          required
        />
        <p id={`${id}-count`} className="hint flex justify-between gap-3">
          <span>At least {MIN} characters.</span>
          <span>
            {reason.length}/{MAX}
          </span>
        </p>
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} disabled={busy} className="btn-secondary">
            Keep it
          </button>
          <button type="submit" disabled={busy || !valid} className="btn bg-[#B91C1C] text-white hover:bg-[#991B1B]">
            {busy && <Spinner />}
            {confirmLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
