import { useEffect, useRef, useState } from 'react';
import { TbRotateClockwise2, TbX } from 'react-icons/tb';

/**
 * One page tile. Asks for its thumbnail only once it scrolls into view, so a
 * 500-page PDF doesn't render 500 pages up front.
 */
function PageTile({ page, number, source, thumb, selected, dropSide, onVisible, onToggle, onRotate, onRemove, t, drag }) {
  const ref = useRef(null);

  useEffect(() => {
    if (thumb || page.index == null || source?.kind !== 'pdf') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onVisible(page);
          observer.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [thumb, page, source, onVisible]);

  const label =
    page.index == null
      ? t.page.blank.replace('{n}', number)
      : t.page.label.replace('{n}', number).replace('{file}', source?.name ?? '');
  const odd = page.rotation % 180 !== 0;

  return (
    <li
      ref={ref}
      className={`pdf-tile${dropSide ? ` pdf-tile--drop-${dropSide}` : ''}${drag.dragging ? ' pdf-tile--dragging' : ''}`}
      draggable
      onDragStart={(event) => drag.onStart(event, page)}
      onDragOver={(event) => drag.onOver(event, page)}
      onDrop={(event) => drag.onDrop(event)}
      onDragEnd={drag.onEnd}
    >
      {/* A div rather than a <button>: browsers won't start a drag from
          inside a button, so the tile couldn't be dragged. */}
      <div
        role="button"
        tabIndex={0}
        className={`pdf-page${selected ? ' pdf-page--selected' : ''}`}
        aria-pressed={selected}
        aria-label={label}
        onClick={(event) => onToggle(page, event.shiftKey)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onToggle(page, event.shiftKey);
          }
        }}
      >
        <span className="pdf-page__sheet">
          {page.index == null ? (
            <span className="pdf-page__blank" style={{ transform: `rotate(${page.rotation}deg)` }} />
          ) : thumb ? (
            <img
              src={thumb}
              alt=""
              draggable={false}
              style={{ transform: `rotate(${page.rotation}deg)${odd ? ' scale(0.74)' : ''}` }}
            />
          ) : (
            <span className="pdf-page__loading" />
          )}
        </span>
        <span className="pdf-page__footer">
          <span className="pdf-page__dot" style={{ background: source?.color ?? 'var(--text-faint)' }} />
          {number}
        </span>
      </div>
      <span className="pdf-tile__actions">
        <button type="button" className="pdf-tile__action" onClick={() => onRotate(page)} title={t.page.rotate.replace('{n}', number)}>
          <TbRotateClockwise2 aria-hidden="true" />
          <span className="visually-hidden">{t.page.rotate.replace('{n}', number)}</span>
        </button>
        <button type="button" className="pdf-tile__action" onClick={() => onRemove(page)} title={t.page.remove.replace('{n}', number)}>
          <TbX aria-hidden="true" />
          <span className="visually-hidden">{t.page.remove.replace('{n}', number)}</span>
        </button>
      </span>
    </li>
  );
}

/**
 * Thumbnail grid of every workspace page. Dragging a selected page moves the
 * whole selection; dropping files from the desktop adds them.
 */
export default function PageGrid({
  pages,
  sources,
  thumbs,
  selected,
  onVisible,
  onToggle,
  onRotate,
  onRemove,
  onReorder,
  onFiles,
  onKeyDown,
  t,
}) {
  // The ref is what the handlers read: dragover can fire before React has
  // re-rendered with the new state, and a dragover that isn't cancelled
  // means the browser never allows the drop. State drives the styling.
  const dragKeysRef = useRef(null);
  const targetRef = useRef(null);
  const [dragKeys, setDragKeys] = useState(null);
  const [target, setTarget] = useState(null); // { key, side: 'before' | 'after' }

  const endDrag = () => {
    dragKeysRef.current = null;
    targetRef.current = null;
    setDragKeys(null);
    setTarget(null);
  };

  const drag = {
    onStart(event, page) {
      const keys = selected.has(page.key) ? pages.filter((p) => selected.has(p.key)).map((p) => p.key) : [page.key];
      dragKeysRef.current = keys;
      setDragKeys(keys);
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', keys.join(','));
    },
    onOver(event, page) {
      if (!dragKeysRef.current) return;
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      const side = event.clientX > rect.left + rect.width / 2 ? 'after' : 'before';
      const current = targetRef.current;
      if (current?.key !== page.key || current.side !== side) {
        targetRef.current = { key: page.key, side };
        setTarget(targetRef.current);
      }
    },
    onDrop(event) {
      const keys = dragKeysRef.current;
      if (!keys) return;
      event.preventDefault();
      event.stopPropagation();
      const dropTarget = targetRef.current;
      if (dropTarget && !keys.includes(dropTarget.key)) onReorder(keys, dropTarget.key, dropTarget.side);
      endDrag();
    },
    onEnd: endDrag,
  };

  return (
    <ol
      className="pdf-grid"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onDragOver={(event) => {
        if (!dragKeysRef.current && event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!dragKeysRef.current && event.dataTransfer.files.length) {
          event.preventDefault();
          onFiles([...event.dataTransfer.files]);
        }
      }}
    >
      {pages.map((page, i) => (
        <PageTile
          key={page.key}
          page={page}
          number={i + 1}
          source={sources[page.sourceId]}
          thumb={page.index == null ? null : thumbs[`${page.sourceId}:${page.index}`]}
          selected={selected.has(page.key)}
          dropSide={target?.key === page.key ? target.side : null}
          onVisible={onVisible}
          onToggle={onToggle}
          onRotate={onRotate}
          onRemove={onRemove}
          t={t}
          drag={{ ...drag, dragging: dragKeys?.includes(page.key) }}
        />
      ))}
    </ol>
  );
}
