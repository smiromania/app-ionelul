import { Link } from 'react-router-dom';
import { TbArrowRight } from 'react-icons/tb';
import { useIsNew } from '../data/newTools';
import useI18n from '../i18n/useI18n';
import ToolIcon from './ToolIcon';
import { preloadTool } from '../pages/tools/loaders';

/**
 * A live tool (one with a version) is one big link showing its version. A tool
 * that is not built yet renders the same card with no link and a "soon" badge,
 * so the grid keeps its shape.
 */
export default function ToolCard({ tool, idPrefix = 'tool' }) {
  const { t, to } = useI18n();
  const { name, description } = t.tools[tool.id];
  const headingId = `${idPrefix}-${tool.id}`;
  const fresh = useIsNew(tool.id);

  const body = (
    <>
      {fresh && tool.version && <span className="tool-card__new">{t.home.new}</span>}
      <span className="tool-card__icon">
        <ToolIcon id={tool.id} />
      </span>
      <h3 id={headingId} className="tool-card__name">
        {name}
      </h3>
      <p className="tool-card__desc">{description}</p>
      {tool.version ? (
        <span className="tool-card__footer">
          <span className="tool-card__cta">
            {t.home.open} <TbArrowRight aria-hidden="true" />
          </span>
          <span className="tool-card__version">v{tool.version}</span>
        </span>
      ) : (
        <span className="tool-card__badge">{t.home.soon}</span>
      )}
    </>
  );

  return (
    <li className="tool-grid__item">
      {tool.version ? (
        <Link
          to={to(tool.path)}
          className="tool-card"
          aria-labelledby={headingId}
          onPointerEnter={() => preloadTool(tool.id)}
          onTouchStart={() => preloadTool(tool.id)}
          onFocus={() => preloadTool(tool.id)}
        >
          {body}
        </Link>
      ) : (
        <div className="tool-card tool-card--soon" aria-labelledby={headingId}>
          {body}
        </div>
      )}
    </li>
  );
}
