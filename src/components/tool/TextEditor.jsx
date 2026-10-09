import { useState } from 'react';
import { TbClipboardCopy, TbFileText, TbTrash } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';
import { TEXT_ACCEPT, copyText, readTextFile } from '../../tools/files';

/**
 * Textarea with "open file", "copy" and "clear" buttons, shared by the text
 * tools. Dropping a text file on it loads the file.
 */
export default function TextEditor({ id, label, value, onChange, rows = 12, placeholder, readOnly = false, children }) {
  const { t } = useI18n();
  const c = t.textCommon;
  const [notice, setNotice] = useState(null);
  const [dragging, setDragging] = useState(false);

  const flash = (message) => {
    setNotice(message);
    setTimeout(() => setNotice(null), 2500);
  };

  async function open(file) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      flash(c.tooLarge);
      return;
    }
    onChange(await readTextFile(file));
  }

  return (
    <div className="field text-editor">
      <div className="text-editor__head">
        <label htmlFor={id}>{label}</label>
        <div className="text-editor__tools">
          {!readOnly && (
            <label className="text-btn" title={c.openHint}>
              <TbFileText aria-hidden="true" /> {c.open}
              <input
                type="file"
                accept={TEXT_ACCEPT}
                className="visually-hidden"
                onChange={(event) => {
                  open(event.target.files[0]);
                  event.target.value = '';
                }}
              />
            </label>
          )}
          <button type="button" className="text-btn" disabled={!value} onClick={async () => flash((await copyText(value)) ? c.copied : c.copyFailed)}>
            <TbClipboardCopy aria-hidden="true" /> {c.copy}
          </button>
          {!readOnly && (
            <button type="button" className="text-btn" disabled={!value} onClick={() => onChange('')}>
              <TbTrash aria-hidden="true" /> {c.clear}
            </button>
          )}
        </div>
      </div>
      <textarea
        id={id}
        rows={rows}
        value={value}
        readOnly={readOnly}
        placeholder={placeholder}
        spellCheck={!readOnly}
        className={dragging ? 'text-editor--drop' : undefined}
        onChange={(event) => onChange(event.target.value)}
        onDragOver={(event) => {
          if (readOnly || !event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          if (readOnly || !event.dataTransfer.files.length) return;
          event.preventDefault();
          setDragging(false);
          open(event.dataTransfer.files[0]);
        }}
      />
      {children}
      {notice && (
        <small className="field-hint" role="status">
          {notice}
        </small>
      )}
    </div>
  );
}
