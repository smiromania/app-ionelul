import { useEffect, useState } from 'react';
import { TbShare, TbX } from 'react-icons/tb';
import useI18n from '../i18n/useI18n';
import { SAVED_EVENT } from '../tools/files';

const VISIBLE_MS = 10_000;

/**
 * After a download, offers to send the same file to another app through the
 * system share sheet. Shows only where the browser can share files.
 */
export default function ShareToast() {
  const { t } = useI18n();
  const s = t.tool.share;
  const [file, setFile] = useState(null);

  useEffect(() => {
    const onSaved = ({ detail: { blob, name } }) => {
      const shared = new File([blob], name, { type: blob.type });
      if (navigator.canShare?.({ files: [shared] })) setFile(shared);
    };
    window.addEventListener(SAVED_EVENT, onSaved);
    return () => window.removeEventListener(SAVED_EVENT, onSaved);
  }, []);

  useEffect(() => {
    if (!file) return undefined;
    const timer = setTimeout(() => setFile(null), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [file]);

  if (!file) return null;

  async function share() {
    try {
      await navigator.share({ files: [file], title: file.name });
      setFile(null);
    } catch {
      // Dismissed sheet or refused share: the toast stays until it times out.
    }
  }

  return (
    <div className="share-toast" role="status">
      <span className="share-toast__name">{s.saved.replace('{name}', file.name)}</span>
      <button type="button" className="contact-btn share-toast__send" onClick={share}>
        <TbShare aria-hidden="true" /> {s.send}
      </button>
      <button type="button" className="icon-btn" onClick={() => setFile(null)}>
        <TbX aria-hidden="true" />
        <span className="visually-hidden">{s.close}</span>
      </button>
    </div>
  );
}
