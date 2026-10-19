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
  return (
    <>
      {text.slice(0, shown)}
      {shown < text.length && <span aria-hidden="true" className="pixel-caret" />}
    </>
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
    <div
      className={`fixed right-3 z-[45] flex flex-col items-end gap-3 sm:right-5 ${
        raised ? 'bottom-[calc(72px+env(safe-area-inset-bottom))] md:bottom-5' : 'bottom-[calc(12px+env(safe-area-inset-bottom))] sm:bottom-5'
      }`}
    >
      {open && (
        <section
          id={dialogId}
          role="dialog"
          aria-label="Quackers, the Quack helper"
          className="pixel-window pixel-pop flex max-h-[min(560px,calc(100dvh-180px))] w-[min(360px,calc(100vw-24px))] flex-col"
        >
          <header className="pixel-titlebar flex items-center gap-2 px-2 py-1.5">
            <PixelDuck size={22} />
            <h2 className="font-pixel flex-1 text-[10px] leading-none tracking-wider text-[#14213d]">QUACKERS</h2>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
              className="pixel-btn pixel-btn-sm"
              aria-label="Close helper"
            >
              X
            </button>
          </header>

          <div role="tablist" aria-label="Helper" className="flex gap-1 px-2 pt-2">
            {(['ask', 'tell'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => {
                  setTab(t);
                  setError('');
                }}
                className={`pixel-tab font-pixel flex-1 text-[9px] ${tab === t ? 'is-active' : ''}`}
              >
                {t === 'ask' ? 'ASK ME' : 'TELL THE ADMIN'}
              </button>
            ))}
          </div>

          {tab === 'ask' ? (
            <>
              <div ref={logRef} className="font-terminal min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3 text-[19px] leading-[1.15]" aria-live="polite">
                <div className="pixel-panel">
                  <p className="font-pixel mb-1.5 text-[8px] text-[#ffc93c]">YOU ARE HERE &gt; {guide.title.toUpperCase()}</p>
                  <p>
                    Quack{firstName ? `, ${firstName}` : ''}! {guide.about}
                  </p>
                </div>

                {turns.map((t) =>
                  t.role === 'user' ? (
                    <p key={t.id} className="pixel-bubble-user ml-8">
                      {t.content}
                    </p>
                  ) : (
                    <div key={t.id} className="flex items-start gap-2">
                      <span className="mt-0.5 shrink-0">
                        <PixelDuck size={24} />
                      </span>
                      <div className="min-w-0">
                        <p className="pixel-bubble-duck whitespace-pre-wrap">
                          <Typewriter text={t.content} animate={!!t.animate} onDone={scrollDown} />
                        </p>
                        {t.note && <p className="font-pixel mt-1 text-[8px] text-[#7dff9b]">* {t.note.toUpperCase()}</p>}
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
                        &gt; {q}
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
                    className="pixel-input font-terminal min-w-0 flex-1 text-[19px]"
                  />
                  <button type="submit" className="pixel-btn font-pixel text-[9px]" disabled={thinking || !draft.trim() || overLimit}>
                    ASK
                  </button>
                </div>
                {draftWords > MAX_WORDS - 20 && (
                  <p id={`${dialogId}-count`} className={`font-pixel mt-1.5 text-right text-[8px] ${overLimit ? 'text-[#ff8a8a]' : 'text-[#c9d6ff]'}`}>
                    {overLimit ? `TOO LONG: ${draftWords}/${MAX_WORDS} WORDS` : `${draftWords}/${MAX_WORDS} WORDS`}
                  </p>
                )}
              </form>
            </>
          ) : (
            <form onSubmit={onTell} className="font-terminal flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 text-[19px] leading-[1.15]">
              {sent ? (
                <div className="pixel-panel space-y-3 text-center">
                  <div className="flex justify-center">
                    <PixelDuck size={56} />
                  </div>
                  <p className="font-pixel text-[10px] leading-relaxed text-[#7dff9b]">FEEDBACK SENT!</p>
                  <p>{sent}</p>
                  <button type="button" onClick={() => setSent('')} className="pixel-btn font-pixel text-[9px]">
                    SEND MORE
                  </button>
                </div>
              ) : (
                <>
                  <p>Found a bug or have an idea? I’ll waddle it over to the admins. They’ll see which page you were on.</p>
                  <fieldset>
                    <legend className="font-pixel mb-2 text-[8px] text-[#ffc93c]">WHAT KIND?</legend>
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
                          {kind === k.value ? '> ' : ''}
                          {k.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div>
                    <label htmlFor={`${dialogId}-fb`} className="font-pixel mb-2 block text-[8px] text-[#ffc93c]">
                      YOUR MESSAGE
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
                    <p role="alert" className="text-[#ff8a8a]">
                      {error}
                    </p>
                  )}
                  <button type="submit" disabled={sending} className="pixel-btn font-pixel self-end text-[9px]">
                    {sending ? 'SENDING…' : 'SEND TO ADMIN'}
                  </button>
                </>
              )}
            </form>
          )}
        </section>
      )}

      <div className="group relative">
        {!open && (
          <span role="tooltip" id={`${dialogId}-tip`} className="pixel-tooltip font-pixel">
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
    </div>
  );
}
