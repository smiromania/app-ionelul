import { useState } from 'react';
import useI18n from '../../i18n/useI18n';
import { CONVERTED_ACCEPT, isHeicFile, needsConversion, toBrowserImage } from './browserImage';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif', 'image/bmp'];

/** Value for an <input type="file" accept>. */
export const IMAGE_ACCEPT = [...IMAGE_TYPES, ...CONVERTED_ACCEPT].join(',');

/**
 * Validates picked/dropped/pasted files and converts HEIC and JXL ones, then hands
 * each usable file to `onFile` in order. Shared by every image input so they
 * all accept the same formats and report the same errors.
 */
export default function useImageFiles(onFile) {
  const { t } = useI18n();
  const [converting, setConverting] = useState(false);
  const [error, setError] = useState(null);

  async function accept(fileList) {
    const files = [...(fileList ?? [])].filter(Boolean);
    if (files.length === 0 || converting) return;
    setError(null);

    for (const file of files) {
      const convert = needsConversion(file);
      if (!convert && !IMAGE_TYPES.includes(file.type)) {
        setError(t.tool.drop.invalid);
        continue;
      }
      if (!convert) {
        onFile(file);
        continue;
      }
      setConverting(true);
      try {
        onFile(await toBrowserImage(file));
      } catch (conversionError) {
        console.error(conversionError);
        setError(isHeicFile(file) ? t.tool.drop.heicError : t.tool.drop.jxlError);
      } finally {
        setConverting(false);
      }
    }
  }

  return { accept, converting, error };
}
