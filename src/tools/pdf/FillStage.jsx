import { useRef } from 'react';
import { TbGripVertical, TbX } from 'react-icons/tb';

/**
 * Page with its form fields as real inputs, plus free text boxes for forms
 * without fields. In "add text" mode a click on the page creates a box.
 *
 * Positions are fractions of the page as displayed; font sizes are in PDF
 * points and shown via container-query units, so they scale with the page.
 *
 * @param {object} props
 * @param {Array<{ id, name, type, option, rect, options, multiline, maxLength }>} props.widgets
 * @param {object} props.values         field name -> value
 * @param {(name, value) => void} props.onValue
 * @param {Array<{ id, x, y, text, size, color }>} props.texts
 * @param {number} props.widthPt        Page width in points, for font scaling.
 */
export default function FillStage({
  pageUrl,
  aspect,
  widgets,
  values,
  onValue,
  texts,
  widthPt,
  addMode,
  onAddText,
  onTextChange,
  onTextRemove,
  labels,
}) {
  const stageRef = useRef(null);
  const drag = useRef(null);
  const cqw = (pt) => `${(pt / widthPt) * 100}cqw`;

  function onStageClick(event) {
    if (!addMode || event.target !== event.currentTarget.querySelector('img')) return;
    const rect = stageRef.current.getBoundingClientRect();
    onAddText({ x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height - 0.008 });
  }

  function startMove(event, box) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: box.id, x: event.clientX, y: event.clientY, origin: box, rect: stageRef.current.getBoundingClientRect() };
  }
  function move(event) {
    const d = drag.current;
    if (!d) return;
    onTextChange(d.id, {
      x: Math.min(0.98, Math.max(0, d.origin.x + (event.clientX - d.x) / d.rect.width)),
      y: Math.min(0.98, Math.max(0, d.origin.y + (event.clientY - d.y) / d.rect.height)),
    });
  }
  const end = () => {
    drag.current = null;
  };

  return (
    <div
      ref={stageRef}
      className={`sign-stage fill-stage${addMode ? ' fill-stage--adding' : ''}`}
      style={{ aspectRatio: aspect, '--stage-aspect': aspect }}
      onClick={onStageClick}
    >
      {pageUrl ? <img src={pageUrl} alt={labels.page} draggable={false} /> : <span className="pdf-page__loading" />}

      {widgets.map((widget) => {
        const style = {
          left: `${widget.rect.x * 100}%`,
          top: `${widget.rect.y * 100}%`,
          width: `${widget.rect.w * 100}%`,
          height: `${widget.rect.h * 100}%`,
        };
        const value = values[widget.name];
        if (widget.type === 'checkbox') {
          return (
            <input
              key={widget.id}
              type="checkbox"
              className="fill-field fill-field--check"
              style={style}
              checked={Boolean(value)}
              aria-label={widget.name}
              title={widget.name}
              onChange={(event) => onValue(widget.name, event.target.checked)}
            />
          );
        }
        if (widget.type === 'radio') {
          return (
            <input
              key={widget.id}
              type="radio"
              className="fill-field fill-field--check"
              style={style}
              name={`radio-${widget.name}`}
              checked={value === widget.option}
              aria-label={`${widget.name}: ${widget.option}`}
              title={`${widget.name}: ${widget.option}`}
              onChange={() => onValue(widget.name, widget.option)}
            />
          );
        }
        if (widget.type === 'dropdown' || widget.type === 'list') {
          return (
            <select
              key={widget.id}
              className="fill-field"
              style={style}
              value={value ?? ''}
              aria-label={widget.name}
              title={widget.name}
              onChange={(event) => onValue(widget.name, event.target.value)}
            >
              <option value="" />
              {widget.options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          );
        }
        const Tag = widget.multiline ? 'textarea' : 'input';
        return (
          <Tag
            key={widget.id}
            className="fill-field"
            style={style}
            value={value ?? ''}
            maxLength={widget.maxLength || undefined}
            aria-label={widget.name}
            title={widget.name}
            onChange={(event) => onValue(widget.name, event.target.value)}
          />
        );
      })}

      {texts.map((box) => (
        <div
          key={box.id}
          className="fill-text"
          style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, fontSize: cqw(box.size), color: box.color }}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        >
          <span className="fill-text__grip" title={labels.move} onPointerDown={(event) => startMove(event, box)}>
            <TbGripVertical aria-hidden="true" />
          </span>
          <textarea
            className="fill-text__input"
            value={box.text}
            rows={Math.max(1, box.text.split('\n').length)}
            cols={Math.max(4, ...box.text.split('\n').map((line) => line.length + 1))}
            aria-label={labels.text}
            placeholder={labels.placeholder}
            autoFocus={!box.text}
            onChange={(event) => onTextChange(box.id, { text: event.target.value })}
          />
          <button type="button" className="sign-stamp__remove" title={labels.remove} onClick={() => onTextRemove(box.id)}>
            <TbX aria-hidden="true" />
            <span className="visually-hidden">{labels.remove}</span>
          </button>
        </div>
      ))}
    </div>
  );
}
