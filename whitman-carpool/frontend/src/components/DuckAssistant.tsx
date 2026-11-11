import { FormEvent, useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { api } from '../utils/api';
import { pageGuide } from '../utils/pageGuide';
import type { AssistantTurn, FeedbackKind } from '../types';

// Quackers, the site helper: a pixel duck in the corner that explains the
// current page, answers how-to questions and passes feedback to the admins.

// 20x18 sprite. K outline, Y body, D wing, O beak and feet, W eye shine.
const SPRITE = [
  '....................',
  '.........KKKK.......',
  '........KYYYYK......',
  '.......KYYYYYYK.....',
  '.......KYYYKWYK.....',
  '.......KYYYKKYKKK...',
  '.......KYYYYYYOOOK..',
  '.......KYYYYYKOOK...',
  '........KYYYYKKK....',
  '..KK.....KYYYK......',
  '..KYK...KYYYYK......',
  '..KYYKKKYYYYYYKK....',
  '..KYYYYYYYYDDDYYK...',
  '..KYYYYYYYDDDDYYK...',
  '...KYYYYYYYDDYYYK...',
  '....KYYYYYYYYYYK....',
  '.....KKKKKKKKKK.....',
  '.......OO...OO......',
];
// Same duck with its eye shut.
const BLINK = SPRITE.map((row, y) => (y === 4 ? row.replace('KW', 'YY') : row));

const COLORS: Record<string, string> = {
  K: '#14213d',
  Y: '#ffc93c',
  D: '#e0a800',
  O: '#f7882f',
  W: '#ffffff',
};

function PixelDuck({ blink = false, size }: { blink?: boolean; size: number }) {
  const rows = blink ? BLINK : SPRITE;
  return (
    <svg
      viewBox="0 0 20 18"
      width={size}
      height={(size * 18) / 20}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block"
    >
      {rows.flatMap((row, y) =>
        [...row].map((c, x) => (c === '.' ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={COLORS[c]} />))
      )}
    </svg>
  );
}

// Types the reply out a few letters at a time, like an old RPG text box.
function Typewriter({ text, animate, onDone }: { text: string; animate: boolean; onDone?: () => void }) {
  const [shown, setShown] = useState(animate ? 0 : text.length);
  useEffect(() => {
    if (!animate) return;
    const t = window.setInterval(() => {
      setShown((n) => {
        if (n >= text.length) {
          window.clearInterval(t);
          onDone?.();
          return n;
        }
        return n + 2;
      });
    }, 18);
    return () => window.clearInterval(t);
    // onDone only matters for the text it was started with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, animate]);
  // Screen readers get the whole reply once instead of every few letters.
  return (
    <>
      <div aria-hidden="true">
        <FormattedReply text={text.slice(0, shown)} caret={shown < text.length} />
      </div>
      <div className="sr-only">
        <FormattedReply text={text} />
      </div>
    </>
  );
}

// Replies are plain sentences or numbered steps. Steps become a real list so
// screen readers announce "list, 3 items" and people can scan them.
function FormattedReply({ text, caret = false }: { text: string; caret?: boolean }) {
  // Group lines into runs: plain text, numbered steps or bullets. A blank line
  // starts a new paragraph.
  type Run = { kind: 'p' | 'ol' | 'ul'; lines: string[] };
  const runs: Run[] = [];
  let gap = true;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) { gap = true; continue; }
    const kind: Run['kind'] = /^\d+[.)]\s/.test(line) ? 'ol' : /^[-•*]\s/.test(line) ? 'ul' : 'p';
    const last = runs[runs.length - 1];
    if (last && last.kind === kind && (kind !== 'p' || !gap)) last.lines.push(line);
    else runs.push({ kind, lines: [line] });
    gap = false;
  }
  const end = <span className="pixel-caret" />;
  return (
    <div className="space-y-2">
      {runs.map((run, i) => {
        const tail = caret && i === runs.length - 1 ? end : null;
        if (run.kind === 'p') {
          return (
            <p key={i} className="whitespace-pre-line">
              {run.lines.join('\n')}
              {tail}
            </p>
          );
        }
        const List = run.kind;
        return (
          <List key={i} className={`space-y-1 pl-5 ${run.kind === 'ol' ? 'list-decimal' : 'list-disc'}`}>
            {run.lines.map((l, j) => (
              <li key={j} className="pl-1">
                {l.replace(/^(\d+[.)]|[-•*])\s/, '')}
                {j === run.lines.length - 1 && tail}
              </li>
            ))}
          </List>
        );
      })}
      {runs.length === 0 && caret && end}
    </div>
  );
}

