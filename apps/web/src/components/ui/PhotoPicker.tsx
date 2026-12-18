import { Camera } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { Alert } from './Alert';
import { Button } from './Button';
import { MAX_UPLOAD_BYTES, shrinkPhoto, TOO_LARGE_MESSAGE } from '../../lib/shrinkPhoto';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface PhotoPickerProps {
  label: string;
  hasPhoto: boolean;
  uploading: boolean;
  onUpload: (file: File, onError: (message: string) => void) => void;
}

/**
 * "Add photo" button with a quick type check in the browser before uploading. Large photos are
 * made smaller first; the server validates and re-encodes the image again.
 */
export function PhotoPicker({ label, hasPhoto, uploading, onUpload }: PhotoPickerProps) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const onChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (!chosen) return;
    if (!TYPES.includes(chosen.type)) return setError('Please choose a JPG, PNG or WebP image.');
    const file = await shrinkPhoto(chosen);
    if (file.size > MAX_UPLOAD_BYTES) return setError(TOO_LARGE_MESSAGE);
    setError(null);
    onUpload(file, setError);
  };

  return (
    <div className="photo-picker">
      <input
        ref={input}
        type="file"
        accept={TYPES.join(',')}
        className="sr-only"
        aria-label={label}
        onChange={(event) => void onChange(event)}
      />
      <Button
        variant="secondary"
        size="sm"
        onClick={() => input.current?.click()}
        loading={uploading}
        loadingText="Uploading…"
      >
        <Camera size={16} aria-hidden="true" /> {hasPhoto ? 'Change photo' : 'Add photo'}
      </Button>
      <span className="field__hint">JPG, PNG or WebP. Large photos are made smaller.</span>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
