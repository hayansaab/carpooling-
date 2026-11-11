import { useId, useRef, useState } from 'react';
import { ChevronLeft, ImagePlus, X } from 'lucide-react';
import { api } from '../utils/api';
import { prepareItemPhoto } from '../utils/image';
import { Spinner } from './ui';

/**
 * Photos for an item or listing. Picked photos are shrunk and uploaded right
 * away; the returned URLs are saved with the post. The first photo is the cover.
 */
export default function PhotoPicker({
  id,
  photos,
  onChange,
  max = 6,
  describedBy,
  upload = (photo) => api.uploadItemPhoto(photo),
}: {
  id: string;
  photos: string[];
  onChange: (photos: string[]) => void;
  max?: number;
  describedBy?: string;
  /** Where photos go; Marketplace's upload unless told otherwise. */
  upload?: (photo: Blob) => Promise<{ url: string }>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');
  // Uploads finish one at a time, so track the latest list rather than the prop.
  const latest = useRef(photos);
  latest.current = photos;

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError('');
    const room = max - photos.length - uploading;
    const picked = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > picked.length) setError(`Up to ${max} photos.`);
    setUploading((n) => n + picked.length);
    for (const file of picked) {
      try {
        const { url } = await upload(await prepareItemPhoto(file));
        latest.current = [...latest.current, url];
        onChange(latest.current);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload photo');
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  const remove = (url: string) => onChange(photos.filter((p) => p !== url));
  const makeCover = (url: string) => onChange([url, ...photos.filter((p) => p !== url)]);

  return (
    <div>
      <ul className="flex flex-wrap gap-2.5" aria-label="Photos">
        {photos.map((url, i) => (
          <li key={url} className="relative h-[88px] w-[88px] overflow-hidden rounded-control bg-primary-50">
            <img src={url} alt={`${i + 1} of ${photos.length}`} className="h-full w-full object-cover" />
            {i === 0 ? (
              <span className="absolute inset-x-0 bottom-0 bg-whitman-navy/75 py-0.5 text-center text-[0.6875rem] font-bold text-white">
                Cover
              </span>
            ) : (
              <button
                type="button"
                onClick={() => makeCover(url)}
                className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-0.5 bg-surface/90 py-0.5 text-[0.6875rem] font-bold text-whitman-blue hover:bg-surface"
                aria-label={`Make photo ${i + 1} the cover`}
              >
                <ChevronLeft size={12} aria-hidden="true" />
                Cover
              </button>
            )}
            <button
              type="button"
              onClick={() => remove(url)}
              className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-surface/95 text-ink shadow-sm hover:text-red-700"
              aria-label={`Remove photo ${i + 1}`}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <li key={`up-${i}`} className="flex h-[88px] w-[88px] items-center justify-center rounded-control bg-primary-50">
            <Spinner className="h-5 w-5" />
            <span className="sr-only">Uploading</span>
          </li>
        ))}
        {photos.length + uploading < max && (
          <li>
            <button
              id={id}
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex h-[88px] w-[88px] flex-col items-center justify-center gap-1 rounded-control border-2 border-dashed border-line-strong text-xs font-semibold text-ink-soft transition-colors hover:border-whitman-blue hover:text-whitman-blue"
              aria-describedby={[describedBy, error ? errorId : null].filter(Boolean).join(' ') || undefined}
            >
              <ImagePlus size={22} aria-hidden="true" />
              Add photo
            </button>
          </li>
        )}
      </ul>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => handleFiles(e.target.files)}
      />
      {error && (
        <p id={errorId} role="alert" className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
