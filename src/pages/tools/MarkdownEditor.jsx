import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  TbBlockquote,
  TbBold,
  TbCheckbox,
  TbClipboardCopy,
  TbCode,
  TbCodeDots,
  TbDownload,
  TbFileText,
  TbHeading,
  TbItalic,
  TbLink,
  TbList,
  TbListNumbers,
  TbMinus,
  TbPhoto,
  TbStrikethrough,
  TbTable,
  TbTrash,
} from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { TEXT_ACCEPT, copyText, readTextFile, saveText } from '../../tools/files';
import { firstHeading, htmlDocument, insertBlock, prefixLines, toHtml, wrap } from '../../tools/markdown/render';

const TOOL = tools.find((tool) => tool.id === 'markdown-editor');
const KEY = 'markdown-editor.draft';
const TABLE = '| A | B | C |\n| --- | --- | --- |\n|   |   |   |';
const subscribe = () => () => {};

/** Toolbar: id, icon, and the edit it makes (text, start, end) => result. */
const ACTIONS = [
  ['bold', TbBold, (x, a, b) => wrap(x, a, b, '**', '**', 'bold')],
  ['italic', TbItalic, (x, a, b) => wrap(x, a, b, '_', '_', 'italic')],
  ['strike', TbStrikethrough, (x, a, b) => wrap(x, a, b, '~~', '~~', 'text')],
  ['heading', TbHeading, (x, a, b) => prefixLines(x, a, b, '## ')],
  ['quote', TbBlockquote, (x, a, b) => prefixLines(x, a, b, '> ')],
  ['list', TbList, (x, a, b) => prefixLines(x, a, b, '- ')],
  ['numbered', TbListNumbers, (x, a, b) => prefixLines(x, a, b, (n) => `${n}. `)],
  ['task', TbCheckbox, (x, a, b) => prefixLines(x, a, b, '- [ ] ')],
  ['code', TbCode, (x, a, b) => wrap(x, a, b, '`', '`', 'code')],
  ['codeBlock', TbCodeDots, (x, a, b) => wrap(x, a, b, '```\n', '\n```', 'code')],
  ['link', TbLink, (x, a, b) => wrap(x, a, b, '[', '](https://)', 'link text')],
  ['image', TbPhoto, (x, a, b) => wrap(x, a, b, '![', '](https://)', 'description')],
  ['table', TbTable, (x, a, b) => insertBlock(x, a, b, TABLE)],
  ['rule', TbMinus, (x, a, b) => insertBlock(x, a, b, '---')],
];

export default function MarkdownEditor() {
  const { locale, t } = useI18n();
  const s = t.markdown;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const isClient = useSyncExternalStore(subscribe, () => true, () => false);
  const [text, setText] = useState(s.sample);
  const [view, setView] = useState('write');
  const [notice, setNotice] = useState(null);
  const area = useRef(null);
  const selection = useRef(null);

  // Restores the last draft once the page is on screen.
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const saved = localStorage.getItem(KEY);
        if (saved !== null) setText(saved);
      } catch {
        // Storage can be blocked.
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!selection.current || !area.current) return;
    const { start, end } = selection.current;
    selection.current = null;
    area.current.focus();
    area.current.setSelectionRange(start, end);
  }, [text]);

  const html = useMemo(() => (isClient ? toHtml(text) : ''), [isClient, text]);
  const words = text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

  function change(value) {
    setText(value);
    try {
      localStorage.setItem(KEY, value);
    } catch {
      // Storage can be blocked; the text still works until the page closes.
    }
  }

  function apply(edit) {
    const el = area.current;
    const result = edit(text, el.selectionStart, el.selectionEnd);
    selection.current = { start: result.start, end: result.end };
    change(result.text);
  }

  function flash(message) {
    setNotice(message);
    setTimeout(() => setNotice(null), 2500);
  }

  async function open(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      flash(s.tooLarge);
      return;
    }
    change(await readTextFile(file));
  }

  const name = firstHeading(text);

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="qc">
        <div className="md-toolbar" role="toolbar" aria-label={s.toolbar}>
          {ACTIONS.map(([id, Icon, edit]) => (
            <button key={id} type="button" className="icon-btn" title={s.actions[id]} onClick={() => apply(edit)}>
              <Icon aria-hidden="true" />
              <span className="visually-hidden">{s.actions[id]}</span>
            </button>
          ))}
        </div>

        <div className="segmented scan-modes md-views" role="tablist" aria-label={s.viewLabel} style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
          {['write', 'preview'].map((id) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? 'active' : ''} onClick={() => setView(id)}>
              {s.views[id]}
            </button>
          ))}
        </div>

        <div className={`md-split md-split--${view}`}>
          <div className="field md-pane md-pane--write">
            <label htmlFor="md-text" className="visually-hidden">
              {s.label}
            </label>
            <textarea
              id="md-text"
              ref={area}
              value={text}
              spellCheck
              placeholder={s.placeholder}
              onChange={(event) => change(event.target.value)}
            />
          </div>
          <div className="md-pane md-pane--preview">
            <div className="md-preview" aria-label={s.preview} dangerouslySetInnerHTML={{ __html: html }} />
          </div>
        </div>
      </div>

      <div className="tool-actions">
        <label className="social-btn">
          <TbFileText aria-hidden="true" /> {s.open}
          <input
            type="file"
            accept={TEXT_ACCEPT}
            className="visually-hidden"
            onChange={(event) => {
              open(event.target.files[0]);
              event.target.value = '';
            }}
          />
        </label>
        <button type="button" className="social-btn" disabled={!text} onClick={async () => flash((await copyText(text)) ? s.copiedMarkdown : t.textCommon.copyFailed)}>
          <TbClipboardCopy aria-hidden="true" /> {s.copyMarkdown}
        </button>
        <button type="button" className="social-btn" disabled={!text} onClick={async () => flash((await copyText(html)) ? s.copiedHtml : t.textCommon.copyFailed)}>
          <TbClipboardCopy aria-hidden="true" /> {s.copyHtml}
        </button>
        <button type="button" className="social-btn" disabled={!text} onClick={() => saveText(text, 'document.md', 'text/markdown')}>
          <TbDownload aria-hidden="true" /> {s.downloadMarkdown}
        </button>
        <button type="button" className="social-btn" disabled={!text} onClick={() => saveText(htmlDocument(name, html), 'document.html', 'text/html')}>
          <TbDownload aria-hidden="true" /> {s.downloadHtml}
        </button>
        <button type="button" className="social-btn" disabled={!text} onClick={() => change('')}>
          <TbTrash aria-hidden="true" /> {s.clear}
        </button>
      </div>
      <small className="field-hint" role="status">
        {notice ?? s.counts.replace('{words}', words).replace('{chars}', [...text].length)}
      </small>
      <p className="field-hint">{s.privacy}</p>

      <ToolFooter tool={TOOL} credits="markdown" how={s.how} faq={s.faq} />
    </section>
  );
}
