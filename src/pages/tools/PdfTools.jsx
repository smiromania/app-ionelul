import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  TbArrowBackUp,
  TbArrowLeft,
  TbArrowRight,
  TbArrowsDiagonalMinimize2,
  TbChevronLeft,
  TbChevronRight,
  TbCopy,
  TbCut,
  TbDownload,
  TbDroplet,
  TbEraser,
  TbFilePlus,
  TbFileTypeDocx,
  TbFiles,
  TbForms,
  TbEyeOff,
  TbKey,
  TbListNumbers,
  TbLock,
  TbLockOpen,
  TbPhoto,
  TbRotate2,
  TbRotateClockwise2,
  TbSelectAll,
  TbSignature,
  TbSquarePlus,
  TbTags,
  TbSearch,
  TbTextPlus,
  TbTextScan2,
  TbTrash,
  TbX,
} from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import RangeField from '../../components/tool/RangeField';
import ToolHeader from '../../components/tool/ToolHeader';
import RelatedTools from '../../components/RelatedTools';
import { CONVERTED_ACCEPT, needsConversion, toBrowserImage } from '../../components/tool/browserImage';
import useImageFiles, { IMAGE_ACCEPT } from '../../components/tool/useImageFiles';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import PageGrid from '../../tools/pdf/PageGrid';
import FillStage from '../../tools/pdf/FillStage';
import RedactStage from '../../tools/pdf/RedactStage';
import SignStage from '../../tools/pdf/SignStage';
import { userRectToVisual } from '../../tools/pdf/coords';
import SignaturePad from '../../tools/pdf/SignaturePad';
import { trimCanvas, typedSignature, uploadedSignature } from '../../tools/pdf/signature';
import { chunk, parseRanges } from '../../tools/pdf/ranges';
import { yieldToMain } from '../../tools/yieldToMain';

const TOOL = tools.find((tool) => tool.id === 'pdf-tools');

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif', 'image/bmp'];
const ACCEPT = ['application/pdf', '.pdf', ...IMAGE_TYPES, ...CONVERTED_ACCEPT].join(',');
/** One colour per file, so pages can be traced back to their source. */
const FILE_COLORS = ['#72c506', '#5ccfff', '#ffb547', '#ff7aa8', '#b48cff', '#4fe0b0', '#ff8a5c'];
const THUMB_SIZE = 240;
const HISTORY_LIMIT = 50;

const TOOL_LIST = [
  { id: 'organize', icon: TbFiles },
  { id: 'split', icon: TbCut },
  { id: 'compress', icon: TbArrowsDiagonalMinimize2 },
  { id: 'sign', icon: TbSignature },
  { id: 'fill', icon: TbForms },
  { id: 'redact', icon: TbEyeOff },
  { id: 'watermark', icon: TbDroplet },
  { id: 'numbers', icon: TbListNumbers },
  { id: 'ocr', icon: TbTextScan2 },
  { id: 'word', icon: TbFileTypeDocx },
  { id: 'images', icon: TbPhoto },
  { id: 'protect', icon: TbLock },
  { id: 'unlock', icon: TbLockOpen },
  { id: 'metadata', icon: TbTags },
];

/** Size of the page shown while signing, redacting or filling. */
const STAGE_SIZE = 1100;
/** Tools that work on one large page instead of the thumbnail grid. */
const STAGE_TOOLS = ['sign', 'redact', 'fill'];
const REDACT_PATTERNS = ['email', 'phone', 'iban', 'cnp', 'card'];
/** A4 in points, for blank pages and image pages (long side). */
const A4_PT = [595.28, 841.89];
const OCR_LANGUAGES = ['eng+ron', 'eng', 'ron'];

let nextId = 1;
const newId = (prefix) => `${prefix}${nextId++}`;

