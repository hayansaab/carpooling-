import { useId, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../utils/api';
import { prepareAvatar } from '../utils/image';
import { Avatar, Spinner } from './ui';

/**
 * The user's photo with a button to replace it. A picked photo is cropped,
 * shrunk, and saved right away.
 */
export default function AvatarPicker({ describedBy }: { describedBy?: string }) {
  const { user, updateUser } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (file: File | undefined) => {
    if (!file || isUploading) return;
    setError('');
    setIsUploading(true);
    try {
      const photo = await prepareAvatar(file);
      const { user: updated } = await api.uploadAvatar(photo);
      updateUser({ avatarUrl: updated.avatarUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload photo');
    } finally {
      setIsUploading(false);
      // Picking the same file again should still trigger a change.
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const hasPhoto = !!user?.avatarUrl;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative">
        <Avatar name={user?.name || '?'} src={user?.avatarUrl} size="xl" />
        {isUploading && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-surface/70">
            <Spinner className="h-6 w-6" />
          </span>
        )}
      </div>
      <div className="min-w-0">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isUploading}
          className="btn-secondary"
          aria-describedby={[describedBy, error ? errorId : null].filter(Boolean).join(' ') || undefined}
        >
          <Camera size={16} aria-hidden="true" />
          {isUploading ? 'Uploading…' : hasPhoto ? 'Change photo' : 'Upload photo'}
        </button>
        {error && (
          <p id={errorId} role="alert" className="field-error">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
