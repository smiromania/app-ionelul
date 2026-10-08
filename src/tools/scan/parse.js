/**
 * Recognises what a scanned code contains: the same formats the QR generator
 * writes (URL, WIFI:, mailto:/MATMSG, tel:, SMSTO:, geo:, vCard/MECARD,
 * VEVENT), plus product codes, GS1 data and EPC payment (SEPA) QR codes.
 */

/** Display names for the formats zxing reports. */
export const FORMAT_LABELS = {
  QRCode: 'QR Code',
  MicroQRCode: 'Micro QR',
  RMQRCode: 'rMQR',
  DataMatrix: 'Data Matrix',
  Aztec: 'Aztec',
  PDF417: 'PDF417',
  MaxiCode: 'MaxiCode',
  EAN13: 'EAN-13',
  EAN8: 'EAN-8',
  UPCA: 'UPC-A',
  UPCE: 'UPC-E',
  ISBN: 'ISBN',
  Code128: 'Code 128',
  Code39: 'Code 39',
  Code93: 'Code 93',
  Codabar: 'Codabar',
  ITF: 'ITF',
  ITF14: 'ITF-14',
  DataBar: 'GS1 DataBar',
  DataBarExp: 'GS1 DataBar Expanded',
  DataBarLtd: 'GS1 DataBar Limited',
};

export const formatLabel = (format) => FORMAT_LABELS[format] ?? format;

const PRODUCT_FORMATS = ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'ISBN'];

const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'cutt.ly', 'rebrand.ly', 'shorturl.at', 'tiny.cc', 'rb.gy', 's.id'];

/** GS1 Application Identifiers worth naming. */
export const GS1_AIS = {
  '00': 'sscc',
  '01': 'gtin',
  '02': 'gtin',
  10: 'batch',
  11: 'production',
  13: 'packaging',
  15: 'bestBefore',
  17: 'expiry',
  21: 'serial',
  310: 'netWeight',
  37: 'count',
  400: 'order',
};

/** Splits on `sep` unless it is backslash-escaped, then unescapes. */
function splitEscaped(value, sep) {
  const parts = [];
  let current = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '\\' && i + 1 < value.length) {
      current += value[++i];
    } else if (ch === sep) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

/** "WIFI:T:WPA;S:x;P:y;;" / "MECARD:N:a;TEL:b;;" style key:value lists. */
function keyValues(body) {
  const fields = {};
  for (const part of splitEscaped(body, ';')) {
    const colon = part.indexOf(':');
    if (colon > 0) {
      const key = part.slice(0, colon).toUpperCase();
      fields[key] ??= part.slice(colon + 1);
    }
  }
  return fields;
}

/** Unfolds vCard/iCalendar lines and returns [name, params, value] triples. */
function cardLines(text) {
  return text
    .replace(/\r\n[ \t]/g, '')
    .replace(/\n[ \t]/g, '')
    .split(/\r?\n/)
    .map((line) => {
      const colon = line.indexOf(':');
      if (colon < 0) return null;
      const [name, ...params] = line.slice(0, colon).split(';');
      const value = line
        .slice(colon + 1)
        .replace(/\\n/gi, '\n')
        .replace(/\\([,;\\])/g, '$1');
      return [name.toUpperCase(), params.join(';'), value];
    })
    .filter(Boolean);
}

/** "20261008T143000Z" / "20261008" -> Date, or null. */
function icsDate(value) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(value ?? '');
  if (!m) return null;
  const [, y, mo, d, h = '0', mi = '0', s = '0', z] = m;
  return z ? new Date(Date.UTC(y, mo - 1, d, h, mi, s)) : new Date(y, mo - 1, d, h, mi, s);
}

