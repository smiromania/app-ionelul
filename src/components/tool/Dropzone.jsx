import { useEffect, useId, useRef, useState } from 'react';
import { TbPhotoUp } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';
import { HEIC_ACCEPT, isHeicFile, toBrowserImage } from './heic';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif', 'image/bmp'];

/**
 * File input for images: click to browse, drag and drop, or paste from the
 * clipboard anywhere on the page while it's mounted. HEIC photos are converted
 * before `onFile` sees them (see ./heic.js).
 */
export default function Dropzone({ onFile, error }) {
  const { t } = useI18n();
  const inputId = useId();
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [converting, setConverting] = useState(false);

  const accept = async (file) => {
    if (!file || converting) return;
    const heic = isHeicFile(file);
    if (!heic && !IMAGE_TYPES.includes(file.type)) {
      setLocalError(t.tool.drop.invalid);
      return;
    }
    setLocalError(null);
    if (!heic) {
      onFile(file);
      return;
    }
    setConverting(true);
    try {
      onFile(await toBrowserImage(file));
    } catch (error) {
      console.error(error);
      setLocalError(t.tool.drop.heicError);
    } finally {
      setConverting(false);
    }
  };

  // Paste works from anywhere on the page, not just with the zone focused.
  const acceptRef = useRef(accept);
  useEffect(() => {
    acceptRef.current = accept;
  });
  useEffect(() => {
    const onPaste = (event) => {
      const item = [...(event.clipboardData?.items ?? [])].find((i) => i.kind === 'file');
      if (item) {
        event.preventDefault();
        acceptRef.current(item.getAsFile());
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const message = localError ?? error;

  return (
    <div>
      <label
        htmlFor={inputId}
        className={`dropzone${dragging ? ' dropzone--active' : ''}${converting ? ' dropzone--busy' : ''}`}
        aria-busy={converting}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          accept(event.dataTransfer.files[0]);
        }}
      >
        <TbPhotoUp aria-hidden="true" className="dropzone__icon" />
        {converting ? (
          <span className="dropzone__title" role="status">
            {t.tool.drop.converting}
          </span>
        ) : (
          <>
            <span className="dropzone__title">{t.tool.drop.title}</span>
            <span className="dropzone__hint">{t.tool.drop.hint}</span>
            <span className="dropzone__formats">{t.tool.drop.formats}</span>
          </>
        )}
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={[...IMAGE_TYPES, ...HEIC_ACCEPT].join(',')}
          disabled={converting}
          className="visually-hidden"
          onChange={(event) => {
            accept(event.target.files[0]);
            event.target.value = '';
          }}
        />
      </label>
      {message && (
        <p className="form-status form-status--error dropzone__error" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
