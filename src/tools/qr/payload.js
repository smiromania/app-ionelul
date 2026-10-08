/**
 * What goes inside the QR code for each content type. These are the formats
 * phone cameras recognise: WIFI:, mailto:, tel:, SMSTO:, vCard 3.0 and
 * iCalendar VEVENT.
 */

export const CONTENT_TYPES = ['url', 'text', 'wifi', 'email', 'phone', 'sms', 'vcard', 'location', 'event'];

export const DEFAULT_FIELDS = {
  url: { url: '' },
  text: { text: '' },
  wifi: { ssid: '', password: '', security: 'WPA', hidden: false },
  email: { to: '', subject: '', body: '' },
  phone: { phone: '' },
  sms: { phone: '', message: '' },
  vcard: {
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    company: '',
    title: '',
    website: '',
    street: '',
    city: '',
    zip: '',
    country: '',
  },
  location: { lat: '', lng: '' },
  event: { title: '', start: '', end: '', location: '', description: '' },
};

/** Wi-Fi fields escape \ ; , : and " with a backslash. */
const wifiEscape = (value) => value.replace(/([\\;,:"])/g, '\\$1');

/** vCard / iCalendar text escaping. */
const cardEscape = (value) => value.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');

const digits = (value) => value.replace(/[^\d+]/g, '');

/** "2026-10-08T14:30" (datetime-local) -> "20261008T143000" (floating local time). */
const icsDate = (value) => (value ? `${value.replace(/[-:]/g, '')}00`.slice(0, 15) : '');

/**
 * Builds the encoded string, or '' when the required fields are empty.
 *
 * @param {string} type  One of CONTENT_TYPES.
 * @param {object} f     Fields for that type (see DEFAULT_FIELDS).
 */
export function buildPayload(type, f) {
  switch (type) {
    case 'url': {
      const url = f.url.trim();
      if (!url) return '';
      // Without a scheme most scanners treat it as plain text.
      return /^[a-z][a-z\d+.-]*:/i.test(url) ? url : `https://${url}`;
    }
    case 'text':
      return f.text;
    case 'wifi': {
      if (!f.ssid) return '';
      const parts = [`T:${f.security === 'nopass' ? 'nopass' : f.security}`, `S:${wifiEscape(f.ssid)}`];
      if (f.security !== 'nopass') parts.push(`P:${wifiEscape(f.password)}`);
      if (f.hidden) parts.push('H:true');
      return `WIFI:${parts.join(';')};;`;
    }
    case 'email': {
      const to = f.to.trim();
      if (!to) return '';
      const query = [
        f.subject && `subject=${encodeURIComponent(f.subject)}`,
        f.body && `body=${encodeURIComponent(f.body)}`,
      ].filter(Boolean);
      return `mailto:${to}${query.length ? `?${query.join('&')}` : ''}`;
    }
    case 'phone':
      return digits(f.phone) ? `tel:${digits(f.phone)}` : '';
    case 'sms':
      return digits(f.phone) ? `SMSTO:${digits(f.phone)}:${f.message}` : '';
    case 'vcard': {
      const name = [f.firstName, f.lastName].map((s) => s.trim()).filter(Boolean).join(' ');
      if (!name && !f.company && !f.phone && !f.email) return '';
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `N:${cardEscape(f.lastName)};${cardEscape(f.firstName)};;;`,
        `FN:${cardEscape(name || f.company)}`,
        f.company && `ORG:${cardEscape(f.company)}`,
        f.title && `TITLE:${cardEscape(f.title)}`,
        f.phone && `TEL;TYPE=CELL:${digits(f.phone)}`,
        f.email && `EMAIL:${f.email.trim()}`,
        f.website && `URL:${f.website.trim()}`,
        (f.street || f.city || f.zip || f.country) &&
          `ADR;TYPE=WORK:;;${cardEscape(f.street)};${cardEscape(f.city)};;${cardEscape(f.zip)};${cardEscape(f.country)}`,
        'END:VCARD',
      ];
      return lines.filter(Boolean).join('\n');
    }
    case 'location': {
      const lat = Number.parseFloat(f.lat);
      const lng = Number.parseFloat(f.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return '';
      // A maps link opens everywhere; iPhone cameras ignore geo: URIs.
      return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    }
    case 'event': {
      if (!f.title || !f.start) return '';
      const lines = [
        'BEGIN:VEVENT',
        `SUMMARY:${cardEscape(f.title)}`,
        `DTSTART:${icsDate(f.start)}`,
        f.end && `DTEND:${icsDate(f.end)}`,
        f.location && `LOCATION:${cardEscape(f.location)}`,
        f.description && `DESCRIPTION:${cardEscape(f.description)}`,
        'END:VEVENT',
      ];
      return lines.filter(Boolean).join('\n');
    }
    default:
      return '';
  }
}