/** "261231" (YYMMDD, DD 00 = end of month) -> "2026-12-31". */
function gs1Date(value) {
  if (!/^\d{6}$/.test(value)) return value;
  const year = 2000 + Number(value.slice(0, 2));
  const month = Number(value.slice(2, 4));
  let day = Number(value.slice(4, 6));
  if (day === 0) day = new Date(year, month, 0).getDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseGs1(text) {
  const items = [];
  const re = /\((\d{2,4})\)([^(]*)/g;
  let m;
  while ((m = re.exec(text))) {
    const ai = m[1];
    const key = GS1_AIS[ai] ?? GS1_AIS[ai.slice(0, 3)] ?? GS1_AIS[ai.slice(0, 2)] ?? null;
    let value = m[2];
    if (['production', 'packaging', 'bestBefore', 'expiry'].includes(key)) value = gs1Date(value);
    if (key === 'netWeight') value = `${Number(value) / 10 ** Number(ai[3] ?? 0)} kg`;
    items.push({ ai, key, value });
  }
  return items;
}

export function analyzeUrl(raw) {
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    const host = url.hostname;
    return {
      href: url.href,
      host,
      insecure: url.protocol === 'http:',
      ip: /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('['),
      punycode: host.split('.').some((label) => label.startsWith('xn--')),
      shortener: SHORTENERS.includes(host.replace(/^www\./, '')),
    };
  } catch {
    return null;
  }
}

/**
 * @returns {{ type: string, ...fields }}  type is one of url, wifi, email,
 *   phone, sms, location, contact, event, payment, product, gs1, text.
 */
export function parseContent(text, format) {
  const trimmed = text.trim();
  const upper = trimmed.slice(0, 12).toUpperCase();

  if (PRODUCT_FORMATS.includes(format)) {
    const isbn = format === 'ISBN' || /^97[89]\d{10}$/.test(trimmed);
    return { type: 'product', code: trimmed, isbn };
  }
  if (/^\(\d{2,4}\)/.test(trimmed)) {
    return { type: 'gs1', items: parseGs1(trimmed) };
  }
  if (/^(https?:\/\/|www\.)/i.test(trimmed) && !/\s/.test(trimmed)) {
    const url = analyzeUrl(trimmed);
    if (url) return { type: 'url', ...url };
  }
  if (upper.startsWith('WIFI:')) {
    const f = keyValues(trimmed.slice(5));
    return {
      type: 'wifi',
      ssid: f.S ?? '',
      password: f.P ?? '',
      security: f.T || (f.P ? 'WPA' : 'nopass'),
      hidden: /^true$/i.test(f.H ?? ''),
    };
  }
  if (upper.startsWith('MAILTO:')) {
    const [address, query = ''] = trimmed.slice(7).split('?');
    const params = new URLSearchParams(query);
    return { type: 'email', to: decodeURIComponent(address), subject: params.get('subject') ?? '', body: params.get('body') ?? '', href: trimmed };
  }
  if (upper.startsWith('MATMSG:')) {
    const f = keyValues(trimmed.slice(7));
    const href = `mailto:${f.TO ?? ''}?subject=${encodeURIComponent(f.SUB ?? '')}&body=${encodeURIComponent(f.BODY ?? '')}`;
    return { type: 'email', to: f.TO ?? '', subject: f.SUB ?? '', body: f.BODY ?? '', href };
  }
  if (upper.startsWith('TEL:')) {
    const phone = trimmed.slice(4);
    return { type: 'phone', phone, href: `tel:${phone}` };
  }
  if (upper.startsWith('SMSTO:') || upper.startsWith('SMS:')) {
    const body = trimmed.slice(trimmed.indexOf(':') + 1);
    let [phone, message = ''] = body.split(/:(.*)/s);
    if (phone.includes('?')) {
      const [number, query] = phone.split('?');
      phone = number;
      message = new URLSearchParams(query).get('body') ?? message;
    }
    return { type: 'sms', phone, message, href: `sms:${phone}${message ? `?body=${encodeURIComponent(message)}` : ''}` };
  }
  if (upper.startsWith('GEO:')) {
    const [lat, lng] = trimmed.slice(4).split(/[,?;]/).map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { type: 'location', lat, lng };
  }
  if (upper.startsWith('BEGIN:VCARD')) {
    const contact = { type: 'contact', name: '', phones: [], emails: [], org: '', title: '', url: '', address: '', vcard: trimmed };
    for (const [name, , value] of cardLines(trimmed)) {
      if (name === 'FN') contact.name = value;
      else if (name === 'N' && !contact.name) contact.name = value.split(';').slice(0, 2).reverse().join(' ').trim();
      else if (name === 'TEL') contact.phones.push(value);
      else if (name === 'EMAIL') contact.emails.push(value);
      else if (name === 'ORG') contact.org = value.replace(/;/g, ', ');
      else if (name === 'TITLE') contact.title = value;
      else if (name === 'URL') contact.url = value;
      else if (name === 'ADR') contact.address = value.split(';').filter(Boolean).join(', ');
    }
    return contact;
  }
  if (upper.startsWith('MECARD:')) {
    const f = keyValues(trimmed.slice(7));
    const name = (f.N ?? '').split(',').reverse().join(' ').trim();
    const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${name}`];
    if (f.TEL) lines.push(`TEL:${f.TEL}`);
    if (f.EMAIL) lines.push(`EMAIL:${f.EMAIL}`);
    if (f.ORG) lines.push(`ORG:${f.ORG}`);
    if (f.URL) lines.push(`URL:${f.URL}`);
    if (f.ADR) lines.push(`ADR:;;${f.ADR}`);
    lines.push('END:VCARD');
    return {
      type: 'contact',
      name,
      phones: f.TEL ? [f.TEL] : [],
      emails: f.EMAIL ? [f.EMAIL] : [],
      org: f.ORG ?? '',
      title: '',
      url: f.URL ?? '',
      address: f.ADR ?? '',
      vcard: lines.join('\r\n'),
    };
  }
  if (upper.startsWith('BEGIN:VEVENT') || upper.startsWith('BEGIN:VCALEN')) {
    const event = { type: 'event', title: '', start: null, end: null, location: '', description: '' };
    for (const [name, , value] of cardLines(trimmed)) {
      if (name === 'SUMMARY') event.title = value;
      else if (name === 'DTSTART') event.start = icsDate(value);
      else if (name === 'DTEND') event.end = icsDate(value);
      else if (name === 'LOCATION') event.location = value;
      else if (name === 'DESCRIPTION') event.description = value;
    }
    event.ics = upper.startsWith('BEGIN:VCALEN')
      ? trimmed
      : ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//app.ionelul.com//QR Scanner//EN', trimmed, 'END:VCALENDAR'].join('\r\n');
    return event;
  }
  // EPC QR (European Payments Council), used for SEPA transfers.
  if (/^BCD\r?\n00[12]\r?\n[12]\r?\nSCT/.test(trimmed)) {
    const lines = trimmed.split(/\r?\n/);
    const amount = /^([A-Z]{3})(\d+(?:\.\d{1,2})?)$/.exec(lines[7] ?? '');
    return {
      type: 'payment',
      bic: lines[4] ?? '',
      name: lines[5] ?? '',
      iban: (lines[6] ?? '').replace(/(.{4})/g, '$1 ').trim(),
      currency: amount?.[1] ?? '',
      amount: amount ? Number(amount[2]) : null,
      reference: lines[9] || '',
      remittance: lines[10] || '',
    };
  }
  return { type: 'text', text };
}

/** CSV of the scan history, quoted for Excel. */
export function historyCsv(items, headers) {
  const quote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const rows = [headers.map(quote).join(',')];
  for (const item of items) rows.push([item.time.toISOString(), item.formatLabel, item.text].map(quote).join(','));
  return `\uFEFF${rows.join('\r\n')}`;
}
