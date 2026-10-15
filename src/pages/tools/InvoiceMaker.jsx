import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { TbDownload, TbEye, TbPlus, TbTrash, TbX } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { toBrowserImage } from '../../components/tool/browserImage';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveBlob } from '../../tools/files';
import { computeTotals } from '../../tools/invoice/totals';

const TOOL = tools.find((tool) => tool.id === 'invoice-maker');

const STORAGE_KEY = 'invoice-maker.v1';
const CURRENCIES = ['RON', 'EUR', 'USD', 'GBP'];
const VAT_RATES = [0, 5, 9, 11, 19, 21];
const today = () => new Date().toISOString().slice(0, 10);
const inDays = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

const emptyParty = { name: '', taxId: '', regNo: '', address: '', email: '', phone: '', bank: '', iban: '' };
const newItem = () => ({ id: Math.random().toString(36).slice(2), description: '', qty: 1, price: '', vat: 21 });

/**
 * What is worth keeping between visits: the seller, currency and notes. Never
 * the buyer or items. Read once per visit to the page; the server snapshot is
 * empty so the prerendered HTML matches the first client render.
 */
let cachedSaved;
function readSaved() {
  if (cachedSaved === undefined) {
    try {
      cachedSaved = localStorage.getItem(STORAGE_KEY);
    } catch {
      cachedSaved = null;
    }
  }
  return cachedSaved;
}
const subscribe = () => () => {};

function restore(saved) {
  if (!saved) return {};
  try {
    const parsed = JSON.parse(saved);
    return { seller: { ...emptyParty, ...parsed.seller }, currency: parsed.currency ?? 'RON', notes: parsed.notes ?? '', number: parsed.number ?? '1' };
  } catch {
    return {};
  }
}

function Party({ idPrefix, value, onChange, labels, bank }) {
  const field = (key, label, extra = {}) => (
    <div className="field" key={key}>
      <label htmlFor={`${idPrefix}-${key}`}>{label}</label>
      {extra.textarea ? (
        <textarea id={`${idPrefix}-${key}`} rows={2} value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value })} />
      ) : (
        <input id={`${idPrefix}-${key}`} value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value })} autoComplete="off" />
      )}
    </div>
  );
  return (
    <>
      {field('name', labels.name)}
      <div className="field-row field-row--tight">
        {field('taxId', labels.taxId)}
        {field('regNo', labels.regNo)}
      </div>
      {field('address', labels.address, { textarea: true })}
      <div className="field-row field-row--tight">
        {field('email', labels.email)}
        {field('phone', labels.phone)}
      </div>
      {bank && (
        <div className="field-row field-row--tight">
          {field('bank', labels.bank)}
          {field('iban', 'IBAN')}
        </div>
      )}
    </>
  );
}

export default function InvoiceMaker() {
  const saved = useSyncExternalStore(subscribe, readSaved, () => null);
  // Next visit reads the details saved by this one.
  useEffect(
    () => () => {
      cachedSaved = undefined;
    },
    [],
  );
  // The form starts again once, when saved details turn up after hydration.
  return <InvoiceForm key={saved === null ? 'fresh' : 'saved'} saved={saved} />;
}

