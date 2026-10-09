import { useEffect, useId, useRef, useState } from 'react';
import { TbCamera, TbFileUpload } from 'react-icons/tb';

/**
 * Generic drop area: click to browse, drag and drop, or paste files anywhere
 * on the page while it's mounted. Validation is up to `onFiles`.
 *
 * @param {object} props
 * @param {(files: File[]) => void} props.onFiles
 * @param {string} props.accept       For the file input.
 * @param {string} props.title
 * @param {string} props.hint
 * @param {string} props.formats
 * @param {boolean} [props.multiple]
 * @param {string}  [props.cameraLabel]  Shows a "take a photo" button (phones only, via CSS).
 * @param {string}  [props.busyLabel]    Replaces the texts while set.
 * @param {string}  [props.error]
 * @param {import('react').ComponentType} [props.icon]
 */
export default function FileDrop({
  onFiles,
  accept,
  title,
  hint,
  formats,
  multiple = false,
  cameraLabel,
  busyLabel,
  error,
  icon: Icon = TbFileUpload,
}) {
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const busy = Boolean(busyLabel);
  const pick = (fileList) => {
    const files = [...(fileList ?? [])].filter(Boolean);
    if (files.length && !busy) onFiles(multiple ? files : files.slice(0, 1));
  };

  // Paste works from anywhere on the page, not just with the zone focused.
  const pickRef = useRef(pick);
  useEffect(() => {
    pickRef.current = pick;
  });
  useEffect(() => {
    const onPaste = (event) => {
      const files = [...(event.clipboardData?.items ?? [])]
        .filter((item) => item.kind === 'file')
        .map((item) => item.getAsFile());
      if (files.length) {
        event.preventDefault();
        pickRef.current(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const onInput = (event) => {
    pick(event.target.files);
    event.target.value = '';
  };

  return (
    <div>
      <label
        htmlFor={inputId}
        className={`dropzone${dragging ? ' dropzone--active' : ''}${busy ? ' dropzone--busy' : ''}`}
        aria-busy={busy}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          pick(event.dataTransfer.files);
        }}
      >
        <Icon aria-hidden="true" className="dropzone__icon" />
        {busy ? (
          <span className="dropzone__title" role="status">
            {busyLabel}
          </span>
        ) : (
          <>
            <span className="dropzone__title">{title}</span>
            <span className="dropzone__hint">{hint}</span>
            <span className="dropzone__formats">{formats}</span>
          </>
        )}
        <input
          id={inputId}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={busy}
          className="visually-hidden"
          onChange={onInput}
        />
      </label>

      {cameraLabel && (
        <label className="social-btn dropzone__camera">
          <TbCamera aria-hidden="true" /> {cameraLabel}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            disabled={busy}
            className="visually-hidden"
            onChange={onInput}
          />
        </label>
      )}

      {error && (
        <p className="form-status form-status--error dropzone__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