const MAX_WORDS = 100;
// The chat is forgotten after this long with nothing typed, asked or answered.
// It isn't saved anywhere, so a page refresh also starts it over.
const IDLE_MS = 5 * 60 * 1000;
const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

type Turn = AssistantTurn & { id: number; animate?: boolean; note?: string };

const KINDS: { value: FeedbackKind; label: string }[] = [
  { value: 'BUG', label: 'Bug' },
  { value: 'IDEA', label: 'Idea' },
  { value: 'QUESTION', label: 'Question' },
  { value: 'OTHER', label: 'Other' },
];

export default function DuckAssistant({ raised }: { raised: boolean }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const reduced = useReducedMotion();
  const guide = pageGuide(pathname);
  const dialogId = useId();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'ask' | 'tell'>('ask');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [blink, setBlink] = useState(false);

  const [kind, setKind] = useState<FeedbackKind>('BUG');
  const [feedback, setFeedback] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');

  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const feedbackRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  // Blink every few seconds.
  useEffect(() => {
    if (reduced) return;
    const t = window.setInterval(() => {
      setBlink(true);
      window.setTimeout(() => setBlink(false), 160);
    }, 3800);
    return () => window.clearInterval(t);
  }, [reduced]);

  useEffect(() => {
    if (!open) return;
    (tab === 'ask' ? inputRef : feedbackRef).current?.focus();
  }, [open, tab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // Any change to the conversation or what's being typed restarts the clock.
  useEffect(() => {
    if (thinking || sending) return;
    if (turns.length === 0 && !draft && !feedback && !sent) return;
    const t = window.setTimeout(() => {
      setTurns([]);
      setDraft('');
      setFeedback('');
      setSent('');
      setError('');
      setTab('ask');
    }, IDLE_MS);
    return () => window.clearTimeout(t);
  }, [turns, draft, feedback, sent, thinking, sending]);

  const scrollDown = () => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };
  useEffect(scrollDown, [turns, thinking]);

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || thinking || countWords(q) > MAX_WORDS) return;
    setError('');
    setDraft('');
    const history: Turn[] = [...turns, { id: nextId.current++, role: 'user', content: q }];
    setTurns(history);
    setThinking(true);
    try {
      const res = await api.askAssistant(
        history.map(({ role, content }) => ({ role, content })),
        { path: pathname, title: guide.title }
      );
      setTurns((t) => [
        ...t,
        {
          id: nextId.current++,
          role: 'assistant',
          content: res.reply,
          animate: !reduced,
          note: res.feedbackSent ? 'Sent to the admins' : undefined,
        },
      ]);
    } catch (err) {
      setTurns((t) => [
        ...t,
        {
          id: nextId.current++,
          role: 'assistant',
          content: err instanceof Error && err.message !== 'Request failed' ? err.message : 'Quack… I lost my train of thought. Try again?',
          animate: false,
        },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const onAsk = (e: FormEvent) => {
    e.preventDefault();
    ask(draft);
  };

  const onTell = async (e: FormEvent) => {
    e.preventDefault();
    if (feedback.trim().length < 5) {
      setError('Tell me a little more (at least 5 characters).');
      return;
    }
    setSending(true);
    setError('');
    try {
      const res = await api.sendFeedback({ kind, message: feedback.trim(), page: pathname });
      setSent(res.message);
      setFeedback('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send feedback');
    } finally {
      setSending(false);
    }
  };

  const firstName = user?.name.split(' ')[0];
  const draftWords = countWords(draft);
  const overLimit = draftWords > MAX_WORDS;

  return (
    <aside
      aria-label="Site helper"
      className={`fixed right-3 z-[45] flex flex-col items-end gap-3 sm:right-5 ${
        raised ? 'bottom-[calc(72px+env(safe-area-inset-bottom))] md:bottom-5' : 'bottom-[calc(12px+env(safe-area-inset-bottom))] sm:bottom-5'
      }`}
    >
      {open && (
        <section
          id={dialogId}
          role="dialog"
          aria-label="Quackers, the Quack helper"
          className="pixel-window pixel-pop flex max-h-[min(560px,calc(100dvh-180px))] w-[min(400px,calc(100vw-24px))] flex-col"
        >
          <div className="pixel-titlebar flex items-center gap-2 px-2 py-1.5">
            <PixelDuck size={22} />
            <h2 className="font-pixel-title flex-1 text-[12px] uppercase leading-none tracking-wider text-[#14213d]">Quackers</h2>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
              className="pixel-btn pixel-btn-sm"
              aria-label="Close helper"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Helper"
            className="flex gap-1 px-2 pt-2"
          >
            {(['ask', 'tell'] as const).map((t) => (
              <button
                key={t}
                id={`${dialogId}-tab-${t}`}
                type="button"
                role="tab"
                aria-selected={tab === t}
                aria-controls={`${dialogId}-panel`}
                tabIndex={tab === t ? 0 : -1}
                onKeyDown={(e) => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                  e.preventDefault();
                  const next = e.key === 'Home' ? 'ask' : e.key === 'End' ? 'tell' : t === 'ask' ? 'tell' : 'ask';
                  setTab(next);
                  setError('');
                  document.getElementById(`${dialogId}-tab-${next}`)?.focus();
                }}
                onClick={() => {
                  setTab(t);
                  setError('');
                }}
                className={`pixel-tab font-reading flex-1 text-[15px] font-bold ${tab === t ? 'is-active' : ''}`}
              >
                {t === 'ask' ? 'Ask me' : 'Tell the admin'}
              </button>
            ))}
          </div>

          <div
            id={`${dialogId}-panel`}
            role="tabpanel"
            aria-labelledby={`${dialogId}-tab-${tab}`}
            className="flex min-h-0 flex-1 flex-col"
          >

          {tab === 'ask' ? (
            <>
              <div ref={logRef} className="font-reading min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 text-[16px] leading-[1.6]" role="log" aria-label="Conversation with Quackers">
                <div className="pixel-panel">
                  <p className="mb-1.5 text-[14px] font-bold text-[#ffc93c]">
                    You are here<span aria-hidden="true"> ›</span>
                    <span className="sr-only">:</span> {guide.title}
                  </p>
                  <p>
                    Quack{firstName ? `, ${firstName}` : ''}! {guide.about}
                  </p>
                </div>

                {turns.map((t) =>
                  t.role === 'user' ? (
                    <p key={t.id} className="pixel-bubble-user ml-8 whitespace-pre-line">
                      <span className="sr-only">You: </span>
                      {t.content}
                    </p>
                  ) : (
                    <div key={t.id} className="flex items-start gap-2">
                      <span className="mt-0.5 shrink-0">
                        <PixelDuck size={24} />
                      </span>
                      <div className="min-w-0">
                        <div className="pixel-bubble-duck">
                          <span className="sr-only">Quackers: </span>
                          <Typewriter text={t.content} animate={!!t.animate} onDone={scrollDown} />
                        </div>
                        {t.note && (
                          <p className="mt-1 text-[14px] font-bold text-[#7dff9b]">
                            <span aria-hidden="true">* </span>
                            {t.note}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                )}

                {thinking && (
                  <div className="flex items-center gap-2" role="status">
                    <PixelDuck size={24} blink />
                    <span className="pixel-dots">
                      <span className="sr-only">Quackers is thinking</span>
                    </span>
                  </div>
                )}

                {turns.length === 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {guide.asks.map((q) => (
                      <button key={q} type="button" onClick={() => ask(q)} className="pixel-chip">
                        <span aria-hidden="true">› </span>
                        {q}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <form onSubmit={onAsk} className="border-t-2 border-[#0b1530] p-2">
                <div className="flex gap-1.5">
                  <label htmlFor={`${dialogId}-q`} className="sr-only">
                    Ask Quackers
                  </label>
                  <input
                    ref={inputRef}
                    id={`${dialogId}-q`}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={1000}
                    placeholder="How do I…"
                    aria-invalid={overLimit}
                    aria-describedby={draftWords > MAX_WORDS - 20 ? `${dialogId}-count` : undefined}
                    autoComplete="off"
                    className="pixel-input font-reading min-w-0 flex-1 text-[16px]"
                  />
                  <button type="submit" className="pixel-btn font-reading text-[16px] font-bold" disabled={thinking || !draft.trim() || overLimit}>
                    Ask
                  </button>
                </div>
                {draftWords > MAX_WORDS - 20 && (
                  <p id={`${dialogId}-count`} className={`font-reading mt-1.5 text-right text-[14px] font-bold ${overLimit ? 'text-[#ffb3b3]' : 'text-[#c9d6ff]'}`}>
                    {overLimit ? `Too long: ${draftWords} of ${MAX_WORDS} words` : `${draftWords} of ${MAX_WORDS} words`}
                  </p>
                )}
              </form>
            </>
          ) : (
            <form onSubmit={onTell} className="font-reading flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 text-[16px] leading-[1.6]">
              {sent ? (
                <div className="pixel-panel space-y-3 text-center">
                  <div className="flex justify-center">
                    <PixelDuck size={56} />
                  </div>
                  <p role="status" className="text-[18px] font-bold text-[#7dff9b]">Feedback sent!</p>
                  <p>{sent}</p>
                  <button type="button" onClick={() => setSent('')} className="pixel-btn text-[16px] font-bold">
                    Send more
                  </button>
                </div>
              ) : (
                <>
                  <p>Found a bug or have an idea? I’ll waddle it over to the admins. They’ll see which page you were on.</p>
                  <fieldset>
                    <legend className="mb-2 text-[14px] font-bold text-[#ffc93c]">What kind?</legend>
                    <div className="flex flex-wrap gap-1.5">
                      {KINDS.map((k) => (
                        <label key={k.value} className={`pixel-chip cursor-pointer ${kind === k.value ? 'is-active' : ''}`}>
                          <input
                            type="radio"
                            name="feedback-kind"
                            value={k.value}
                            checked={kind === k.value}
                            onChange={() => setKind(k.value)}
                            className="sr-only"
                          />
                          {kind === k.value && <span aria-hidden="true">› </span>}
                          {k.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div>
                    <label htmlFor={`${dialogId}-fb`} className="mb-2 block text-[14px] font-bold text-[#ffc93c]">
                      Your message
                    </label>
                    <textarea
                      ref={feedbackRef}
                      id={`${dialogId}-fb`}
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      rows={5}
                      maxLength={2000}
                      className="pixel-input w-full resize-none"
                      placeholder="The Send button on the marketplace doesn’t…"
                    />
                  </div>
                  {error && (
                    <p role="alert" className="text-[#ffb3b3]">
                      {error}
                    </p>
                  )}
                  <button type="submit" disabled={sending} className="pixel-btn self-end text-[16px] font-bold">
                    {sending ? 'Sending…' : 'Send to admin'}
                  </button>
                </>
              )}
            </form>
          )}
          </div>
        </section>
      )}

      <div className="group relative">
        {!open && (
          <span role="tooltip" id={`${dialogId}-tip`} className="pixel-tooltip font-reading">
            How can I help?
          </span>
        )}
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={open ? dialogId : undefined}
          aria-describedby={open ? undefined : `${dialogId}-tip`}
          aria-label={open ? 'Close Quackers, the Quack helper' : 'Open Quackers, the Quack helper'}
          className="duck-button"
        >
          <span className="duck-bob block">
            <PixelDuck size={60} blink={blink} />
          </span>
        </button>
      </div>
    </aside>
  );
}
