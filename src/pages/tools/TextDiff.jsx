import { Fragment, useDeferredValue, useMemo, useState } from 'react';
import { createTwoFilesPatch, diffChars, diffLines, diffWords, diffWordsWithSpace } from 'diff';
import { TbArrowsLeftRight, TbDownload } from 'react-icons/tb';
import TextEditor from '../../components/tool/TextEditor';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveText } from '../../tools/files';

const TOOL = tools.find((tool) => tool.id === 'text-diff');
/** Unchanged lines kept around each change when unchanged lines are hidden. */
const CONTEXT = 3;
/** Give up on a diff that takes longer than this (ms), rather than freezing the page. */
const TIMEOUT = 4000;

const splitLines = (value) => {
  const lines = value.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

/** Pairs removed/added line blocks into side-by-side rows with line numbers. */
function lineRows(parts) {
  const rows = [];
  let ln = 1;
  let rn = 1;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const lines = splitLines(part.value);
    if (!part.added && !part.removed) {
      for (const line of lines) rows.push({ type: 'same', left: line, right: line, ln: ln++, rn: rn++ });
    } else if (part.removed && parts[i + 1]?.added) {
      const added = splitLines(parts[i + 1].value);
      for (let j = 0; j < Math.max(lines.length, added.length); j++) {
        const left = lines[j];
        const right = added[j];
        rows.push({
          type: left != null && right != null ? 'change' : left != null ? 'del' : 'add',
          left,
          right,
          ln: left != null ? ln++ : null,
          rn: right != null ? rn++ : null,
        });
      }
      i++;
    } else if (part.removed) {
      for (const line of lines) rows.push({ type: 'del', left: line, ln: ln++ });
    } else {
      for (const line of lines) rows.push({ type: 'add', right: line, rn: rn++ });
    }
  }
  return rows;
}

/** Changed words inside a changed line. */
function Inline({ left, right, side }) {
  const parts = diffWordsWithSpace(left, right);
  return parts.map((p, i) => {
    if (side === 'left' && p.added) return null;
    if (side === 'right' && p.removed) return null;
    const mark = p.added || p.removed;
    return mark ? (
      <mark key={i} className={p.added ? 'diff-ins' : 'diff-del'}>
        {p.value}
      </mark>
    ) : (
      <Fragment key={i}>{p.value}</Fragment>
    );
  });
}

function Cell({ row, side }) {
  const text = side === 'left' ? row.left : row.right;
  if (text == null) return <td className="diff-empty" colSpan={2} />;
  const kind = row.type === 'same' ? '' : side === 'left' ? 'diff-row--del' : 'diff-row--add';
  return (
    <>
      <td className={`diff-num ${kind}`}>{side === 'left' ? row.ln : row.rn}</td>
      <td className={`diff-code ${kind}`}>
        {row.type === 'change' ? <Inline left={row.left} right={row.right} side={side} /> : text || '\u00a0'}
      </td>
    </>
  );
}