const isPdfFile = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
const isImageFile = (file) => IMAGE_TYPES.includes(file.type) || needsConversion(file);
const baseName = (name) => name.replace(/\.[^.]+$/, '');

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function saveFile(data, name, type) {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function imageThumb(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, THUMB_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}

/** Square toolbar button with a tooltip and a screen-reader label. */
function IconButton({ label, icon: Icon, onClick, disabled = false, danger = false }) {
  return (
    <button
      type="button"
      className={`icon-btn${danger ? ' icon-btn--danger' : ''}`}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon aria-hidden="true" />
      <span className="visually-hidden">{label}</span>
    </button>
  );
}

function dataUrlToBytes(url) {
  const binary = atob(url.split(',')[1]);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);

export default function PdfTools() {
  const { locale, t, to } = useI18n();
  const p = t.pdf;
  useSeo({
    locale,
    ...pageMeta(locale, TOOL.id),
    basePath: TOOL.path,
    jsonLd: pageJsonLd(locale, TOOL.id),
  });

  // --- Workspace -----------------------------------------------------------
  const [sources, setSources] = useState({});
  const [pages, setPages] = useState([]);
  const [selected, setSelected] = useState(() => new Set());
  const [thumbs, setThumbs] = useState({});
  const [loading, setLoading] = useState(false);
  const [fileErrors, setFileErrors] = useState([]);
  const [passwords, setPasswords] = useState({}); // sourceId -> { value, wrong }

  // Async handlers (file loading, unlocking) need the latest state, and undo
  // needs the previous one, so both live in refs alongside React state.
  const stateRef = useRef({ pages, sources });
  const historyRef = useRef([]);
  const lastClickedRef = useRef(null);
  const docsRef = useRef(new Map()); // sourceId -> pdf.js document
  const [canUndo, setCanUndo] = useState(false);

  const commit = useCallback((update) => {
    const previous = stateRef.current;
    const next = update(previous);
    if (next === previous) return;
    historyRef.current.push(previous);
    if (historyRef.current.length > HISTORY_LIMIT) historyRef.current.shift();
    setCanUndo(true);
    stateRef.current = next;
    setPages(next.pages);
    setSources(next.sources);
  }, []);

  const undo = useCallback(() => {
    const previous = historyRef.current.pop();
    if (!previous) return;
    setCanUndo(historyRef.current.length > 0);
    stateRef.current = previous;
    setPages(previous.pages);
    setSources(previous.sources);
    setSelected(new Set());
  }, []);

  // --- Thumbnails (rendered one at a time, as tiles scroll into view) -------
  const queueRef = useRef([]);
  const requestedRef = useRef(new Set());
  const runningRef = useRef(false);

  const pumpThumbs = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    const { renderPage } = await import('../../tools/pdf/render');
    while (queueRef.current.length) {
      const { sourceId, index } = queueRef.current.shift();
      const doc = docsRef.current.get(sourceId);
      if (!doc) continue;
      try {
        const canvas = await renderPage(doc, index, { maxSize: THUMB_SIZE });
        const url = canvas.toDataURL('image/jpeg', 0.8);
        setThumbs((current) => ({ ...current, [`${sourceId}:${index}`]: url }));
      } catch (error) {
        console.error(error);
      }
    }
    runningRef.current = false;
  }, []);

  const requestThumb = useCallback(
    (page) => {
      const key = `${page.sourceId}:${page.index}`;
      if (requestedRef.current.has(key)) return;
      requestedRef.current.add(key);
      queueRef.current.push({ sourceId: page.sourceId, index: page.index });
      pumpThumbs();
    },
    [pumpThumbs],
  );

  // --- Adding files ----------------------------------------------------------
  const metadataPrefilled = useRef(false);

  async function addPdfSource(name, bytes, color) {
    const { openPdf, readMetadata, PasswordError } = await import('../../tools/pdf/render');
    const id = newId('s');
    try {
      const doc = await openPdf(bytes);
      docsRef.current.set(id, doc);
      if (!metadataPrefilled.current) {
        metadataPrefilled.current = true;
        const info = await readMetadata(doc);
        setMetadata((current) => ({ ...current, ...info }));
      }
      return {
        source: { id, name, kind: 'pdf', bytes, color, pageCount: doc.numPages, locked: false, password: null },
        pages: Array.from({ length: doc.numPages }, (_, index) => ({ key: newId('p'), sourceId: id, index, rotation: 0 })),
      };
    } catch (error) {
      if (error instanceof PasswordError) {
        return {
          source: { id, name, kind: 'pdf', bytes, color, pageCount: 0, locked: true, password: null },
          pages: [],
        };
      }
      throw error;
    }
  }

  async function addFiles(files) {
    setLoading(true);
    const errors = [];
    const added = { sources: {}, pages: [] };
    let colorIndex = Object.keys(stateRef.current.sources).length;
    for (const file of files) {
      await yieldToMain();
      const color = FILE_COLORS[colorIndex % FILE_COLORS.length];
      try {
        if (isPdfFile(file)) {
          const result = await addPdfSource(file.name, new Uint8Array(await file.arrayBuffer()), color);
          added.sources[result.source.id] = result.source;
          added.pages.push(...result.pages);
        } else if (isImageFile(file)) {
          const image = await toBrowserImage(file);
          const id = newId('s');
          const thumb = await imageThumb(image);
          setThumbs((current) => ({ ...current, [`${id}:0`]: thumb }));
          added.sources[id] = {
            id,
            name: file.name,
            kind: 'image',
            mime: image.type,
            bytes: new Uint8Array(await image.arrayBuffer()),
            color,
            pageCount: 1,
            locked: false,
          };
          added.pages.push({ key: newId('p'), sourceId: id, index: 0, rotation: 0 });
        } else {
          errors.push(fill(p.drop.invalid, { name: file.name }));
          continue;
        }
        colorIndex++;
      } catch (error) {
        console.error(error);
        errors.push(fill(p.drop.unreadable, { name: file.name }));
      }
    }
    if (Object.keys(added.sources).length) {
      commit((state) => ({
        sources: { ...state.sources, ...added.sources },
        pages: [...state.pages, ...added.pages],
      }));
    }
    setFileErrors(errors);
    setLoading(false);
  }

  async function unlockSource(source) {
    const { openPdf, PasswordError } = await import('../../tools/pdf/render');
    const password = passwords[source.id]?.value ?? '';
    try {
      const doc = await openPdf(source.bytes, password);
      docsRef.current.set(source.id, doc);
      commit((state) => ({
        sources: {
          ...state.sources,
          [source.id]: { ...source, locked: false, password, pageCount: doc.numPages },
        },
        pages: [
          ...state.pages,
          ...Array.from({ length: doc.numPages }, (_, index) => ({
            key: newId('p'),
            sourceId: source.id,
            index,
            rotation: 0,
          })),
        ],
      }));
      setPasswords((current) => ({ ...current, [source.id]: undefined }));
    } catch (error) {
      if (!(error instanceof PasswordError)) console.error(error);
      setPasswords((current) => ({ ...current, [source.id]: { value: password, wrong: true } }));
    }
  }

  // --- Page operations ---------------------------------------------------------
  const selectedKeys = () => pages.filter((page) => selected.has(page.key)).map((page) => page.key);

  function toggle(page, shift) {
    setSelected((current) => {
      const next = new Set(current);
      const last = lastClickedRef.current;
      if (shift && last) {
        const keys = stateRef.current.pages.map((item) => item.key);
        const [a, b] = [keys.indexOf(last), keys.indexOf(page.key)].sort((x, y) => x - y);
        if (a >= 0) keys.slice(a, b + 1).forEach((key) => next.add(key));
      } else if (next.has(page.key)) {
        next.delete(page.key);
      } else {
        next.add(page.key);
      }
      return next;
    });
    lastClickedRef.current = page.key;
  }

  const rotate = (keys, delta) =>
    commit((state) => ({
      ...state,
      pages: state.pages.map((page) =>
        keys.includes(page.key) ? { ...page, rotation: (page.rotation + delta + 360) % 360 } : page,
      ),
    }));

  function remove(keys) {
    commit((state) => ({ ...state, pages: state.pages.filter((page) => !keys.includes(page.key)) }));
    setSelected((current) => new Set([...current].filter((key) => !keys.includes(key))));
  }

  const duplicate = (keys) =>
    commit((state) => ({
      ...state,
      pages: state.pages.flatMap((page) => (keys.includes(page.key) ? [page, { ...page, key: newId('p') }] : [page])),
    }));

  function insertBlank() {
    const blank = { key: newId('p'), sourceId: null, index: null, rotation: 0 };
    commit((state) => {
      const lastSelected = state.pages.findLastIndex((page) => selected.has(page.key));
      const at = lastSelected >= 0 ? lastSelected + 1 : state.pages.length;
      return { ...state, pages: [...state.pages.slice(0, at), blank, ...state.pages.slice(at)] };
    });
  }

  function move(delta) {
    commit((state) => {
      const list = [...state.pages];
      const isSel = (i) => selected.has(list[i].key);
      if (delta < 0) {
        for (let i = 1; i < list.length; i++) {
          if (isSel(i) && !isSel(i - 1)) [list[i - 1], list[i]] = [list[i], list[i - 1]];
        }
      } else {
        for (let i = list.length - 2; i >= 0; i--) {
          if (isSel(i) && !isSel(i + 1)) [list[i], list[i + 1]] = [list[i + 1], list[i]];
        }
      }
      return { ...state, pages: list };
    });
  }

  function reorder(keys, targetKey, side) {
    commit((state) => {
      const moving = state.pages.filter((page) => keys.includes(page.key));
      const rest = state.pages.filter((page) => !keys.includes(page.key));
      const at = rest.findIndex((page) => page.key === targetKey) + (side === 'after' ? 1 : 0);
      return { ...state, pages: [...rest.slice(0, at), ...moving, ...rest.slice(at)] };
    });
  }

  function removeSource(id) {
    commit((state) => {
      const sourcesLeft = { ...state.sources };
      delete sourcesLeft[id];
      return { sources: sourcesLeft, pages: state.pages.filter((page) => page.sourceId !== id) };
    });
    setSelected(new Set());
  }

  // Ctrl/Cmd+Z anywhere outside a text field.
  useEffect(() => {
    const onKey = (event) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
      if (!typing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);

  function onGridKey(event) {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (selected.size) {
        event.preventDefault();
        remove(selectedKeys());
      }
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      setSelected(new Set(pages.map((page) => page.key)));
    }
  }

  // --- Tools -----------------------------------------------------------------
  const [tool, setTool] = useState('organize');
  const [busy, setBusy] = useState(null);
  const [status, setStatus] = useState(null); // { ok?: string, error?: string }
  const [fileName, setFileName] = useState('');
  const [split, setSplit] = useState({ mode: 'ranges', ranges: '', every: 1 });
  const [compress, setCompress] = useState({ level: 'strong' });
  const [watermark, setWatermark] = useState({
    text: p.watermark.default,
    size: 48,
    opacity: 25,
    angle: 45,
    color: '#d22c2c',
    position: 'center',
    scope: 'all',
  });
  const [numbers, setNumbers] = useState({
    position: 'bottom-center',
    format: 0,
    custom: '{n}',
    start: 1,
    from: 1,
    size: 11,
    margin: 28,
    color: '#333333',
  });
  const [protect, setProtect] = useState({ password: '', confirm: '', printing: true, copying: false, modifying: false });
  const [images, setImages] = useState({ format: 'jpeg', dpi: 150, scope: 'all' });
  const [metadata, setMetadata] = useState({ title: '', author: '', subject: '', keywords: '' });
  const [sign, setSign] = useState({ mode: 'draw', color: '#1d2a8a', pen: 6, typed: '', removeBackground: true });
  const [signature, setSignature] = useState(null); // { png, url, aspect }
  const [padSignal, setPadSignal] = useState(0);
  const [stamps, setStamps] = useState([]); // { id, pageKey, png, url, x, y, w, h }
  const [signIndex, setSignIndex] = useState(0);
  const [stagePage, setStagePage] = useState(null); // { key, rotation, url, aspect }
  const [ocr, setOcr] = useState({ languages: 'eng+ron', output: 'searchable', skipText: true });
  const [ocrText, setOcrText] = useState('');
  const [word, setWord] = useState({ mode: 'text', ocr: true, languages: 'eng+ron' });
  const signatureFileRef = useRef(null);
  const [redactions, setRedactions] = useState([]); // { id, pageKey, x, y, w, h }
  const [redact, setRedact] = useState({ query: '', caseSensitive: false, wholeWord: true, color: '#000000', dpi: 200 });
  const [forms, setForms] = useState({}); // sourceId -> { fields, widgets } | 'loading' | 'error'
  const [fieldValues, setFieldValues] = useState({}); // sourceId -> { name: value }
  const [textBoxes, setTextBoxes] = useState([]); // { id, pageKey, x, y, text, size, color }
  const [addText, setAddText] = useState(false);
  const [textStyle, setTextStyle] = useState({ size: 11, color: '#111111' });

  const visibleSources = Object.values(sources).filter(
    (source) => source.locked || pages.some((page) => page.sourceId === source.id),
  );
  const lockedSources = visibleSources.filter((source) => source.locked);
  const firstName = visibleSources.find((source) => !source.locked)?.name;
  const base = fileName.trim() || (firstName ? baseName(firstName) : 'document');
  const selectedPages = pages.filter((page) => selected.has(page.key));
  const sourceMap = () => new Map(Object.entries(sources));

  const update = (setter) => (key) => (value) => setter((current) => ({ ...current, [key]: value }));
  const setWm = update(setWatermark);
  const setNb = update(setNumbers);

  function splitGroups() {
    if (split.mode === 'every') return chunk(pages, Math.max(1, split.every));
    if (split.mode === 'selected') return selectedPages.length ? [selectedPages] : null;
    const groups = parseRanges(split.ranges, pages.length);
    return groups?.map((numbersInGroup) => numbersInGroup.map((n) => pages[n - 1]));
  }

  function editsFor(id) {
    const edits = { metadata };
    if (id === 'watermark') {
      edits.watermark = { ...watermark, pages: watermark.scope === 'all' ? 'all' : new Set(selected) };
    }
    if (id === 'numbers') {
      const format = numbers.format === 'custom' ? numbers.custom : p.numbers.formats[numbers.format];
      edits.numbers = { ...numbers, format, start: Number(numbers.start) || 1, from: Math.max(1, Number(numbers.from) || 1) };
    }
    if (id === 'sign') {
      edits.stamps = new Map();
      for (const stamp of stamps) {
        if (!pages.some((page) => page.key === stamp.pageKey)) continue;
        if (!edits.stamps.has(stamp.pageKey)) edits.stamps.set(stamp.pageKey, []);
        edits.stamps.get(stamp.pageKey).push(stamp);
      }
    }
    if (id === 'fill') {
      edits.texts = new Map();
      for (const box of textBoxes) {
        if (!box.text.trim() || !pages.some((page) => page.key === box.pageKey)) continue;
        if (!edits.texts.has(box.pageKey)) edits.texts.set(box.pageKey, []);
        edits.texts.get(box.pageKey).push(box);
      }
    }
    if (id === 'protect') {
      edits.protect = {
        userPassword: protect.password,
        // A random owner password, so the permissions below actually apply
        // to someone who only knows the user password.
        ownerPassword: crypto.randomUUID(),
        permissions: {
          printing: protect.printing ? 'highResolution' : false,
          copying: protect.copying,
          modifying: protect.modifying,
          annotating: protect.modifying,
          fillingForms: true,
          contentAccessibility: true,
          documentAssembly: protect.modifying,
        },
      };
    }
    return edits;
  }

  const SUFFIX = {
    organize: '',
    compress: '-compressed',
    watermark: '-watermarked',
    numbers: '-numbered',
    protect: '-protected',
    unlock: '-unlocked',
    metadata: '',
    sign: '-signed',
    ocr: '-ocr',
    redact: '-redacted',
    fill: '-filled',
  };

  async function run(task) {
    if (!pages.length) {
      setStatus({ error: p.actions.empty });
      return;
    }
    setBusy(p.actions.working);
    setStatus(null);
    try {
      await task();
    } catch (error) {
      console.error(error);
      setStatus({ error: p.actions.error });
    } finally {
      setBusy(null);
    }
  }

  /**
   * The current tool's result. Compression keeps whichever is smaller: the
   * lossless rebuild or the rasterized version (text-only PDFs can grow).
   */
  async function produce() {
    const { buildPdf, rasterizePdf, addOcrText } = await import('../../tools/pdf/build');
    if (tool === 'ocr') {
      const { built, results } = await recognizeWorkspace();
      return { bytes: results.size ? await addOcrText(built, results) : built, recognized: results.size };
    }
    if (tool === 'redact') {
      const { redactPdf } = await import('../../tools/pdf/build');
      const built = await buildPdf(pages, sourceMap(), { metadata });
      const byIndex = new Map();
      pages.forEach((page, i) => {
        const boxes = redactions.filter((box) => box.pageKey === page.key);
        if (boxes.length) byIndex.set(i, boxes);
      });
      return { bytes: await redactPdf(built, byIndex, { dpi: redact.dpi, color: redact.color }) };
    }
    if (tool === 'fill') {
      // Filled forms are flattened into their source first, so the values
      // survive being merged with other files.
      const { fillForm } = await import('../../tools/pdf/forms');
      const map = sourceMap();
      for (const [sourceId, values] of Object.entries(fieldValues)) {
        const source = map.get(sourceId);
        if (!source || !Object.keys(values).length) continue;
        map.set(sourceId, { ...source, bytes: await fillForm(source.bytes, source.password, values), password: null });
      }
      return { bytes: await buildPdf(pages, map, editsFor('fill')) };
    }
    const bytes = await buildPdf(pages, sourceMap(), editsFor(tool));
    if (tool !== 'compress' || compress.level === 'lossless') return { bytes };
    const raster = await rasterizePdf(bytes, compress.level, metadata);
    return raster.length < bytes.length ? { bytes: raster } : { bytes, kept: true };
  }

  const downloadPdf = () =>
    run(async () => {
      const { bytes, kept, recognized } = await produce();
      const name = `${base}${SUFFIX[tool] ?? ''}.pdf`;
      saveFile(bytes, name, 'application/pdf');
      if (tool === 'compress') {
        const before = visibleSources.reduce((sum, source) => sum + source.bytes.length, 0);
        const change = Math.round((1 - bytes.length / before) * 100);
        const sizes = fill(p.compress.result, {
          before: formatBytes(before),
          after: formatBytes(bytes.length),
          change: change >= 0 ? `-${change}%` : `+${-change}%`,
        });
        setStatus({ ok: kept ? `${sizes} ${p.compress.kept}` : sizes });
      } else if (tool === 'ocr') {
        setStatus({ ok: `${fill(p.actions.done, { file: name })} ${fill(p.ocr.recognized, { n: recognized })}` });
      } else {
        setStatus({ ok: fill(p.actions.done, { file: name }) });
      }
    });

  const applyTool = () =>
    run(async () => {
      const { bytes } = await produce();
      const result = await addPdfSource(`${base}${SUFFIX[tool] ?? ''}.pdf`, bytes, FILE_COLORS[0]);
      commit((state) => ({ sources: { ...state.sources, [result.source.id]: result.source }, pages: result.pages }));
      setSelected(new Set());
      setStatus({ ok: p.actions.undoApply });
    });

  const downloadSplit = () =>
    run(async () => {
      const groups = splitGroups();
      if (!groups) {
        setStatus({ error: fill(p.split.invalidRanges, { total: pages.length }) });
        return;
      }
      const { buildPdf, zip } = await import('../../tools/pdf/build');
      const files = [];
      for (const group of groups) {
        const numbersInGroup = group.map((page) => pages.indexOf(page) + 1);
        const first = numbersInGroup[0];
        const last = numbersInGroup.at(-1);
        files.push({
          name: `${base}-${first === last ? `page-${first}` : `pages-${first}-${last}`}.pdf`,
          bytes: await buildPdf(group, sourceMap(), { metadata }),
        });
      }
      if (files.length === 1) saveFile(files[0].bytes, files[0].name, 'application/pdf');
      else saveFile(zip(files), `${base}-split.zip`, 'application/zip');
      setStatus({ ok: fill(p.actions.done, { file: files.length === 1 ? files[0].name : `${base}-split.zip` }) });
    });

  const downloadImages = () =>
    run(async () => {
      const targets = images.scope === 'selected' && selectedPages.length ? selectedPages : pages;
      const { buildPdf, zip } = await import('../../tools/pdf/build');
      const { closePdf, openPdf, renderPage } = await import('../../tools/pdf/render');
      // Build first so rotation, image pages and blank pages render exactly as they would print.
      const doc = await openPdf(await buildPdf(targets, sourceMap(), {}));
      const ext = images.format === 'png' ? 'png' : 'jpg';
      const files = [];
      for (let i = 0; i < doc.numPages; i++) {
        setBusy(fill(p.actions.rendering, { n: i + 1, total: doc.numPages }));
        const canvas = await renderPage(doc, i, { dpi: images.dpi });
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, images.format === 'png' ? 'image/png' : 'image/jpeg', 0.9),
        );
        const number = pages.indexOf(targets[i]) + 1;
        files.push({ name: `${base}-page-${number}.${ext}`, bytes: new Uint8Array(await blob.arrayBuffer()) });
      }
      await closePdf(doc);
      if (files.length === 1) saveFile(files[0].bytes, files[0].name, `image/${images.format}`);
      else saveFile(zip(files), `${base}-images.zip`, 'application/zip');
      setStatus({ ok: fill(p.actions.done, { file: files.length === 1 ? files[0].name : `${base}-images.zip` }) });
    });

  /**
   * OCR over the whole workspace, as it will be saved (rotations applied).
   * Pages that already have a text layer are skipped unless asked otherwise;
   * their text still goes into the plain-text output.
   */
  async function recognizeWorkspace() {
    const { buildPdf } = await import('../../tools/pdf/build');
    const { closePdf, openPdf, renderPage } = await import('../../tools/pdf/render');
    const { OCR_DPI, createOcr, recognize } = await import('../../tools/pdf/ocr');
    const built = await buildPdf(pages, sourceMap(), { metadata });
    const doc = await openPdf(built);
    const results = new Map();
    const texts = [];
    let worker = null;
    let current = 0;
    const progress = (fraction) =>
      setBusy(fill(p.ocr.progress, { n: current + 1, total: doc.numPages, percent: Math.round(fraction * 100) }));
    try {
      for (let i = 0; i < doc.numPages; i++) {
        current = i;
        progress(0);
        const page = await doc.getPage(i + 1);
        const existing = (await page.getTextContent()).items.map((item) => item.str).join(' ').trim();
        if (ocr.skipText && existing) {
          texts.push(existing);
          continue;
        }
        worker ??= await createOcr(ocr.languages, progress);
        const canvas = await renderPage(doc, i, { dpi: OCR_DPI });
        const result = await recognize(worker, canvas, { romanian: ocr.languages.includes('ron') });
        results.set(i, result);
        texts.push(result.paragraphs.join('\n\n'));
      }
    } finally {
      await worker?.terminate();
      await closePdf(doc);
    }
    return { built, results, texts };
  }

  const downloadOcrText = () =>
    run(async () => {
      const { texts } = await recognizeWorkspace();
      const text = texts
        .map((pageText, i) => (texts.length > 1 ? `--- ${fill(p.ocr.pageLabel, { n: i + 1 })} ---\n\n${pageText}` : pageText))
        .join('\n\n');
      setOcrText(text);
      saveFile(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${base}.txt`, 'text/plain');
      setStatus({ ok: fill(p.actions.done, { file: `${base}.txt` }) });
    });

  const downloadWord = () =>
    run(async () => {
      const { buildPdf } = await import('../../tools/pdf/build');
      const { pdfToWord } = await import('../../tools/pdf/toWord');
      const built = await buildPdf(pages, sourceMap(), { metadata });
      const docx = await pdfToWord(built, {
        ...word,
        title: metadata.title || base,
        onProgress: (done, total) => setBusy(fill(p.word.progress, { n: done + 1, total })),
      });
      saveFile(docx, `${base}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      setStatus({ ok: fill(p.actions.done, { file: `${base}.docx` }) });
    });

  // --- Signatures ----------------------------------------------------------------
  function applySignatureCanvas(canvas) {
    if (!canvas) {
      setSignature(null);
      return;
    }
    const url = canvas.toDataURL('image/png');
    setSignature({ url, png: dataUrlToBytes(url), aspect: canvas.width / canvas.height });
  }

  const signatureUpload = useImageFiles(async (file) => {
    signatureFileRef.current = file;
    applySignatureCanvas(await uploadedSignature(file, sign.removeBackground));
  });

  // Typed signatures re-render as the name, colour or mode changes.
  useEffect(() => {
    if (tool !== 'sign' || sign.mode !== 'type') return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const canvas = sign.typed.trim() ? await typedSignature(sign.typed.trim(), sign.color) : null;
      if (!cancelled) applySignatureCanvas(canvas);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tool, sign.mode, sign.typed, sign.color]);

  const signPage = pages[Math.min(signIndex, pages.length - 1)];

  // Render the page being signed/redacted/filled, as displayed (rotation included).
  useEffect(() => {
    if (!STAGE_TOOLS.includes(tool) || !signPage) return undefined;
    let cancelled = false;
    (async () => {
      let canvas;
      let widthPt;
      const source = sources[signPage.sourceId];
      const odd = signPage.rotation % 180 !== 0;
      if (signPage.index == null) {
        widthPt = odd ? A4_PT[1] : A4_PT[0];
        const odd = signPage.rotation % 180 !== 0;
        canvas = document.createElement('canvas');
        canvas.width = odd ? 1100 : 778;
        canvas.height = odd ? 778 : 1100;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      } else if (source.kind === 'image') {
        const bitmap = await createImageBitmap(new Blob([source.bytes], { type: source.mime }));
        const scale = Math.min(1, STAGE_SIZE / Math.max(bitmap.width, bitmap.height));
        canvas = document.createElement('canvas');
        canvas.width = Math.round((odd ? bitmap.height : bitmap.width) * scale);
        canvas.height = Math.round((odd ? bitmap.width : bitmap.height) * scale);
        const ctx = canvas.getContext('2d');
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((signPage.rotation * Math.PI) / 180);
        ctx.drawImage(bitmap, (-bitmap.width * scale) / 2, (-bitmap.height * scale) / 2, bitmap.width * scale, bitmap.height * scale);
        widthPt = (canvas.width / Math.max(canvas.width, canvas.height)) * A4_PT[1];
        bitmap.close();
      } else {
        const { renderPage } = await import('../../tools/pdf/render');
        const doc = docsRef.current.get(signPage.sourceId);
        const pdfPage = await doc.getPage(signPage.index + 1);
        widthPt = pdfPage.getViewport({ scale: 1, rotation: (pdfPage.rotate + signPage.rotation) % 360 }).width;
        canvas = await renderPage(doc, signPage.index, { maxSize: STAGE_SIZE, rotation: signPage.rotation });
      }
      if (!cancelled) {
        setStagePage({
          key: signPage.key,
          rotation: signPage.rotation,
          url: canvas.toDataURL('image/jpeg', 0.85),
          aspect: canvas.width / canvas.height,
          widthPt,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tool, signPage, sources]);

  function placeSignature() {
    if (!signature || !stagePage) return;
    const w = 0.3;
    const h = (w * stagePage.aspect) / signature.aspect;
    setStamps((current) => [
      ...current,
      {
        id: newId('sig'),
        pageKey: stagePage.key,
        png: signature.png,
        url: signature.url,
        x: 0.5 - w / 2,
        y: Math.min(1 - h, 0.72),
        w,
        h,
      },
    ]);
  }

  // --- Forms --------------------------------------------------------------------
  // Read each PDF's form fields once, the first time Fill is opened.
  useEffect(() => {
    if (tool !== 'fill') return;
    for (const source of Object.values(sources)) {
      if (source.kind !== 'pdf' || source.locked || forms[source.id]) continue;
      setForms((current) => ({ ...current, [source.id]: 'loading' }));
      import('../../tools/pdf/forms')
        .then(({ readForm }) => readForm(source.bytes, source.password))
        .then((form) => {
          setForms((current) => ({ ...current, [source.id]: form }));
        })
        .catch((error) => {
          console.error(error);
          setForms((current) => ({ ...current, [source.id]: 'error' }));
        });
    }
  }, [tool, sources, forms]);

  const formOf = (sourceId) => (typeof forms[sourceId] === 'object' ? forms[sourceId] : null);
  const fieldCount = Object.values(sources)
    .filter((source) => pages.some((page) => page.sourceId === source.id))
    .reduce((sum, source) => sum + (formOf(source.id)?.fields.length ?? 0), 0);

  const valuesFor = (sourceId) => {
    const form = formOf(sourceId);
    if (!form) return {};
    const defaults = Object.fromEntries(form.fields.map((field) => [field.name, field.value]));
    return { ...defaults, ...fieldValues[sourceId] };
  };

  const stageWidgets = (() => {
    if (tool !== 'fill' || !signPage || signPage.index == null) return [];
    const form = formOf(signPage.sourceId);
    if (!form) return [];
    const byName = Object.fromEntries(form.fields.map((field) => [field.name, field]));
    return form.widgets
      .filter((widget) => widget.pageIndex === signPage.index)
      .map((widget, i) => ({
        ...byName[widget.name],
        ...widget,
        id: `${widget.name}-${i}`,
        rect: userRectToVisual(widget.rect, widget.box, widget.rotate + signPage.rotation),
      }));
  })();

  // --- Redaction search -------------------------------------------------------------
  async function findAndMark(options) {
    const { findOnPage, makeMatcher } = await import('../../tools/pdf/search');
    const matcher = makeMatcher(options);
    if (!matcher) return;
    const found = [];
    for (const page of pages) {
      if (page.index == null || sources[page.sourceId]?.kind !== 'pdf') continue;
      const pdfPage = await docsRef.current.get(page.sourceId).getPage(page.index + 1);
      for (const box of await findOnPage(pdfPage, page.rotation, matcher)) {
        found.push({ id: newId('r'), pageKey: page.key, x: box.x, y: box.y, w: box.w, h: box.h });
      }
    }
    setRedactions((current) => [...current, ...found]);
    setStatus(found.length ? { ok: fill(p.redact.found, { n: found.length }) } : { error: p.redact.none });
  }

  // --- Render --------------------------------------------------------------------
  const groups = tool === 'split' ? splitGroups() : null;
  const protectError =
    protect.password && protect.password.length < 4
      ? p.protect.short
      : protect.confirm && protect.confirm !== protect.password
        ? p.protect.mismatch
        : null;
  const protectReady = protect.password.length >= 4 && protect.confirm === protect.password;
  const canApply =
    ['compress', 'watermark', 'numbers', 'metadata', 'sign', 'redact', 'fill'].includes(tool) ||
    (tool === 'ocr' && ocr.output === 'searchable');

  const actionButtons = (primary, { disabled = false, label = p.actions.download } = {}) => (
    <div className="tool-actions">
      <button type="button" className="contact-btn" onClick={primary} disabled={Boolean(busy) || disabled}>
        <TbDownload aria-hidden="true" /> {busy ?? label}
      </button>
      {canApply && (
        <button type="button" className="social-btn" onClick={applyTool} disabled={Boolean(busy) || disabled}>
          <TbArrowBackUp aria-hidden="true" style={{ transform: 'scaleX(-1)' }} /> {p.actions.apply}
        </button>
      )}
    </div>
  );

  function toolOptions() {
    switch (tool) {
      case 'organize':
        return (
          <>
            <p className="field-hint">{p.organize.intro}</p>
            <div className="field">
              <label htmlFor="pdf-name">{p.organize.filename}</label>
              <input id="pdf-name" value={fileName} placeholder={base} onChange={(e) => setFileName(e.target.value)} autoComplete="off" />
            </div>
            {actionButtons(downloadPdf)}
          </>
        );
      case 'split':
        return (
          <>
            <div className="segmented" role="radiogroup" aria-label={p.split.mode}>
              {['ranges', 'every', 'selected'].map((mode) => (
                <label key={mode} className={split.mode === mode ? 'active' : ''}>
                  <input
                    type="radio"
                    name="pdf-split"
                    value={mode}
                    checked={split.mode === mode}
                    onChange={() => setSplit((current) => ({ ...current, mode }))}
                    className="visually-hidden"
                  />
                  {p.split[mode]}
                </label>
              ))}
            </div>
            {split.mode === 'ranges' && (
              <div className="field">
                <label htmlFor="pdf-ranges">{p.split.rangesLabel}</label>
                <input
                  id="pdf-ranges"
                  autoComplete="off"
                  value={split.ranges}
                  placeholder={`1-${Math.max(1, Math.ceil(pages.length / 2))}, ${Math.ceil(pages.length / 2) + 1}-`}
                  onChange={(e) => setSplit((current) => ({ ...current, ranges: e.target.value }))}
                />
                <small className="field-hint">{p.split.rangesHint}</small>
              </div>
            )}
            {split.mode === 'every' && (
              <div className="field">
                <label htmlFor="pdf-every">{p.split.everyLabel}</label>
                <input
                  id="pdf-every"
                  type="number"
                  min={1}
                  max={Math.max(1, pages.length)}
                  value={split.every}
                  onChange={(e) => setSplit((current) => ({ ...current, every: Number(e.target.value) }))}
                />
              </div>
            )}
            {split.mode === 'selected' && (
              <p className="field-hint">
                {selectedPages.length ? fill(p.split.selectedHint, { n: selectedPages.length }) : p.split.noneSelected}
              </p>
            )}
            {groups ? (
              <p className="field-hint">{fill(p.split.result, { n: groups.length })}</p>
            ) : (
              split.mode === 'ranges' &&
              split.ranges.trim() && (
                <p className="form-status form-status--error">{fill(p.split.invalidRanges, { total: pages.length })}</p>
              )
            )}
            {actionButtons(downloadSplit, {
              disabled: !groups,
              label: groups && groups.length > 1 ? p.actions.downloadZip : p.actions.download,
            })}
          </>
        );
      case 'compress':
        return (
          <>
            <div className="choice-list" role="radiogroup" aria-label={p.compress.level}>
              {['lossless', 'strong', 'extreme'].map((level) => (
                <label key={level} className={`choice${compress.level === level ? ' active' : ''}`}>
                  <input
                    type="radio"
                    name="pdf-compress"
                    value={level}
                    checked={compress.level === level}
                    onChange={() => setCompress({ level })}
                  />
                  <span>
                    <strong>{p.compress[level]}</strong>
                    <small>{p.compress[`${level}Hint`]}</small>
                  </span>
                </label>
              ))}
            </div>
            {actionButtons(downloadPdf)}
          </>
        );
      case 'watermark':
        return (
          <>
            <div className="field">
              <label htmlFor="pdf-wm-text">{p.watermark.text}</label>
              <input id="pdf-wm-text" value={watermark.text} onChange={(e) => setWm('text')(e.target.value)} autoComplete="off" />
            </div>
            <RangeField label={p.watermark.size} value={watermark.size} min={8} max={140} unit=" pt" onChange={setWm('size')} />
            <RangeField label={p.watermark.opacity} value={watermark.opacity} min={5} max={100} unit="%" onChange={setWm('opacity')} />
            <RangeField label={p.watermark.angle} value={watermark.angle} min={-90} max={90} unit="°" onChange={setWm('angle')} />
            <div className="field-row field-row--tight">
              <div className="field">
                <label htmlFor="pdf-wm-pos">{p.watermark.position}</label>
                <select id="pdf-wm-pos" value={watermark.position} onChange={(e) => setWm('position')(e.target.value)}>
                  {['center', 'top', 'bottom', 'tile'].map((pos) => (
                    <option key={pos} value={pos}>
                      {p.watermark[pos]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="pdf-wm-pages">{p.watermark.pages}</label>
                <select id="pdf-wm-pages" value={watermark.scope} onChange={(e) => setWm('scope')(e.target.value)}>
                  <option value="all">{p.watermark.all}</option>
                  <option value="selected" disabled={!selected.size}>
                    {fill(p.watermark.selectedPages, { n: selected.size })}
                  </option>
                </select>
              </div>
              <div className="field field--inline">
                <label htmlFor="pdf-wm-color">{p.watermark.color}</label>
                <input id="pdf-wm-color" type="color" value={watermark.color} onChange={(e) => setWm('color')(e.target.value)} />
              </div>
            </div>
            {actionButtons(downloadPdf, { disabled: !watermark.text.trim() })}
          </>
        );
      case 'numbers':
        return (
          <>
            <div className="field-row field-row--tight">
              <div className="field">
                <label htmlFor="pdf-nb-pos">{p.numbers.position}</label>
                <select id="pdf-nb-pos" value={numbers.position} onChange={(e) => setNb('position')(e.target.value)}>
                  {Object.entries(p.numbers.positions).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="pdf-nb-format">{p.numbers.format}</label>
                <select
                  id="pdf-nb-format"
                  value={numbers.format}
                  onChange={(e) => setNb('format')(e.target.value === 'custom' ? 'custom' : Number(e.target.value))}
                >
                  {p.numbers.formats.map((format, i) => (
                    <option key={format} value={i}>
                      {fill(format, { n: 1, total: pages.length })}
                    </option>
                  ))}
                  <option value="custom">{p.numbers.custom}</option>
                </select>
              </div>
              {numbers.format === 'custom' && (
                <div className="field">
                  <label htmlFor="pdf-nb-custom">{p.numbers.customLabel}</label>
                  <input id="pdf-nb-custom" value={numbers.custom} onChange={(e) => setNb('custom')(e.target.value)} autoComplete="off" />
                  <small className="field-hint">{p.numbers.customHint}</small>
                </div>
              )}
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="pdf-nb-start">{p.numbers.start}</label>
                <input id="pdf-nb-start" type="number" value={numbers.start} onChange={(e) => setNb('start')(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="pdf-nb-from">{p.numbers.from}</label>
                <input
                  id="pdf-nb-from"
                  type="number"
                  min={1}
                  max={Math.max(1, pages.length)}
                  value={numbers.from}
                  onChange={(e) => setNb('from')(e.target.value)}
                />
              </div>
            </div>
            <small className="field-hint">{p.numbers.fromHint}</small>
            <RangeField label={p.numbers.size} value={numbers.size} min={6} max={36} unit=" pt" onChange={setNb('size')} />
            <RangeField label={p.numbers.margin} value={numbers.margin} min={8} max={72} unit=" pt" onChange={setNb('margin')} />
            <div className="field field--inline">
              <label htmlFor="pdf-nb-color">{p.numbers.color}</label>
              <input id="pdf-nb-color" type="color" value={numbers.color} onChange={(e) => setNb('color')(e.target.value)} />
            </div>
            {actionButtons(downloadPdf)}
          </>
        );
      case 'protect':
        return (
          <>
            <p className="field-hint">{p.protect.intro}</p>
            <div className="field">
              <label htmlFor="pdf-pw">{p.protect.password}</label>
              <input
                id="pdf-pw"
                type="password"
                autoComplete="new-password"
                value={protect.password}
                onChange={(e) => setProtect((current) => ({ ...current, password: e.target.value }))}
              />
            </div>
            <div className="field">
              <label htmlFor="pdf-pw2">{p.protect.confirm}</label>
              <input
                id="pdf-pw2"
                type="password"
                autoComplete="new-password"
                value={protect.confirm}
                onChange={(e) => setProtect((current) => ({ ...current, confirm: e.target.value }))}
              />
            </div>
            {protectError && <p className="form-status form-status--error">{protectError}</p>}
            <fieldset className="check-group">
              <legend>{p.protect.permissions}</legend>
              {['printing', 'copying', 'modifying'].map((key) => (
                <label key={key} className="check-field">
                  <input
                    type="checkbox"
                    checked={protect[key]}
                    onChange={(e) => setProtect((current) => ({ ...current, [key]: e.target.checked }))}
                  />
                  {p.protect[key]}
                </label>
              ))}
            </fieldset>
            <p className="field-hint">{p.protect.warning}</p>
            {actionButtons(downloadPdf, { disabled: !protectReady })}
          </>
        );
      case 'unlock':
        return (
          <>
            <p className="field-hint">{p.unlock.intro}</p>
            {lockedSources.length > 0 ? (
              <p className="form-status form-status--error">{fill(p.unlock.locked, { n: lockedSources.length })}</p>
            ) : (
              !visibleSources.some((source) => source.password != null) && <p className="field-hint">{p.unlock.none}</p>
            )}
            {actionButtons(downloadPdf)}
          </>
        );
      case 'images':
        return (
          <>
            <div className="field-row field-row--tight">
              <div className="field">
                <label htmlFor="pdf-img-format">{p.images.format}</label>
                <select
                  id="pdf-img-format"
                  value={images.format}
                  onChange={(e) => setImages((current) => ({ ...current, format: e.target.value }))}
                >
                  <option value="jpeg">JPG</option>
                  <option value="png">PNG</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="pdf-img-dpi">{p.images.dpi}</label>
                <select
                  id="pdf-img-dpi"
                  value={images.dpi}
                  onChange={(e) => setImages((current) => ({ ...current, dpi: Number(e.target.value) }))}
                >
                  {[72, 150, 300].map((dpi) => (
                    <option key={dpi} value={dpi}>
                      {dpi} DPI
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="pdf-img-pages">{p.images.pages}</label>
                <select
                  id="pdf-img-pages"
                  value={images.scope}
                  onChange={(e) => setImages((current) => ({ ...current, scope: e.target.value }))}
                >
                  <option value="all">{fill(p.images.all, { n: pages.length })}</option>
                  <option value="selected" disabled={!selected.size}>
                    {fill(p.images.selectedPages, { n: selected.size })}
                  </option>
                </select>
              </div>
            </div>
            {actionButtons(downloadImages, { label: p.actions.downloadImages })}
          </>
        );
      case 'metadata':
        return (
          <>
            <p className="field-hint">{p.metadata.intro}</p>
            {['title', 'author', 'subject', 'keywords'].map((key) => (
              <div key={key} className="field">
                <label htmlFor={`pdf-meta-${key}`}>{p.metadata[key]}</label>
                <input
                  id={`pdf-meta-${key}`}
                  autoComplete="off"
                  value={metadata[key]}
                  onChange={(e) => setMetadata((current) => ({ ...current, [key]: e.target.value }))}
                />
                {key === 'keywords' && <small className="field-hint">{p.metadata.keywordsHint}</small>}
              </div>
            ))}
            {actionButtons(downloadPdf)}
          </>
        );
      case 'sign': {
        const placed = stamps.filter((stamp) => pages.some((page) => page.key === stamp.pageKey)).length;
        return (
          <>
            <div className="segmented" role="radiogroup" aria-label={p.sign.method}>
              {['draw', 'type', 'upload'].map((mode) => (
                <label key={mode} className={sign.mode === mode ? 'active' : ''}>
                  <input
                    type="radio"
                    name="pdf-sign-mode"
                    value={mode}
                    checked={sign.mode === mode}
                    onChange={() => {
                      setSign((current) => ({ ...current, mode }));
                      setSignature(null);
                      setPadSignal((n) => n + 1);
                    }}
                    className="visually-hidden"
                  />
                  {p.sign[mode]}
                </label>
              ))}
            </div>
            {sign.mode === 'draw' && (
              <>
                <SignaturePad
                  color={sign.color}
                  width={sign.pen}
                  clearSignal={padSignal}
                  label={p.sign.padLabel}
                  onChange={(canvas, hasInk) => applySignatureCanvas(hasInk ? trimCanvas(canvas) : null)}
                />
                <div className="sign-row">
                  <button type="button" className="text-btn" onClick={() => setPadSignal((n) => n + 1)}>
                    <TbEraser aria-hidden="true" /> {p.sign.clear}
                  </button>
                  <RangeField
                    label={p.sign.pen}
                    value={sign.pen}
                    min={2}
                    max={14}
                    onChange={(pen) => setSign((current) => ({ ...current, pen }))}
                  />
                </div>
              </>
            )}
            {sign.mode === 'type' && (
              <div className="field">
                <label htmlFor="pdf-sign-name">{p.sign.name}</label>
                <input
                  id="pdf-sign-name"
                  autoComplete="name"
                  value={sign.typed}
                  placeholder={p.sign.namePlaceholder}
                  onChange={(e) => setSign((current) => ({ ...current, typed: e.target.value }))}
                />
              </div>
            )}
            {sign.mode === 'upload' && (
              <>
                <label className="social-btn qr-logo-btn">
                  <TbSignature aria-hidden="true" /> {p.sign.uploadButton}
                  <input
                    type="file"
                    accept={IMAGE_ACCEPT}
                    className="visually-hidden"
                    onChange={(event) => {
                      signatureUpload.accept(event.target.files);
                      event.target.value = '';
                    }}
                  />
                </label>
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={sign.removeBackground}
                    onChange={async (e) => {
                      const removeBackground = e.target.checked;
                      setSign((current) => ({ ...current, removeBackground }));
                      if (signatureFileRef.current) {
                        applySignatureCanvas(await uploadedSignature(signatureFileRef.current, removeBackground));
                      }
                    }}
                  />
                  {p.sign.removeBackground}
                </label>
              </>
            )}
            {sign.mode !== 'upload' && (
              <div className="field field--inline">
                <label htmlFor="pdf-sign-color">{p.sign.color}</label>
                <input
                  id="pdf-sign-color"
                  type="color"
                  value={sign.color}
                  onChange={(e) => setSign((current) => ({ ...current, color: e.target.value }))}
                />
              </div>
            )}
            {signature && (
              <div className="sign-preview">
                <img src={signature.url} alt={p.sign.preview} />
              </div>
            )}
            <button type="button" className="social-btn" onClick={placeSignature} disabled={!signature || !stagePage}>
              <TbSignature aria-hidden="true" /> {p.sign.place}
            </button>
            <p className="field-hint">{placed ? fill(p.sign.placed, { n: placed }) : p.sign.hint}</p>
            {actionButtons(downloadPdf, { disabled: !placed })}
          </>
        );
      }
      case 'redact': {
        const marked = redactions.filter((box) => pages.some((page) => page.key === box.pageKey)).length;
        return (
          <>
            <p className="field-hint">{p.redact.intro}</p>
            <form
              className="redact-search"
              onSubmit={(event) => {
                event.preventDefault();
                findAndMark({ query: redact.query, caseSensitive: redact.caseSensitive, wholeWord: redact.wholeWord });
              }}
            >
              <div className="field">
                <label htmlFor="pdf-redact-query">{p.redact.search}</label>
                <div className="input-with-button">
                  <input
                    id="pdf-redact-query"
                    autoComplete="off"
                    value={redact.query}
                    placeholder={p.redact.searchPlaceholder}
                    onChange={(e) => setRedact((current) => ({ ...current, query: e.target.value }))}
                  />
                  <button type="submit" className="icon-btn" title={p.redact.find} disabled={!redact.query.trim()}>
                    <TbSearch aria-hidden="true" />
                    <span className="visually-hidden">{p.redact.find}</span>
                  </button>
                </div>
              </div>
              <div className="qr-color-row">
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={redact.wholeWord}
                    onChange={(e) => setRedact((current) => ({ ...current, wholeWord: e.target.checked }))}
                  />
                  {p.redact.wholeWord}
                </label>
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={redact.caseSensitive}
                    onChange={(e) => setRedact((current) => ({ ...current, caseSensitive: e.target.checked }))}
                  />
                  {p.redact.caseSensitive}
                </label>
              </div>
            </form>
            <div className="field">
              <span className="field-label">{p.redact.patterns}</span>
              <div className="redact-patterns">
                {REDACT_PATTERNS.map((pattern) => (
                  <button key={pattern} type="button" className="preset-btn" onClick={() => findAndMark({ pattern })}>
                    {p.redact.patternNames[pattern]}
                  </button>
                ))}
              </div>
              <small className="field-hint">{p.redact.patternsHint}</small>
            </div>
            <p className="field-hint">{marked ? fill(p.redact.marked, { n: marked }) : p.redact.drawHint}</p>
            {marked > 0 && (
              <button type="button" className="text-btn" onClick={() => setRedactions([])}>
                <TbEraser aria-hidden="true" /> {p.redact.clear}
              </button>
            )}
            <div className="field-row field-row--tight">
              <div className="field">
                <label htmlFor="pdf-redact-color">{p.redact.color}</label>
                <select
                  id="pdf-redact-color"
                  value={redact.color}
                  onChange={(e) => setRedact((current) => ({ ...current, color: e.target.value }))}
                >
                  <option value="#000000">{p.redact.black}</option>
                  <option value="#ffffff">{p.redact.white}</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="pdf-redact-dpi">{p.redact.quality}</label>
                <select
                  id="pdf-redact-dpi"
                  value={redact.dpi}
                  onChange={(e) => setRedact((current) => ({ ...current, dpi: Number(e.target.value) }))}
                >
                  {[150, 200, 300].map((dpi) => (
                    <option key={dpi} value={dpi}>
                      {dpi} DPI
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="field-hint">{p.redact.how}</p>
            {actionButtons(downloadPdf, { disabled: !marked })}
          </>
        );
      }
      case 'fill': {
        const loadingForms = Object.values(forms).includes('loading');
        const typed = textBoxes.filter((box) => box.text.trim() && pages.some((page) => page.key === box.pageKey)).length;
        return (
          <>
            <p className="field-hint">
              {loadingForms ? p.fill.reading : fieldCount ? fill(p.fill.fields, { n: fieldCount }) : p.fill.noFields}
            </p>
            <button
              type="button"
              className={`social-btn${addText ? ' social-btn--active' : ''}`}
              aria-pressed={addText}
              onClick={() => setAddText((on) => !on)}
            >
              <TbTextPlus aria-hidden="true" /> {addText ? p.fill.clickToPlace : p.fill.addText}
            </button>
            <RangeField
              label={p.fill.size}
              value={textStyle.size}
              min={6}
              max={36}
              unit=" pt"
              onChange={(size) => setTextStyle((current) => ({ ...current, size }))}
            />
            <div className="field field--inline">
              <label htmlFor="pdf-fill-color">{p.fill.color}</label>
              <input
                id="pdf-fill-color"
                type="color"
                value={textStyle.color}
                onChange={(e) => setTextStyle((current) => ({ ...current, color: e.target.value }))}
              />
            </div>
            <p className="field-hint">{p.fill.hint}</p>
            {actionButtons(downloadPdf, { disabled: !typed && !Object.keys(fieldValues).length })}
          </>
        );
      }
      case 'ocr':
        return (
          <>
            <p className="field-hint">{p.ocr.intro}</p>
            <div className="field">
              <label htmlFor="pdf-ocr-lang">{p.ocr.language}</label>
              <select
                id="pdf-ocr-lang"
                value={ocr.languages}
                onChange={(e) => setOcr((current) => ({ ...current, languages: e.target.value }))}
              >
                {OCR_LANGUAGES.map((value) => (
                  <option key={value} value={value}>
                    {p.ocr.languages[value]}
                  </option>
                ))}
              </select>
            </div>
            <div className="choice-list" role="radiogroup" aria-label={p.ocr.output}>
              {['searchable', 'text'].map((output) => (
                <label key={output} className={`choice${ocr.output === output ? ' active' : ''}`}>
                  <input
                    type="radio"
                    name="pdf-ocr-output"
                    value={output}
                    checked={ocr.output === output}
                    onChange={() => setOcr((current) => ({ ...current, output }))}
                  />
                  <span>
                    <strong>{p.ocr[output]}</strong>
                    <small>{p.ocr[`${output}Hint`]}</small>
                  </span>
                </label>
              ))}
            </div>
            <label className="check-field">
              <input
                type="checkbox"
                checked={ocr.skipText}
                onChange={(e) => setOcr((current) => ({ ...current, skipText: e.target.checked }))}
              />
              {p.ocr.skipText}
            </label>
            <p className="field-hint">{p.ocr.firstRun}</p>
            {ocr.output === 'searchable'
              ? actionButtons(downloadPdf)
              : actionButtons(downloadOcrText, { label: p.ocr.downloadText })}
            {ocr.output === 'text' && ocrText && (
              <div className="field">
                <label htmlFor="pdf-ocr-result">{p.ocr.result}</label>
                <textarea id="pdf-ocr-result" rows={8} readOnly value={ocrText} />
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => navigator.clipboard?.writeText(ocrText).then(() => setStatus({ ok: p.ocr.copied }))}
                >
                  <TbCopy aria-hidden="true" /> {p.ocr.copy}
                </button>
              </div>
            )}
          </>
        );
      case 'word':
        return (
          <>
            <div className="choice-list" role="radiogroup" aria-label={p.word.mode}>
              {['text', 'image'].map((mode) => (
                <label key={mode} className={`choice${word.mode === mode ? ' active' : ''}`}>
                  <input
                    type="radio"
                    name="pdf-word-mode"
                    value={mode}
                    checked={word.mode === mode}
                    onChange={() => setWord((current) => ({ ...current, mode }))}
                  />
                  <span>
                    <strong>{p.word[mode]}</strong>
                    <small>{p.word[`${mode}Hint`]}</small>
                  </span>
                </label>
              ))}
            </div>
            {word.mode === 'text' && (
              <>
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={word.ocr}
                    onChange={(e) => setWord((current) => ({ ...current, ocr: e.target.checked }))}
                  />
                  {p.word.ocr}
                </label>
                {word.ocr && (
                  <div className="field">
                    <label htmlFor="pdf-word-lang">{p.ocr.language}</label>
                    <select
                      id="pdf-word-lang"
                      value={word.languages}
                      onChange={(e) => setWord((current) => ({ ...current, languages: e.target.value }))}
                    >
                      {OCR_LANGUAGES.map((value) => (
                        <option key={value} value={value}>
                          {p.ocr.languages[value]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <p className="field-hint">{p.word.limits}</p>
              </>
            )}
            {actionButtons(downloadWord, { label: p.word.download })}
          </>
        );
      default:
        return null;
    }
  }

  const hasWorkspace = visibleSources.length > 0;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={p.lead} />

      {!hasWorkspace && (
        <FileDrop
          onFiles={addFiles}
          accept={ACCEPT}
          multiple
          title={p.drop.title}
          hint={p.drop.hint}
          formats={p.drop.formats}
          busyLabel={loading ? p.drop.loading : undefined}
          error={fileErrors.join(' ') || undefined}
        />
      )}

      {hasWorkspace && (
        <div className="bgr-workspace pdf-workspace">
          <div className="pdf-main">
            <ul className="pdf-files" aria-label={p.files.heading}>
              {visibleSources.map((source) => (
                <li key={source.id} className="pdf-file" style={{ '--file-color': source.color }}>
                  <span className="pdf-file__dot" aria-hidden="true" />
                  <span className="pdf-file__name" title={source.name}>
                    {source.name}
                  </span>
                  <span className="pdf-file__meta">
                    {source.locked ? (
                      <>
                        <TbLock aria-hidden="true" /> {p.files.locked}
                      </>
                    ) : source.pageCount === 1 ? (
                      p.files.page
                    ) : (
                      fill(p.files.pages, { n: source.pageCount })
                    )}
                  </span>
                  {source.locked && (
                    <form
                      className="pdf-file__unlock"
                      onSubmit={(event) => {
                        event.preventDefault();
                        unlockSource(source);
                      }}
                    >
                      <label className="visually-hidden" htmlFor={`pw-${source.id}`}>
                        {p.files.password}
                      </label>
                      <input
                        id={`pw-${source.id}`}
                        type="password"
                        autoComplete="off"
                        placeholder={p.files.password}
                        value={passwords[source.id]?.value ?? ''}
                        aria-invalid={passwords[source.id]?.wrong || undefined}
                        onChange={(e) => setPasswords((current) => ({ ...current, [source.id]: { value: e.target.value } }))}
                      />
                      <button type="submit" className="pdf-file__unlock-btn">
                        <TbKey aria-hidden="true" /> {p.files.unlock}
                      </button>
                      {passwords[source.id]?.wrong && (
                        <span className="pdf-file__error" role="alert">
                          {p.files.wrongPassword}
                        </span>
                      )}
                    </form>
                  )}
                  <button
                    type="button"
                    className="pdf-file__remove"
                    onClick={() => removeSource(source.id)}
                    title={fill(p.files.remove, { name: source.name })}
                  >
                    <TbX aria-hidden="true" />
                    <span className="visually-hidden">{fill(p.files.remove, { name: source.name })}</span>
                  </button>
                </li>
              ))}
            </ul>

            {STAGE_TOOLS.includes(tool) ? (
              <div className="sign-area">
                <div className="scan-toolbar">
                  <span className="scan-toolbar__label">
                    {signPage && fill(p.sign.pageOf, { n: Math.min(signIndex, pages.length - 1) + 1, total: pages.length })}
                  </span>
                  <div className="scan-toolbar__actions">
                    <IconButton
                      label={p.sign.prev}
                      icon={TbChevronLeft}
                      disabled={signIndex <= 0}
                      onClick={() => setSignIndex((i) => Math.max(0, Math.min(i, pages.length - 1) - 1))}
                    />
                    <IconButton
                      label={p.sign.next}
                      icon={TbChevronRight}
                      disabled={signIndex >= pages.length - 1}
                      onClick={() => setSignIndex((i) => Math.min(pages.length - 1, i + 1))}
                    />
                  </div>
                </div>
                {signPage && tool === 'redact' && (
                  <RedactStage
                    pageUrl={stagePage?.key === signPage.key && stagePage.rotation === signPage.rotation ? stagePage.url : null}
                    aspect={stagePage?.key === signPage.key ? stagePage.aspect : 0.707}
                    boxes={redactions.filter((box) => box.pageKey === signPage.key)}
                    color={redact.color}
                    onAdd={(rect) => setRedactions((current) => [...current, { id: newId('r'), pageKey: signPage.key, ...rect }])}
                    onChange={(id, patch) =>
                      setRedactions((current) => current.map((box) => (box.id === id ? { ...box, ...patch } : box)))
                    }
                    onRemove={(id) => setRedactions((current) => current.filter((box) => box.id !== id))}
                    labels={p.redact.stage}
                  />
                )}
                {signPage && tool === 'fill' && (
                  <FillStage
                    pageUrl={stagePage?.key === signPage.key && stagePage.rotation === signPage.rotation ? stagePage.url : null}
                    aspect={stagePage?.key === signPage.key ? stagePage.aspect : 0.707}
                    widthPt={stagePage?.widthPt ?? A4_PT[0]}
                    widgets={stageWidgets}
                    values={valuesFor(signPage.sourceId)}
                    onValue={(name, value) =>
                      setFieldValues((current) => ({
                        ...current,
                        [signPage.sourceId]: { ...current[signPage.sourceId], [name]: value },
                      }))
                    }
                    texts={textBoxes.filter((box) => box.pageKey === signPage.key)}
                    addMode={addText}
                    onAddText={(point) => {
                      setTextBoxes((current) => [
                        ...current,
                        { id: newId('t'), pageKey: signPage.key, ...point, text: '', ...textStyle },
                      ]);
                      setAddText(false);
                    }}
                    onTextChange={(id, patch) =>
                      setTextBoxes((current) => current.map((box) => (box.id === id ? { ...box, ...patch } : box)))
                    }
                    onTextRemove={(id) => setTextBoxes((current) => current.filter((box) => box.id !== id))}
                    labels={p.fill.stage}
                  />
                )}
                {signPage && tool === 'sign' && (
                  <SignStage
                    pageUrl={stagePage?.key === signPage.key && stagePage.rotation === signPage.rotation ? stagePage.url : null}
                    aspect={stagePage?.key === signPage.key ? stagePage.aspect : 0.707}
                    stamps={stamps.filter((stamp) => stamp.pageKey === signPage.key)}
                    onMove={(id, rect) =>
                      setStamps((current) => current.map((stamp) => (stamp.id === id ? { ...stamp, ...rect } : stamp)))
                    }
                    onRemove={(id) => setStamps((current) => current.filter((stamp) => stamp.id !== id))}
                    labels={p.sign.stage}
                  />
                )}
              </div>
            ) : (
              <>
              <div className="pdf-toolbar" role="toolbar" aria-label={p.toolbar.add}>
                <label className="social-btn pdf-toolbar__add" aria-busy={loading}>
                  <TbFilePlus aria-hidden="true" /> {loading ? p.drop.loading : p.toolbar.add}
                  <input
                    type="file"
                    accept={ACCEPT}
                    multiple
                    disabled={loading}
                    className="visually-hidden"
                    onChange={(event) => {
                      addFiles([...event.target.files]);
                      event.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="icon-btn"
                  title={selected.size === pages.length && pages.length ? p.toolbar.selectNone : p.toolbar.selectAll}
                  onClick={() =>
                    setSelected(selected.size === pages.length ? new Set() : new Set(pages.map((page) => page.key)))
                  }
                >
                  <TbSelectAll aria-hidden="true" />
                  <span className="visually-hidden">
                    {selected.size === pages.length && pages.length ? p.toolbar.selectNone : p.toolbar.selectAll}
                  </span>
                </button>
                <IconButton label={p.toolbar.rotateLeft} icon={TbRotate2} disabled={!selected.size} onClick={() => rotate(selectedKeys(), -90)} />
                <IconButton label={p.toolbar.rotateRight} icon={TbRotateClockwise2} disabled={!selected.size} onClick={() => rotate(selectedKeys(), 90)} />
                <IconButton label={p.toolbar.moveLeft} icon={TbArrowLeft} disabled={!selected.size} onClick={() => move(-1)} />
                <IconButton label={p.toolbar.moveRight} icon={TbArrowRight} disabled={!selected.size} onClick={() => move(1)} />
                <IconButton label={p.toolbar.duplicate} icon={TbCopy} disabled={!selected.size} onClick={() => duplicate(selectedKeys())} />
                <IconButton label={p.toolbar.remove} icon={TbTrash} disabled={!selected.size} onClick={() => remove(selectedKeys())} danger />
                <button type="button" className="icon-btn" title={p.toolbar.blank} onClick={insertBlank}>
                  <TbSquarePlus aria-hidden="true" />
                  <span className="visually-hidden">{p.toolbar.blank}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={p.toolbar.undo}
                  disabled={!canUndo}
                  onClick={undo}
                >
                  <TbArrowBackUp aria-hidden="true" />
                  <span className="visually-hidden">{p.toolbar.undo}</span>
                </button>
                {selected.size > 0 && (
                  <span className="pdf-toolbar__count">{fill(p.toolbar.selected, { n: selected.size })}</span>
                )}
              </div>
              <p className="field-hint">{p.toolbar.hint}</p>
              {fileErrors.length > 0 && (
                <p className="form-status form-status--error" role="alert">
                  {fileErrors.join(' ')}
                </p>
              )}

              <PageGrid
                pages={pages}
                sources={sources}
                thumbs={thumbs}
                selected={selected}
                onVisible={requestThumb}
                onToggle={toggle}
                onRotate={(page) => rotate([page.key], 90)}
                onRemove={(page) => remove([page.key])}
                onReorder={reorder}
                onFiles={addFiles}
                onKeyDown={onGridKey}
                t={p}
              />
              </>
            )}
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{p.tools.heading}</legend>
              <div className="pdf-tools-grid">
                {TOOL_LIST.map(({ id, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className={`pdf-tool-btn${tool === id ? ' active' : ''}`}
                    aria-pressed={tool === id}
                    onClick={() => {
                      setTool(id);
                      setStatus(null);
                    }}
                  >
                    <Icon aria-hidden="true" />
                    <span>{p.tools[id]}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{p.tools[tool]}</legend>
              {toolOptions()}
              {canApply && <p className="field-hint">{p.actions.applyHint}</p>}
              {status?.ok && (
                <p className="form-status form-status--ok-inline" role="status">
                  {status.ok}
                </p>
              )}
              {status?.error && (
                <p className="form-status form-status--error" role="alert">
                  {status.error}
                </p>
              )}
            </fieldset>
          </div>
        </div>
      )}

      <p className="tool-feedback">
        <Link to={`${to('/feedback')}?tool=${TOOL.id}`} className="link-normal">
          {t.tool.feedbackLink}
        </Link>
      </p>
      <p className="tool-credits">
        {t.tool.credits}{' '}
        <a href="https://github.com/mozilla/pdf.js" target="_blank" rel="noreferrer">
          PDF.js
        </a>{' '}
        (Apache-2.0) ·{' '}
        <a href="https://github.com/cantoo-scribe/pdf-lib" target="_blank" rel="noreferrer">
          pdf-lib
        </a>{' '}
        (MIT) ·{' '}
        <a href="https://github.com/IBM/plex" target="_blank" rel="noreferrer">
          IBM Plex Sans
        </a>{' '}
        (OFL-1.1) ·{' '}
        <a href="https://github.com/strukturag/libheif" target="_blank" rel="noreferrer">
          libheif
        </a>{' '}
        via{' '}
        <a href="https://github.com/hoppergee/heic-to" target="_blank" rel="noreferrer">
          heic-to
        </a>{' '}
        (LGPL-3.0)
      </p>

      <section className="tool-info" aria-labelledby="how-heading">
        <h2 id="how-heading" className="section-heading">
          {t.tool.howHeading}
        </h2>
        <ol className="how-steps">
          {p.how.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <RelatedTools id={TOOL.id} placement="inline" />

      <section className="tool-info" aria-labelledby="faq-heading">
        <h2 id="faq-heading" className="section-heading">
          {t.tool.faqHeading}
        </h2>
        <div className="faq">
          {p.faq.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>
    </section>
  );
}
