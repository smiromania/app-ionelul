import { useState } from 'react';
import useI18n from '../../i18n/useI18n';
import { HEIC_ACCEPT, isHeicFile, toBrowserImage } from './heic';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif', 'image/bmp'];

/** Value for an <input type="file" accept>. */
export const IMAGE_ACCEPT = [...IMAGE_TYPES, ...HEIC_ACCEPT].join(',');

/**
 * Validates picked/dropped/pasted files and converts HEIC ones, then hands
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
      const heic = isHeicFile(file);
      if (!heic && !IMAGE_TYPES.includes(file.type)) {
        setError(t.tool.drop.invalid);
        continue;
      }
      if (!heic) {
        onFile(file);
        continue;
      }
      setConverting(true);
      try {
        onFile(await toBrowserImage(file));
      } catch (conversionError) {
        console.error(conversionError);
        setError(t.tool.drop.heicError);
      } finally {
        setConverting(false);
      }
    }
  }

  return { accept, converting, error };
}
