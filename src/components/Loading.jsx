import useI18n from '../i18n/useI18n';

export default function Loading({ hidden = false }) {
  const { t } = useI18n();

  return (
    <div
      className={`loading-screen${hidden ? ' loading-screen--hidden' : ''}`}
      aria-hidden="true"
    >
      {t.boot.map((line, i) => (
        <p key={line} className="boot-line" style={{ '--i': i }}>
          {line}
        </p>
      ))}
    </div>
  );
}