function InvoiceForm({ saved }) {
  const { locale, t } = useI18n();
  const s = t.invoiceMaker;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [data, setData] = useState(() => ({
    titleKey: 'invoice',
    number: '1',
    issueDate: today(),
    dueDate: inDays(14),
    currency: 'RON',
    seller: emptyParty,
    buyer: emptyParty,
    items: [newItem()],
    notes: '',
    logo: null, // { bytes, type, url }
    ...restore(saved),
  }));
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [remember, setRemember] = useState(true);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const set = (key) => (value) => setData((current) => ({ ...current, [key]: value }));
  const totals = useMemo(() => computeTotals(data.items), [data.items]);
  const money = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), [locale]);
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }), [locale]);

  const updateItem = (id, patch) => set('items')(data.items.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  async function pickLogo(file) {
    if (!file) return;
    try {
      let bytes = new Uint8Array(await file.arrayBuffer());
      let type = file.type;
      if (type !== 'image/png' && type !== 'image/jpeg') {
        // Anything else is re-drawn as PNG, which the PDF library can embed.
        const bitmap = await createImageBitmap(await toBrowserImage(file));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext('2d').drawImage(bitmap, 0, 0);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        bytes = new Uint8Array(await blob.arrayBuffer());
        type = 'image/png';
      }
      setData((current) => ({ ...current, logo: { bytes, type, url: URL.createObjectURL(new Blob([bytes], { type })) } }));
    } catch {
      setError(s.logoError);
    }
  }

  async function build() {
    const { invoicePdf } = await import('../../tools/invoice/pdf');
    return invoicePdf({ ...data, title: s.pdf[data.titleKey] }, s.pdf, (n) => money.format(n), (iso) => dateFormat.format(new Date(iso)));
  }

  function save() {
    try {
      if (remember) {
        // The next invoice number is offered automatically.
        const next = /^\d+$/.test(data.number) ? String(Number(data.number) + 1) : data.number;
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ seller: data.seller, currency: data.currency, notes: data.notes, number: next }));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Storage can be blocked; the PDF still works.
    }
  }

  async function run(action) {
    setBusy(true);
    setError(null);
    try {
      const bytes = await build();
      const blob = new Blob([bytes], { type: 'application/pdf' });
      if (action === 'download') {
        saveBlob(blob, `${s.pdf[data.titleKey]}-${data.number}`.replace(/[^\p{L}\d.-]+/gu, '_') + '.pdf');
        save();
      } else {
        setPreview(URL.createObjectURL(blob));
      }
    } catch (buildError) {
      console.error(buildError);
      setError(s.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <fieldset className="panel-group">
            <legend>{s.document}</legend>
            <div className="field-row field-row--tight">
              <div className="field">
                <label htmlFor="inv-title">{s.titleLabel}</label>
                <select id="inv-title" value={data.titleKey} onChange={(e) => set('titleKey')(e.target.value)}>
                  {['invoice', 'proforma', 'quote'].map((key) => (
                    <option key={key} value={key}>
                      {s.pdf[key]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="inv-number">{s.numberLabel}</label>
                <input id="inv-number" value={data.number} onChange={(e) => set('number')(e.target.value)} autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="inv-currency">{s.currency}</label>
                <select id="inv-currency" value={data.currency} onChange={(e) => set('currency')(e.target.value)}>
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field-row field-row--tight">
              <div className="field">
                <label htmlFor="inv-issue">{s.pdf.issueDate}</label>
                <input id="inv-issue" type="date" value={data.issueDate} onChange={(e) => set('issueDate')(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="inv-due">{s.pdf.dueDate}</label>
                <input id="inv-due" type="date" value={data.dueDate} onChange={(e) => set('dueDate')(e.target.value)} />
              </div>
            </div>
          </fieldset>

          <fieldset className="panel-group">
            <legend>{s.pdf.seller}</legend>
            <Party idPrefix="inv-seller" value={data.seller} onChange={set('seller')} labels={s.party} bank />
            <div className="field">
              <label htmlFor="inv-logo">{s.logo}</label>
              <input
                id="inv-logo"
                type="file"
                accept="image/*,.jxl"
                onChange={(event) => {
                  pickLogo(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              {data.logo && (
                <div className="inv-logo">
                  <img src={data.logo.url} alt="" />
                  <button type="button" className="text-btn" onClick={() => set('logo')(null)}>
                    <TbX aria-hidden="true" /> {s.removeLogo}
                  </button>
                </div>
              )}
            </div>
          </fieldset>

          <fieldset className="panel-group">
            <legend>{s.pdf.buyer}</legend>
            <Party idPrefix="inv-buyer" value={data.buyer} onChange={set('buyer')} labels={s.party} />
          </fieldset>

          <fieldset className="panel-group">
            <legend>{s.items}</legend>
            {data.items.map((item, i) => (
              <div key={item.id} className="inv-item">
                <div className="field">
                  <label htmlFor={`inv-d-${item.id}`}>
                    {s.pdf.description} {i + 1}
                  </label>
                  <input id={`inv-d-${item.id}`} value={item.description} onChange={(e) => updateItem(item.id, { description: e.target.value })} autoComplete="off" />
                </div>
                <div className="field-row field-row--tight">
                  <div className="field">
                    <label htmlFor={`inv-q-${item.id}`}>{s.pdf.qty}</label>
                    <input id={`inv-q-${item.id}`} type="number" min="0" step="any" inputMode="decimal" value={item.qty} onChange={(e) => updateItem(item.id, { qty: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor={`inv-p-${item.id}`}>{s.unitPrice}</label>
                    <input id={`inv-p-${item.id}`} type="number" min="0" step="any" inputMode="decimal" value={item.price} onChange={(e) => updateItem(item.id, { price: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor={`inv-v-${item.id}`}>{s.pdf.vat} %</label>
                    <select id={`inv-v-${item.id}`} value={item.vat} onChange={(e) => updateItem(item.id, { vat: Number(e.target.value) })}>
                      {VAT_RATES.map((rate) => (
                        <option key={rate} value={rate}>
                          {rate}%
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="inv-item__sum">
                    <span className="field-hint">{s.lineTotal}</span>
                    <strong>{money.format(totals.lines[i].net)}</strong>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => set('items')(data.items.filter((other) => other.id !== item.id))}
                    disabled={data.items.length === 1}
                    title={s.removeItem}
                  >
                    <TbTrash aria-hidden="true" />
                    <span className="visually-hidden">{s.removeItem}</span>
                  </button>
                </div>
              </div>
            ))}
            <button type="button" className="social-btn" onClick={() => set('items')([...data.items, newItem()])}>
              <TbPlus aria-hidden="true" /> {s.addItem}
            </button>
          </fieldset>

          <fieldset className="panel-group">
            <legend>{s.pdf.notes}</legend>
            <div className="field">
              <label htmlFor="inv-notes" className="visually-hidden">
                {s.pdf.notes}
              </label>
              <textarea id="inv-notes" rows={3} value={data.notes} onChange={(e) => set('notes')(e.target.value)} placeholder={s.notesPlaceholder} />
            </div>
          </fieldset>
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.totals}</legend>
            <dl className="inv-totals">
              <div>
                <dt>{s.pdf.subtotal}</dt>
                <dd>{money.format(totals.net)}</dd>
              </div>
              {totals.breakdown.map((row) => (
                <div key={row.rate}>
                  <dt>
                    {s.pdf.vatLine} {row.rate}%
                  </dt>
                  <dd>{money.format(row.vat)}</dd>
                </div>
              ))}
              <div className="inv-totals__grand">
                <dt>{s.pdf.grandTotal}</dt>
                <dd>
                  {money.format(totals.total)} {data.currency}
                </dd>
              </div>
            </dl>
            <div className="tool-actions">
              <button type="button" className="contact-btn" onClick={() => run('download')} disabled={busy}>
                <TbDownload aria-hidden="true" /> {s.download}
              </button>
              <button type="button" className="social-btn" onClick={() => run('preview')} disabled={busy}>
                <TbEye aria-hidden="true" /> {s.preview}
              </button>
            </div>
            <label className="check-field">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              {s.remember}
            </label>
            <p className="field-hint">{s.rememberHint}</p>
            {error && (
              <p className="form-status form-status--error" role="alert">
                {error}
              </p>
            )}
            <p className="field-hint">{s.disclaimer}</p>
          </fieldset>
          {preview && (
            <div className="panel-group">
              <iframe className="inv-preview" src={preview} title={s.preview} />
              <button type="button" className="text-btn" onClick={() => setPreview(null)}>
                <TbX aria-hidden="true" /> {s.closePreview}
              </button>
            </div>
          )}
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="efactura" how={s.how} faq={s.faq} />
    </section>
  );
}
