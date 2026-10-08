import ToolIcon from '../ToolIcon';
import useI18n from '../../i18n/useI18n';

/** Page title for a tool: icon, localized name, version and lead paragraph. */
export default function ToolHeader({ tool, lead }) {
  const { t } = useI18n();

  return (
    <header className="tool-header">
      <div className="tool-header__title">
        <span className="tool-card__icon">
          <ToolIcon id={tool.id} />
        </span>
        <h1>{t.tools[tool.id].name}</h1>
        <span className="tool-card__version">v{tool.version}</span>
      </div>
      <p className="section-lead">{lead}</p>
    </header>
  );
}
