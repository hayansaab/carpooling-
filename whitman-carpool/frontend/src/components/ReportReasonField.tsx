import { RefObject } from 'react';

// Mirrors the reason limits in backend/src/routes/reports.ts.
export const REPORT_MIN = 5;
export const REPORT_MAX = 1000;

/** True when the typed report text is long enough to send. */
export function reportReasonValid(text: string) {
  const length = text.trim().length;
  return length >= REPORT_MIN && length <= REPORT_MAX;
}

/** "What's wrong?" textarea shared by the report dialogs, with a character counter. */
export default function ReportReasonField({
  value,
  onChange,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  inputRef?: RefObject<HTMLTextAreaElement>;
}) {
  const tooShort = value.trim().length > 0 && value.trim().length < REPORT_MIN;
  return (
    <>
      <label className="label" htmlFor="report-reason">
        What’s wrong?
      </label>
      <textarea
        ref={inputRef}
        id="report-reason"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="input min-h-[120px] resize-y"
        minLength={REPORT_MIN}
        maxLength={REPORT_MAX}
        aria-describedby="report-reason-count"
        aria-invalid={tooShort || undefined}
        required
      />
      <p id="report-reason-count" className="hint flex justify-between gap-3">
        <span>At least {REPORT_MIN} characters.</span>
        <span>
          {value.length}/{REPORT_MAX}
        </span>
      </p>
    </>
  );
}
