/**
 * Requests and notices from templates: GDPR requests (access, rectification,
 * erasure, objection, portability, withdrawal of consent), a formal notice
 * to pay and a power of attorney, in any of the app's 14 languages.
 *
 * The document's language is separate from the interface's: a Romanian user
 * can write to a German company in German. Templates live in letters/<lang>.js
 * (see letters/en.js for their shape); this module turns one plus the form's
 * values into blocks that the preview, the PDF, the .docx and plain text share.
 */

export const LETTER_LANGUAGES = ['ro', 'en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'cs', 'hu', 'bg', 'uk', 'tr'];

const LOADERS = {
  ro: () => import('./letters/ro.js'),
  en: () => import('./letters/en.js'),
  de: () => import('./letters/de.js'),
  fr: () => import('./letters/fr.js'),
  es: () => import('./letters/es.js'),
  it: () => import('./letters/it.js'),
  pt: () => import('./letters/pt.js'),
  nl: () => import('./letters/nl.js'),
  pl: () => import('./letters/pl.js'),
  cs: () => import('./letters/cs.js'),
  hu: () => import('./letters/hu.js'),
  bg: () => import('./letters/bg.js'),
  uk: () => import('./letters/uk.js'),
  tr: () => import('./letters/tr.js'),
};

export const loadTemplates = async (lang) => (await LOADERS[lang]()).default;

/**
 * The documents and the fields each one asks for, beyond the parties.
 * type: text (default) | textarea | check | date | number | currency.
 */
export const DOCS = {
  gdprAccess: { group: 'gdpr', fields: [{ id: 'reference' }, { id: 'copy', type: 'check', value: true }, { id: 'details', type: 'textarea' }] },
  gdprRectification: { group: 'gdpr', fields: [{ id: 'reference' }, { id: 'incorrect', type: 'textarea', required: true }, { id: 'correct', type: 'textarea', required: true }] },
  gdprErasure: {
    group: 'gdpr',
    fields: [
      { id: 'reference' },
      { id: 'groundNotNeeded', type: 'check', value: true },
      { id: 'groundConsent', type: 'check' },
      { id: 'groundObjection', type: 'check' },
      { id: 'groundUnlawful', type: 'check' },
      { id: 'details', type: 'textarea' },
    ],
  },
  gdprObjection: { group: 'gdpr', fields: [{ id: 'reference' }, { id: 'marketing', type: 'check', value: true }, { id: 'reasons', type: 'textarea' }] },
  gdprPortability: { group: 'gdpr', fields: [{ id: 'reference' }, { id: 'newController' }] },
  gdprConsent: { group: 'gdpr', fields: [{ id: 'processing', required: true }, { id: 'reference' }] },
  formalNotice: {
    group: 'money',
    fields: [
      { id: 'amount', type: 'number', required: true },
      { id: 'currency', type: 'currency', value: 'RON' },
      { id: 'basis', required: true },
      { id: 'dueDate', type: 'date', required: true },
      { id: 'payDays', type: 'number', value: 15 },
      { id: 'iban' },
      { id: 'interest', type: 'check', value: true },
    ],
  },
  powerOfAttorney: {
    group: 'deed',
    layout: 'deed',
    fields: [{ id: 'agentName', required: true }, { id: 'agentAddress' }, { id: 'agentId' }, { id: 'powers', type: 'textarea', required: true }, { id: 'validUntil', type: 'date' }],
  },
};

export const CURRENCIES = ['RON', 'EUR', 'USD', 'GBP', 'CHF', 'PLN', 'CZK', 'HUF', 'BGN', 'UAH', 'TRY'];

/** Who writes and to whom; the deed has no addressee. */
export const PARTY_FIELDS = {
  sender: ['senderName', 'senderAddress', 'senderEmail', 'senderPhone', 'senderId'],
  recipient: ['recipientName', 'recipientAddress', 'recipientEmail'],
};

/** A value the user has not filled in yet shows as a blank line to complete. */
const BLANK = '________';

const has = (value) => value !== undefined && value !== null && value !== false && String(value).trim() !== '';

/**
 * @param {object} templates  A letters/<lang>.js module.
 * @param {string} docId
 * @param {object} values     Form values (dates as 'YYYY-MM-DD').
 * @param {string} lang       For dates and money.
 * @returns {{ title: string, subject: string, layout: 'letter' | 'deed', blocks: Array }}
 *   Blocks: { type: 'from' | 'to', lines } | { type: 'placeDate' | 'title' | 'para', text }
 *   | { type: 'subject', label, text } | { type: 'list', items } | { type: 'signature', label, name }
 */
export function renderLetter(templates, docId, values, lang) {
  const doc = templates.docs[docId];
  const layout = DOCS[docId].layout ?? 'letter';
  const date = (value) => (has(value) ? new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`)) : BLANK);
  const money = (amount, currency) => {
    if (!has(amount)) return BLANK;
    try {
      return new Intl.NumberFormat(lang, { style: 'currency', currency }).format(Number(amount));
    } catch {
      return `${amount} ${currency}`;
    }
  };

  const filled = {
    ...values,
    amount: money(values.amount, values.currency ?? 'RON'),
    dueDate: date(values.dueDate),
    validUntil: has(values.validUntil) ? date(values.validUntil) : '',
    senderIdText: has(values.senderId) ? templates.parts.senderIdText.replace('{value}', values.senderId.trim()) : '',
    agentAddressText: has(values.agentAddress) ? templates.parts.agentAddressText.replace('{value}', values.agentAddress.trim()) : '',
    agentIdText: has(values.agentId) ? templates.parts.agentIdText.replace('{value}', values.agentId.trim()) : '',
  };
  // A field alone in its paragraph keeps its line breaks; inside a sentence they become commas.
  const put = (text) => {
    const alone = /^\{\w+\}$/.test(text);
    return text.replace(/\{(\w+)\}/g, (_, key) => {
      if (!has(filled[key])) return key.endsWith('Text') ? '' : BLANK;
      const value = String(filled[key]).trim();
      return alone ? value : value.replace(/\s*\n\s*/g, ', ');
    });
  };
  const shown = (item) => typeof item === 'string' || item.list || (item.if ? has(values[item.if]) : !has(values[item.unless]));

  const body = [];
  for (const item of doc.body.filter(shown)) {
    if (item.list) {
      const items = item.list.filter(shown).map((entry) => put(typeof entry === 'string' ? entry : entry.text));
      if (items.length) body.push({ type: 'list', items });
    } else {
      // Multi-line answers (what to correct, the powers) keep their line breaks as paragraphs.
      for (const text of put(typeof item === 'string' ? item : item.text).split(/\n\s*\n/)) body.push({ type: 'para', text: text.trim() });
    }
  }

  const c = templates.common;
  const placeDate = { type: 'placeDate', text: c.placeDate.replace('{place}', has(values.place) ? values.place.trim() : BLANK).replace('{date}', date(values.date)) };
  const signature = { type: 'signature', label: c.signature, name: has(values.senderName) ? values.senderName.trim() : '' };
  const contact = (key, value) => (has(value) ? c[key].replace('{value}', value.trim()) : null);
  const lines = (...items) => items.filter(has).flatMap((line) => String(line).trim().split('\n'));

  if (layout === 'deed') {
    return { title: doc.title, subject: doc.title, layout, blocks: [{ type: 'title', text: doc.title }, ...body, placeDate, signature] };
  }
  const subject = put(doc.subject);
  return {
    title: doc.title,
    subject,
    layout,
    blocks: [
      { type: 'from', lines: lines(values.senderName || BLANK, values.senderAddress, contact('email', values.senderEmail), contact('phone', values.senderPhone)) },
      { type: 'to', lines: lines(values.recipientName || BLANK, values.recipientAddress, values.recipientEmail) },
      placeDate,
      { type: 'subject', label: c.subject, text: subject },
      { type: 'para', text: c.greeting },
      ...body,
      { type: 'para', text: c.closing },
      signature,
    ],
  };
}

/** The letter as plain text, for copying and e-mail. */
export function letterText({ blocks }) {
  const out = [];
  for (const block of blocks) {
    if (block.lines) out.push(block.lines.join('\n'));
    else if (block.type === 'subject') out.push(`${block.label} ${block.text}`);
    else if (block.type === 'list') out.push(block.items.map((item) => `- ${item}`).join('\n'));
    else if (block.type === 'signature') out.push(block.name);
    else if (block.type === 'title') out.push(block.text.toUpperCase());
    else out.push(block.text);
  }
  return out.join('\n\n');
}

/** Required fields still empty, for a gentle warning before download. */
export function missingFields(docId, values) {
  const required = ['senderName', ...(DOCS[docId].layout === 'deed' ? [] : ['recipientName']), ...DOCS[docId].fields.filter((f) => f.required).map((f) => f.id)];
  return required.filter((id) => !has(values[id]));
}
