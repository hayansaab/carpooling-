import { FormEvent, KeyboardEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, Car, ChevronRight, House, MessageCircle, PackageSearch, Send, Store } from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { formatRelative } from '../utils/format';
import { INBOX_CHANGED } from '../components/Layout';
import { Alert, Avatar, EmptyState, Spinner } from '../components/ui';
import type { ChatMessage, ConversationDetail, ConversationSubject, ConversationSummary } from '../types';

const LIST_POLL_MS = 15_000;
const THREAD_POLL_MS = 5_000;

const SUBJECTS: Record<ConversationSubject, { label: string; icon: typeof Car }> = {
  RIDE: { label: 'Ride', icon: Car },
  HOUSING: { label: 'Housing', icon: House },
  MARKET: { label: 'Marketplace', icon: Store },
  LOST_FOUND: { label: 'Lost & found', icon: PackageSearch },
};

/** Runs `fn` now and on an interval while the tab is visible. */
function usePoll(fn: () => void, ms: number) {
  useEffect(() => {
    fn();
    const tick = () => {
      if (!document.hidden) fn();
    };
    const id = setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [fn, ms]);
}

function messageTime(dateStr: string): string {
  const d = new Date(dateStr);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function ConversationList({
  conversations,
  activeId,
  userId,
}: {
  conversations: ConversationSummary[];
  activeId?: string;
  userId?: string;
}) {
  return (
    <ul className="divide-y divide-line">
      {conversations.map((c) => {
        const { icon: Icon, label } = SUBJECTS[c.subjectType];
        const preview = c.lastMessage
          ? `${c.lastMessage.senderId === userId ? 'You: ' : ''}${c.lastMessage.body}`
          : 'No messages yet';
        return (
          <li key={c.id}>
            <Link
              to={`/inbox/${c.id}`}
              aria-current={c.id === activeId ? 'page' : undefined}
              className={`flex items-start gap-3 px-4 py-3 transition-colors hover:bg-whitman-cream ${
                c.id === activeId ? 'bg-whitman-cream' : ''
              }`}
            >
              <Avatar name={c.other.name} src={c.other.avatarUrl} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={`truncate ${c.unread ? 'font-bold text-ink' : 'font-semibold text-ink'}`}>
                    {c.other.name}
                  </span>
                  {c.lastMessageAt && (
                    <span className="shrink-0 text-xs text-ink-faint">{formatRelative(c.lastMessageAt)}</span>
                  )}
                </span>
                <span className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-soft">
                  <Icon size={13} className="shrink-0" aria-label={label} />
                  <span className="truncate">{c.subjectTitle}</span>
                </span>
                <span className={`mt-0.5 block truncate text-sm ${c.unread ? 'font-medium text-ink' : 'text-ink-soft'}`}>
                  {preview}
                </span>
              </span>
              {c.unread && (
                <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-whitman-blue">
                  <span className="sr-only">Unread</span>
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Thread({ id, userId, onSent }: { id: string; userId?: string; onSent: () => void }) {
  const [conversation, setConversation] = useState<ConversationDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadError, setLoadError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastCount = useRef(0);

  useEffect(() => {
    setConversation(null);
    setMessages([]);
    setLoadError('');
    setDraft('');
    lastCount.current = 0;
  }, [id]);

  const load = useCallback(() => {
    api
      .getConversation(id)
      .then(({ conversation, messages }) => {
        setConversation(conversation);
        setMessages(messages);
        window.dispatchEvent(new Event(INBOX_CHANGED));
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'Couldn’t load this conversation'));
  }, [id]);
  usePoll(load, THREAD_POLL_MS);

  // Stick to the newest message when one arrives
  useLayoutEffect(() => {
    if (messages.length !== lastCount.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
    lastCount.current = messages.length;
  }, [messages]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setSendError('');
    try {
      const { message } = await api.sendMessage(id, body);
      setMessages((list) => [...list, message]);
      setDraft('');
      onSent();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Couldn’t send your message');
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  if (loadError && !conversation) {
    return (
      <div className="p-6">
        <Alert tone="error">{loadError}</Alert>
      </div>
    );
  }
  if (!conversation) {
    return (
      <div className="flex flex-1 items-center justify-center text-ink-soft">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  const { other } = conversation;
  const { icon: Icon, label } = SUBJECTS[conversation.subjectType];

  return (
    <>
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Link to="/inbox" className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:bg-whitman-cream md:hidden">
          <ArrowLeft size={20} aria-hidden="true" />
          <span className="sr-only">Back to inbox</span>
        </Link>
        <Avatar name={other.name} src={other.avatarUrl} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate font-semibold text-ink">
            {other.name}
            {other.isVerified && <BadgeCheck size={16} className="shrink-0 text-sky" aria-label="Verified Whitman account" />}
          </p>
          <Link to={conversation.link} className="flex items-center gap-1 truncate text-sm text-ink-soft hover:text-whitman-blue hover:underline">
            <Icon size={14} className="shrink-0" aria-label={label} />
            <span className="truncate">{conversation.subjectTitle}</span>
            <ChevronRight size={14} className="shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 ? (
          <p className="mx-auto mt-8 max-w-xs text-center text-sm text-ink-soft">
            {conversation.isOwner
              ? `${other.name.split(' ')[0]} opened this conversation but hasn’t written yet.`
              : `Say hi to ${other.name.split(' ')[0]}. Ask about anything in the post, or arrange a time to meet.`}
          </p>
        ) : (
          messages.map((m) => {
            const mine = m.senderId === userId;
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-3.5 py-2 ${
                    mine ? 'rounded-br-md bg-whitman-fill text-white' : 'rounded-bl-md bg-whitman-cream text-ink'
                  }`}
                >
                  <span className="sr-only">{mine ? 'You' : other.name}: </span>
                  <p className="whitespace-pre-wrap break-words text-[0.9375rem]">{m.body}</p>
                  <p className={`mt-0.5 text-right text-[0.6875rem] ${mine ? 'text-white/70' : 'text-ink-faint'}`}>
                    {messageTime(m.createdAt)}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={send} className="border-t border-line p-3">
        {sendError && (
          <p role="alert" className="mb-2 text-sm text-red-700">
            {sendError}
          </p>
        )}
        <div className="flex items-end gap-2">
          <label htmlFor="message-draft" className="sr-only">
            Message {other.name}
          </label>
          <textarea
            id="message-draft"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            maxLength={2000}
            placeholder="Write a message"
            className="input max-h-40 min-h-[44px] flex-1 resize-none"
          />
          <button type="submit" disabled={!draft.trim() || sending} className="btn-primary h-11 w-11 shrink-0 !px-0">
            {sending ? <Spinner /> : <Send size={18} aria-hidden="true" />}
            <span className="sr-only">Send</span>
          </button>
        </div>
      </form>
    </>
  );
}

export default function InboxPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null);
  const [error, setError] = useState('');

  const loadList = useCallback(() => {
    api
      .getConversations()
      .then(({ conversations }) => {
        setConversations(conversations);
        setError('');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Couldn’t load your inbox'));
  }, []);
  usePoll(loadList, LIST_POLL_MS);

  // Opening a thread marks it read; reflect that in the list without waiting for the next poll
  useEffect(() => {
    if (id) setConversations((list) => list?.map((c) => (c.id === id ? { ...c, unread: false } : c)) ?? null);
  }, [id]);

  useEffect(() => {
    document.title = 'Inbox · Quack';
  }, []);

  return (
    <div>
      <h1 className="sr-only">Inbox</h1>
      <div className="card flex h-[calc(100dvh-15rem)] min-h-[26rem] overflow-hidden md:h-[calc(100dvh-10rem)]">
        <section
          aria-label="Conversations"
          className={`w-full flex-col border-line md:flex md:w-80 md:shrink-0 md:border-r ${id ? 'hidden' : 'flex'}`}
        >
          <div className="border-b border-line px-4 py-3">
            <p className="text-subhead text-whitman-blue">Inbox</p>
          </div>
          <div className="flex-1 overflow-y-auto">
            {error && !conversations ? (
              <div className="p-4">
                <Alert tone="error">{error}</Alert>
              </div>
            ) : conversations === null ? (
              <div className="flex justify-center py-10 text-ink-soft">
                <Spinner className="h-6 w-6" />
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-4">
                <EmptyState icon={<MessageCircle size={22} aria-hidden="true" />} title="No messages yet">
                  Use “Message” on a ride, listing, item, or lost & found post to ask the person behind it a question.
                </EmptyState>
              </div>
            ) : (
              <ConversationList conversations={conversations} activeId={id} userId={user?.id} />
            )}
          </div>
        </section>

        <section aria-label="Conversation" className={`min-w-0 flex-1 flex-col md:flex ${id ? 'flex' : 'hidden'}`}>
          {id ? (
            <Thread key={id} id={id} userId={user?.id} onSent={loadList} />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-ink-soft">
              <MessageCircle size={28} aria-hidden="true" />
              <p>Pick a conversation to read it.</p>
              {conversations && conversations.length > 0 && (
                <button type="button" className="btn-ghost text-sm" onClick={() => navigate(`/inbox/${conversations[0].id}`)}>
                  Open the latest
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
