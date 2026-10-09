import { useMemo } from 'react';
import { parse, toHex } from '../../tools/color';
import ColorField from './ColorField';

/** ColorField for tools that keep colours as "#rrggbb" strings. */
export default function HexColorField({ id, label, value, onChange }) {
  const color = useMemo(() => parse(value), [value]);
  return <ColorField id={id} label={label} value={color} onChange={(next) => onChange(toHex({ ...next, a: 1 }))} />;
}