export default function TextDiff() {
  const { locale, t } = useI18n();
  const s = t.textDiff;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [original, setOriginal] = useState('');
  const [changed, setChanged] = useState('');
  const [options, setOptions] = useState({ mode: 'lines', view: 'split', ignoreCase: false, ignoreWhitespace: false, hideSame: false });
  const a = useDeferredValue(original);
  const b = useDeferredValue(changed);
  const set = (key) => (value) => setOptions((o) => ({ ...o, [key]: value }));

  const result = useMemo(() => {
    if (!a && !b) return null;
    const opts = { ignoreCase: options.ignoreCase, timeout: TIMEOUT };
    if (options.mode === 'lines') {
      // Compare with a trailing newline so a missing final newline isn't a change.
      const fix = (x) => (x && !x.endsWith('\n') ? `${x}\n` : x);
      const parts = diffLines(fix(a), fix(b), { ...opts, ignoreWhitespace: options.ignoreWhitespace });
      if (!parts) return { timeout: true };
      const rows = lineRows(parts);
      return {
        rows,
        added: rows.filter((r) => r.type === 'add' || r.type === 'change').length,
        removed: rows.filter((r) => r.type === 'del' || r.type === 'change').length,
      };
    }
    const parts = options.mode === 'words' ? diffWords(a, b, opts) : diffChars(a, b, opts);
    if (!parts) return { timeout: true };
    const count = (p) => (options.mode === 'words' ? (p.value.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) : [...p.value].length);
    return {
      parts,
      added: parts.filter((p) => p.added).reduce((n, p) => n + count(p), 0),
      removed: parts.filter((p) => p.removed).reduce((n, p) => n + count(p), 0),
    };
  }, [a, b, options.mode, options.ignoreCase, options.ignoreWhitespace]);

  const identical = result && !result.timeout && result.added === 0 && result.removed === 0;

  // Which line rows to show when unchanged lines are hidden.
  const visible = useMemo(() => {
    if (!result?.rows || !options.hideSame) return null;
    const keep = new Uint8Array(result.rows.length);
    result.rows.forEach((row, i) => {
      if (row.type === 'same') return;
      for (let j = Math.max(0, i - CONTEXT); j <= Math.min(result.rows.length - 1, i + CONTEXT); j++) keep[j] = 1;
    });
    return keep;
  }, [result, options.hideSame]);

  function renderRows(render) {
    const out = [];
    let skipped = 0;
    result.rows.forEach((row, i) => {
      if (visible && !visible[i]) {
        skipped++;
        return;
      }
      if (skipped) {
        out.push(
          <tr key={`skip-${i}`} className="diff-skip">
            <td colSpan={4}>{s.hidden.replace('{n}', skipped)}</td>
          </tr>,
        );
        skipped = 0;
      }
      out.push(render(row, i));
    });
    if (skipped) {
      out.push(
        <tr key="skip-end" className="diff-skip">
          <td colSpan={4}>{s.hidden.replace('{n}', skipped)}</td>
        </tr>,
      );
    }
    return out;
  }

  const units = options.mode === 'lines' ? s.units.lines : options.mode === 'words' ? s.units.words : s.units.chars;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="diff-inputs">
        <TextEditor id="diff-a" label={s.original} value={original} onChange={setOriginal} rows={10} placeholder={s.placeholderA} />
        <button
          type="button"
          className="icon-btn diff-swap"
          title={s.swap}
          onClick={() => {
            setOriginal(changed);
            setChanged(original);
          }}
        >
          <TbArrowsLeftRight aria-hidden="true" />
          <span className="visually-hidden">{s.swap}</span>
        </button>
        <TextEditor id="diff-b" label={s.changed} value={changed} onChange={setChanged} rows={10} placeholder={s.placeholderB} />
      </div>

      <div className="panel-group diff-options">
        <div className="field">
          <span className="field-label">{s.compareBy}</span>
          <div className="segmented" role="radiogroup">
            {['lines', 'words', 'chars'].map((mode) => (
              <label key={mode} className={options.mode === mode ? 'active' : ''}>
                <input type="radio" name="diff-mode" className="visually-hidden" checked={options.mode === mode} onChange={() => set('mode')(mode)} />
                {s.modes[mode]}
              </label>
            ))}
          </div>
        </div>
        {options.mode === 'lines' && (
          <div className="field">
            <span className="field-label">{s.view}</span>
            <div className="segmented" role="radiogroup" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              {['split', 'unified'].map((view) => (
                <label key={view} className={options.view === view ? 'active' : ''}>
                  <input type="radio" name="diff-view" className="visually-hidden" checked={options.view === view} onChange={() => set('view')(view)} />
                  {s.views[view]}
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="diff-checks">
          <label className="check-field">
            <input type="checkbox" checked={options.ignoreCase} onChange={(e) => set('ignoreCase')(e.target.checked)} />
            {s.ignoreCase}
          </label>
          {options.mode === 'lines' && (
            <>
              <label className="check-field">
                <input type="checkbox" checked={options.ignoreWhitespace} onChange={(e) => set('ignoreWhitespace')(e.target.checked)} />
                {s.ignoreWhitespace}
              </label>
              <label className="check-field">
                <input type="checkbox" checked={options.hideSame} onChange={(e) => set('hideSame')(e.target.checked)} />
                {s.hideSame}
              </label>
            </>
          )}
        </div>
      </div>

      {result && (
        <div className="diff-result" aria-live="polite">
          <div className="diff-summary">
            {result.timeout ? (
              <p className="form-status form-status--error">{s.timeout}</p>
            ) : identical ? (
              <p className="qr-scan qr-scan--ok">{s.identical}</p>
            ) : (
              <p className="diff-counts">
                <span className="diff-count diff-count--add">+{result.added}</span>
                <span className="diff-count diff-count--del">−{result.removed}</span>
                <span>{units}</span>
              </p>
            )}
            {!result.timeout && !identical && (
              <button
                type="button"
                className="social-btn"
                onClick={() => saveText(createTwoFilesPatch(s.original, s.changed, original, changed), 'changes.diff', 'text/x-diff')}
              >
                <TbDownload aria-hidden="true" /> {s.patch}
              </button>
            )}
          </div>

          {!result.timeout && !identical && (
            <div className="diff-scroll">
              {result.rows ? (
                options.view === 'split' ? (
                  <table className="diff-table diff-table--split">
                    <tbody>
                      {renderRows((row, i) => (
                        <tr key={i}>
                          <Cell row={row} side="left" />
                          <Cell row={row} side="right" />
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="diff-table">
                    <tbody>
                      {renderRows((row, i) => {
                        const lines = [];
                        if (row.left != null && row.type !== 'same') lines.push(['del', row.ln, '', row.left, 'left']);
                        if (row.right != null && row.type !== 'same') lines.push(['add', '', row.rn, row.right, 'right']);
                        if (row.type === 'same') lines.push(['same', row.ln, row.rn, row.left]);
                        return lines.map(([kind, l, r, text, side], j) => (
                          <tr key={`${i}-${j}`}>
                            <td className={`diff-num diff-row--${kind}`}>{l}</td>
                            <td className={`diff-num diff-row--${kind}`}>{r}</td>
                            <td className={`diff-code diff-row--${kind}`}>
                              <span className="diff-sign" aria-hidden="true">
                                {kind === 'add' ? '+' : kind === 'del' ? '−' : ' '}
                              </span>
                              {row.type === 'change' ? <Inline left={row.left} right={row.right} side={side} /> : text || '\u00a0'}
                            </td>
                          </tr>
                        ));
                      })}
                    </tbody>
                  </table>
                )
              ) : (
                <div className="diff-inline">
                  {result.parts.map((p, i) =>
                    p.added ? (
                      <ins key={i} className="diff-ins">
                        {p.value}
                      </ins>
                    ) : p.removed ? (
                      <del key={i} className="diff-del">
                        {p.value}
                      </del>
                    ) : (
                      <Fragment key={i}>{p.value}</Fragment>
                    ),
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <ToolFooter tool={TOOL} credits="diff" how={s.how} faq={s.faq} />
    </section>
  );
}
