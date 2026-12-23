import { useCallback, useEffect, useRef, useState } from 'react';
import useJobActivity from '../../hooks/useJobActivity';
import { isJxlFile, needsConversion, toBrowserImage } from '../../components/tool/browserImage';
import { decodeFile, isSupportedInput, releaseCanvas, saveBlob } from './codecs';

const THUMB_SIZE = 160;
/** Settings changes re-process after this pause, so sliders stay smooth. */
const DEBOUNCE = 450;

let nextId = 1;

function thumbnail(bitmap) {
  const scale = Math.min(1, THUMB_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/png');
  releaseCanvas(canvas);
  return url;
}

/**
 * A list of images processed one at a time with the current settings.
 * Whenever `settingsKey` changes, every image is re-processed; a newer run
 * abandons an older one between images.
 *
 * Only the compressed files are kept; each image is decoded for its job and
 * released right after, so a batch of phone photos fits in a phone's memory.
 *
 * @param {object} o
 * @param {(job: { item, bitmap, file }) => Promise<{ bytes: Uint8Array, mime: string, ext: string, width: number, height: number }>} o.process
 * @param {string} o.settingsKey   Serialized settings shared by every image.
 * @param {(item) => string} [o.itemKey]  Per-image part of the key (e.g. its crop),
 *   so changing one image re-processes only that image.
 * @param {(item, result) => string} o.fileName
 * @param {(name: string) => string} o.invalidMessage
 */
export default function useImageBatch({ process, settingsKey, itemKey = () => '', fileName, invalidMessage }) {
  const [items, setItems] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [errors, setErrors] = useState([]);
  const [loading, setLoading] = useState(false);
  // Original files, and what the browser can decode (HEIC and JXL converted once).
  const files = useRef(new Map());
  const sources = useRef(new Map());
  const processRef = useRef(process);
  const itemsRef = useRef(items);
  const generation = useRef(0);

  // The processing loop is async and outlives renders; it reads the latest
  // callback and item fields (e.g. a crop set while it was waiting) here.
  useEffect(() => {
    processRef.current = process;
    itemsRef.current = items;
  });

  const keyOf = (item) => `${settingsKey}|${itemKey(item)}`;
  const update = (id, patch) => setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const addFiles = useCallback(
    async (fileList) => {
      setLoading(true);
      const failed = [];
      const added = [];
      for (const file of fileList) {
        if (!isSupportedInput(file)) {
          failed.push(invalidMessage(file.name));
          continue;
        }
        try {
          const source = needsConversion(file) ? await toBrowserImage(file) : file;
          const bitmap = await decodeFile(source);
          const id = nextId++;
          files.current.set(id, file);
          sources.current.set(id, source);
          added.push({
            id,
            name: file.name,
            type: isJxlFile(file) ? 'image/jxl' : file.type,
            size: file.size,
            width: bitmap.width,
            height: bitmap.height,
            thumb: thumbnail(bitmap),
            status: 'pending',
            result: null,
            resultKey: null,
          });
          bitmap.close();
        } catch (error) {
          console.error(error);
          failed.push(invalidMessage(file.name));
        }
      }
      setItems((current) => [...current, ...added]);
      setSelectedId((current) => current ?? added[0]?.id ?? null);
      setErrors(failed);
      setLoading(false);
    },
    [invalidMessage],
  );

  const remove = (id) => {
    files.current.delete(id);
    sources.current.delete(id);
    setItems((current) => current.filter((item) => item.id !== id));
    setSelectedId((current) => (current === id ? null : current));
  };

  const clear = () => {
    files.current.clear();
    sources.current.clear();
    setItems([]);
    setSelectedId(null);
  };

  // Process whatever is out of date, one image at a time.
  const pendingIds = items
    .filter((item) => item.resultKey !== keyOf(item))
    .map((item) => item.id)
    .join(',');
  useEffect(() => {
    if (!pendingIds) return undefined;
    const run = ++generation.current;
    const timer = setTimeout(async () => {
      for (const id of pendingIds.split(',').map(Number)) {
        if (run !== generation.current) return;
        const source = sources.current.get(id);
        if (!source) continue;
        update(id, { status: 'working' });
        let bitmap = null;
        try {
          const item = itemsRef.current.find((i) => i.id === id);
          if (!item) continue;
          const key = keyOf(item);
          bitmap = await decodeFile(source);
          const result = await processRef.current({ item, bitmap, file: files.current.get(id) });
          if (run !== generation.current) return;
          update(id, { status: 'done', result, resultKey: key, error: null });
        } catch (error) {
          console.error(error);
          if (run !== generation.current) return;
          update(id, { status: 'error', result: null, resultKey: keyOf(itemsRef.current.find((i) => i.id === id) ?? {}), error: String(error?.message ?? error) });
        } finally {
          bitmap?.close();
        }
      }
    }, DEBOUNCE);
    return () => clearTimeout(timer);
    // keyOf/itemKey are read through the latest render; pendingIds captures their effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingIds, settingsKey]);

  const downloadOne = (item) => {
    if (!item.result) return;
    saveBlob(new Blob([item.result.bytes], { type: item.result.mime }), fileName(item, item.result));
  };

  const downloadAll = async (zipName) => {
    const done = items.filter((item) => item.result);
    if (done.length === 1) return downloadOne(done[0]);
    const { zipSync } = await import('fflate');
    const used = new Set();
    const files = {};
    for (const item of done) {
      let name = fileName(item, item.result);
      // Two inputs with the same name must not overwrite each other in the ZIP.
      for (let n = 2; used.has(name); n++) name = name.replace(/(\.[^.]+)?$/, `-${n}$1`);
      used.add(name);
      files[name] = [item.result.bytes, { level: 0 }];
    }
    saveBlob(new Blob([zipSync(files)], { type: 'application/zip' }), zipName);
  };

  const finished = items.filter((item) => item.status === 'done');
  const totals = {
    before: finished.reduce((sum, item) => sum + item.size, 0),
    after: finished.reduce((sum, item) => sum + item.result.bytes.length, 0),
  };
  const busy = items.some((item) => item.status === 'working' || item.resultKey !== keyOf(item));
  useJobActivity(busy || loading);

  return {
    items,
    setItemFields: update,
    addFiles,
    remove,
    clear,
    selected: items.find((item) => item.id === selectedId) ?? null,
    setSelectedId,
    fileFor: (id) => files.current.get(id),
    errors,
    loading,
    busy,
    totals,
    downloadOne,
    downloadAll,
  };
}
