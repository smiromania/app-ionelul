import { saveBlob } from '../../tools/files';

export const kb = (bytes, locale) => `${(bytes / 1000).toLocaleString(locale, { maximumFractionDigits: bytes < 10_000 ? 1 : 0 })} kB`;
export const num = (value, locale, digits = 1) => (value == null || !Number.isFinite(value) ? '–' : value.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits }));
export const saveText = (text, name, type) => saveBlob(new Blob([text], { type }), name);
