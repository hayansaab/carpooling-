import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { api } from '../utils/api';
import type { ConversationSubject } from '../types';
import { Spinner } from './ui';

/** Opens (or reopens) a private thread with the person behind a ride, listing or item. */
export default function MessageButton({
  subjectType,
  subjectId,
  name,
  primary = false,
}: {
  subjectType: ConversationSubject;
  subjectId: string;
  name: string;
  primary?: boolean;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      const { conversation } = await api.startConversation(subjectType, subjectId);
      navigate(`/inbox/${conversation.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t open a conversation');
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={start} disabled={busy} className={primary ? 'btn-primary' : 'btn-secondary'}>
        {busy ? <Spinner /> : <MessageCircle size={16} aria-hidden="true" />}
        Message {name.split(' ')[0]}
      </button>
      {error && (
        <span role="alert" className="text-sm text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}
