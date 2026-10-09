import { contrast, toHex } from '../../tools/color';

const WHITE = { r: 255, g: 255, b: 255, a: 1 };
const BLACK = { r: 0, g: 0, b: 0, a: 1 };

/** A row of clickable colour swatches labelled with their hex code. */
export default function Swatches({ colors, onPick, title, active }) {
  return (
    <div className="cv-swatches" role="list" aria-label={title}>
      {colors.map((color, i) => {
        const hex = toHex(color);
        return (
          <button
            key={`${hex}-${i}`}
            type="button"
            role="listitem"
            className={`cv-swatch${active && hex === active ? ' active' : ''}`}
            style={{ background: hex, color: contrast(BLACK, color) > contrast(WHITE, color) ? '#000' : '#fff' }}
            title={hex}
            onClick={() => onPick(color)}
          >
            <span>{hex}</span>
          </button>
        );
      })}
    </div>
  );
}
