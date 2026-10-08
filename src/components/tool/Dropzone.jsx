import { useEffect, useId, useRef, useState } from 'react';
import { TbCamera, TbPhotoUp } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';
import useImageFiles, { IMAGE_ACCEPT } from './useImageFiles';

/**
 * File input for images: click to browse, drag and drop, or paste from the
 * clipboard anywhere on the page while it's mounted. HEIC photos are converted
 * before `onFile` sees them (see ./heic.js).
 *
 * @param {object}   props
 * @param {(file: File) => void} props.onFile  Called once per accepted file.
 * @param {string}   [props.error]    Error from the tool itself, shown below.
 * @param {boolean}  [props.multiple] Accept several files at once.
 * @param {boolean}  [props.camera]   Also offer "Take a photo" (opens the rear
 *   camera on phones; a normal file picker on desktop).
 */
export default function Dropzone({ onFile, error, multiple = false, camera = false }) {
  const { t } = useI18n();
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const { accept, converting, error: fileError } = useImageFiles(onFile);
  const pick = (files) => accept(multiple ? files : [...files].slice(0, 1));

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

  const message = fileError ?? error;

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
          pick(event.dataTransfer.files);
        }}
      >
        <TbPhotoUp aria-hidden="true" className="dropzone__icon" />
        {converting ? (
          <span className="dropzone__title" role="status">
            {t.tool.drop.converting}
          </span>
        ) : (
          <>
            <span className="dropzone__title">
              {multiple ? t.tool.drop.titleMultiple : t.tool.drop.title}
            </span>
            <span className="dropzone__hint">{t.tool.drop.hint}</span>
            <span className="dropzone__formats">{t.tool.drop.formats}</span>
          </>
        )}
        <input
          id={inputId}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple={multiple}
          disabled={converting}
          className="visually-hidden"
          onChange={(event) => {
            pick(event.target.files);
            event.target.value = '';
          }}
        />
      </label>

      {camera && (
        <label className="social-btn dropzone__camera">
          <TbCamera aria-hidden="true" /> {t.tool.drop.camera}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            disabled={converting}
            className="visually-hidden"
            onChange={(event) => {
              pick(event.target.files);
              event.target.value = '';
            }}
          />
        </label>
      )}

      {message && (
        <p className="form-status form-status--error dropzone__error" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
