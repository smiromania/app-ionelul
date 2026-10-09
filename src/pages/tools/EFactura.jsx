import { useState } from 'react';
import { TbAlertCircle, TbCircleCheck, TbDownload, TbFileInvoice, TbFileZip, TbPrinter, TbX } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import { intlLocale } from '../../i18n/locales';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { UNIT_CODES, checkTotals, extractInvoices, parseEFactura } from '../../tools/efactura/parse';

const TOOL = tools.find((tool) => tool.id === 'e-factura');
const ACCEPT = '.xml,.zip,application/xml,text/xml,application/zip';

let nextId = 1;

function formatters(locale) {
  const tag = intlLocale(locale);
  const cache = new Map();
  const fmt = (value, digits = 2) => {
    if (value == null || Number.isNaN(value)) return '';
    const key = digits;
    if (!cache.has(key)) {
      cache.set(key, new Intl.NumberFormat(tag, { minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits }));
    }
    return cache.get(key).format(value);
  };
  const date = (iso) => {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(tag, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
  };
  return { fmt, date };
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fileBase = (invoice) =>
  `${invoice.credit ? 'nota-credit' : 'factura'}-${invoice.number}`.replace(/[^\p{L}\d._-]+/gu, '_');

function Party({ label, party, L, iban }) {
  if (!party) return null;
  const a = party.address ?? {};
  return (
    <div className="inv-party">
      <h3>{label}</h3>
      <p className="inv-party__name">{party.name}</p>
      {party.vat && (
        <p>
          {L.vat}: {party.vat}
        </p>
      )}
      {party.companyId && party.companyId !== party.vat && (
        <p>
          {L.regNo}: {party.companyId}
        </p>
      )}
      <p>{[a.street, a.additional, a.line].filter(Boolean).join(', ')}</p>
      <p>{[a.zip, a.city, a.county, a.country].filter(Boolean).join(', ')}</p>
      {party.contact?.phone && (
        <p>
          {L.phone}: {party.contact.phone}
        </p>
      )}
      {party.contact?.email && (
        <p>
          {L.email}: {party.contact.email}
        </p>
      )}
      {iban && <p>IBAN: {iban}</p>}
    </div>
  );
}

function InvoiceView({ invoice, L, fmt, date }) {
  const t = invoice.totals;
  return (
    <article className="inv-paper">
      <header className="inv-head">
        <div>
          <h2>{(L.types[invoice.typeCode] ?? (invoice.credit ? L.creditNote : L.invoice)).toUpperCase()}</h2>
          <p className="inv-number">
            {L.number} {invoice.number}
          </p>
        </div>
        <dl className="inv-meta">
          <dt>{L.issueDate}</dt>
          <dd>{date(invoice.issueDate)}</dd>
          {invoice.dueDate && (
            <>
              <dt>{L.dueDate}</dt>
              <dd>{date(invoice.dueDate)}</dd>
            </>
          )}
          <dt>{L.currency}</dt>
          <dd>{invoice.currency}</dd>
          {invoice.orderReference && (
            <>
              <dt>{L.order}</dt>
              <dd>{invoice.orderReference}</dd>
            </>
          )}
          {invoice.contractReference && (
            <>
              <dt>{L.contract}</dt>
              <dd>{invoice.contractReference}</dd>
            </>
          )}
          {invoice.billingReference && (
            <>
              <dt>{L.corrects}</dt>
              <dd>{invoice.billingReference}</dd>
            </>
          )}
        </dl>
      </header>

      <div className="inv-parties">
        <Party label={L.supplier} party={invoice.supplier} L={L} iban={invoice.payment.accounts[0]?.iban} />
        <Party label={L.customer} party={invoice.customer} L={L} />
      </div>

      <div className="inv-table-wrap">
        <table className="inv-table">
          <thead>
            <tr>
              <th>{L.no}</th>
              <th className="inv-left">{L.item}</th>
              <th>{L.unit}</th>
              <th>{L.quantity}</th>
              <th>{L.price}</th>
              <th>{L.value}</th>
              <th>{L.vatRate}</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line, i) => (
              <tr key={`${line.id}-${i}`}>
                <td>{line.id}</td>
                <td className="inv-left">
                  <strong>{line.name}</strong>
                  {line.description && line.description !== line.name && <span className="inv-sub">{line.description}</span>}
                  {line.note && <span className="inv-sub">{line.note}</span>}
                </td>
                <td>{UNIT_CODES[line.unitCode] ?? line.unitCode}</td>
                <td>{fmt(line.quantity, 3)}</td>
                <td>{fmt(line.price / (line.baseQuantity || 1), 4)}</td>
                <td>{fmt(line.total)}</td>
                <td>{line.taxPercent != null ? `${fmt(line.taxPercent)}%` : line.taxCode}</td>
              </tr>
            ))}
            {invoice.allowances.map((a, i) => (
              <tr key={`a${i}`} className="inv-allowance">
                <td />
                <td className="inv-left">
                  {a.charge ? L.charge : L.discount}
                  {a.reason && `: ${a.reason}`}
                </td>
                <td />
                <td />
                <td />
                <td>{fmt(a.charge ? a.amount : -a.amount)}</td>
                <td>{a.taxPercent != null ? `${fmt(a.taxPercent)}%` : a.taxCode}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="inv-bottom">
        <table className="inv-vat">
          <thead>
            <tr>
              <th>{L.vatRate}</th>
              <th>{L.taxable}</th>
              <th>{L.vatAmount}</th>
              <th>{L.category}</th>
            </tr>
          </thead>
          <tbody>
            {invoice.taxSubtotals.map((sub, i) => (
              <tr key={i}>
                <td>{sub.percent != null ? `${fmt(sub.percent)}%` : ''}</td>
                <td>{fmt(sub.taxable)}</td>
                <td>{fmt(sub.tax)}</td>
                <td>
                  {L.categories[sub.code] ?? sub.code}
                  {sub.exemption && <span className="inv-sub">{sub.exemption}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="inv-totals">
          <dt>{L.totalLines}</dt>
          <dd>{fmt(t.lines)}</dd>
          {t.allowances !== 0 && (
            <>
              <dt>{L.discounts}</dt>
              <dd>{fmt(-t.allowances)}</dd>
            </>
          )}
          {t.charges !== 0 && (
            <>
              <dt>{L.charges}</dt>
              <dd>{fmt(t.charges)}</dd>
            </>
          )}
          <dt>{L.totalNoVat}</dt>
          <dd>{fmt(t.taxExclusive)}</dd>
          <dt>{L.totalVat}</dt>
          <dd>{fmt(invoice.taxTotal)}</dd>
          <dt>{L.totalWithVat}</dt>
          <dd>{fmt(t.taxInclusive)}</dd>
          {t.prepaid !== 0 && (
            <>
              <dt>{L.prepaid}</dt>
              <dd>{fmt(-t.prepaid)}</dd>
            </>
          )}
          {t.rounding !== 0 && (
            <>
              <dt>{L.rounding}</dt>
              <dd>{fmt(t.rounding)}</dd>
            </>
          )}
          <dt className="inv-payable">{L.payable}</dt>
          <dd className="inv-payable">
            {fmt(t.payable)} {invoice.currency}
          </dd>
        </dl>
      </div>
      {invoice.taxInAccounting && (
        <p className="inv-sub">
          {L.vatIn} {invoice.taxInAccounting.currency}: {fmt(invoice.taxInAccounting.amount)}
        </p>
      )}

      <dl className="inv-extra">
        {[
          invoice.payment.code && [L.paymentMeans, L.means[invoice.payment.code] ?? invoice.payment.code],
          ...invoice.payment.accounts.map((a) => [L.account, [a.iban, a.name, a.bank].filter(Boolean).join(' · ')]),
          invoice.payment.id && [L.paymentId, invoice.payment.id],
          invoice.payment.terms && [L.terms, invoice.payment.terms],
          invoice.period.start && [L.period, `${date(invoice.period.start)} – ${date(invoice.period.end)}`],
          invoice.delivery.date && [L.delivery, date(invoice.delivery.date)],
          ...invoice.notes.map((note) => [L.note, note]),
        ]
          .filter(Boolean)
          .map(([label, value], i) => (
            <div key={i} className="inv-extra__row">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
    </article>
  );
}

export default function EFactura() {
  const { locale, t } = useI18n();
  const s = t.efactura;
  const L = s.inv;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [invoices, setInvoices] = useState([]); // { id, name, invoice, issues }
  const [selectedId, setSelectedId] = useState(null);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const { fmt, date } = formatters(locale);

  async function addFiles(files) {
    const failed = [];
    const added = [];
    for (const file of files) {
      try {
        const extracted = await extractInvoices(file);
        if (!extracted.length) failed.push(s.noInvoiceInZip.replace('{name}', file.name));
        for (const { name, xml } of extracted) {
          try {
            const invoice = parseEFactura(xml);
            added.push({ id: nextId++, name, invoice, issues: checkTotals(invoice) });
          } catch (error) {
            failed.push((error.message === 'not-invoice' ? s.notInvoice : s.invalid).replace('{name}', name));
          }
        }
      } catch {
        failed.push(s.invalid.replace('{name}', file.name));
      }
    }
    setInvoices((current) => [...current, ...added]);
    setSelectedId((current) => current ?? added[0]?.id ?? null);
    setErrors(failed);
  }

  const selected = invoices.find((item) => item.id === selectedId) ?? null;

  async function pdfOf(invoice) {
    const { invoicePdf } = await import('../../tools/efactura/pdf');
    return invoicePdf(invoice, L, fmt, date);
  }

  async function downloadPdf(item) {
    setBusy(true);
    try {
      saveBlob(new Blob([await pdfOf(item.invoice)], { type: 'application/pdf' }), `${fileBase(item.invoice)}.pdf`);
    } finally {
      setBusy(false);
    }
  }

  async function downloadAll() {
    setBusy(true);
    try {
      const { zipSync } = await import('fflate');
      const files = {};
      for (const item of invoices) {
        let name = `${fileBase(item.invoice)}.pdf`;
        for (let n = 2; files[name]; n++) name = `${fileBase(item.invoice)}-${n}.pdf`;
        files[name] = [await pdfOf(item.invoice), { level: 0 }];
      }
      saveBlob(new Blob([zipSync(files)], { type: 'application/zip' }), 'facturi.zip');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {invoices.length === 0 ? (
        <FileDrop
          onFiles={addFiles}
          accept={ACCEPT}
          multiple
          icon={TbFileInvoice}
          title={s.dropTitle}
          hint={t.tool.drop.hint}
          formats={s.formats}
          error={errors.join(' ') || undefined}
        />
      ) : (
        <div className="bgr-workspace pdf-workspace inv-workspace">
          <div className="pdf-main">
            {selected && (
              <>
                {selected.issues.length === 0 ? (
                  <p className="qr-scan qr-scan--ok">
                    <TbCircleCheck aria-hidden="true" /> {s.checkOk}
                  </p>
                ) : (
                  <div className="qr-scan qr-scan--fail inv-issues" role="alert">
                    <TbAlertCircle aria-hidden="true" />
                    <div>
                      <strong>{s.checkFail}</strong>
                      <ul>
                        {selected.issues.map((issue) => (
                          <li key={issue.rule}>
                            {s.rules[issue.rule]}: {fmt(issue.actual)} ≠ {fmt(issue.expected)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                <div className="inv-print">
                  <InvoiceView invoice={selected.invoice} L={L} fmt={fmt} date={date} />
                </div>
              </>
            )}
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.listHeading}</legend>
              <ul className="inv-list">
                {invoices.map((item) => (
                  <li key={item.id} className={item.id === selectedId ? 'active' : ''}>
                    <button type="button" className="inv-list__main" onClick={() => setSelectedId(item.id)} aria-pressed={item.id === selectedId}>
                      <span className="inv-list__title">
                        {item.issues.length ? <TbAlertCircle className="inv-warn" aria-label={s.checkFail} /> : null}
                        {item.invoice.number}
                      </span>
                      <span className="inv-list__meta">
                        {item.invoice.supplier?.name} · {date(item.invoice.issueDate)}
                      </span>
                      <span className="inv-list__total">
                        {fmt(item.invoice.totals.payable)} {item.invoice.currency}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="pdf-file__remove"
                      title={s.remove}
                      onClick={() => {
                        setInvoices((current) => current.filter((i) => i.id !== item.id));
                        if (selectedId === item.id) setSelectedId(null);
                      }}
                    >
                      <TbX aria-hidden="true" />
                      <span className="visually-hidden">{s.remove}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <label className="social-btn pdf-toolbar__add">
                <TbFileInvoice aria-hidden="true" /> {s.add}
                <input
                  type="file"
                  accept={ACCEPT}
                  multiple
                  className="visually-hidden"
                  onChange={(event) => {
                    addFiles([...event.target.files]);
                    event.target.value = '';
                  }}
                />
              </label>
              {errors.length > 0 && (
                <p className="form-status form-status--error" role="alert">
                  {errors.join(' ')}
                </p>
              )}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.export}</legend>
              <div className="tool-actions">
                <button type="button" className="contact-btn" disabled={!selected || busy} onClick={() => downloadPdf(selected)}>
                  <TbDownload aria-hidden="true" /> {s.downloadPdf}
                </button>
                <button type="button" className="social-btn" disabled={!selected} onClick={() => window.print()}>
                  <TbPrinter aria-hidden="true" /> {s.print}
                </button>
                {invoices.length > 1 && (
                  <button type="button" className="social-btn" disabled={busy} onClick={downloadAll}>
                    <TbFileZip aria-hidden="true" /> {s.downloadAll.replace('{n}', invoices.length)}
                  </button>
                )}
              </div>
              <p className="field-hint">{s.privacy}</p>
            </fieldset>
          </div>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="efactura" how={s.how} faq={s.faq} />
    </section>
  );
}
