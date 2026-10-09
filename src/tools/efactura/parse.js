/**
 * e-Factura (ANAF, CIUS-RO) = UBL 2.1 Invoice / CreditNote XML. This turns
 * one into a plain object for display and PDF output, and checks that its
 * totals add up. Elements are matched by local name, so namespace prefixes
 * (cac:, cbc:, ubl:...) don't matter.
 */

/** Direct children with this local name. */
const children = (el, name) => (el ? [...el.children].filter((c) => c.localName === name) : []);

/** Follows a path of local names through direct children; returns the first match. */
function child(el, ...path) {
  let node = el;
  for (const name of path) {
    node = children(node, name)[0];
    if (!node) return null;
  }
  return node;
}

const text = (el, ...path) => child(el, ...path)?.textContent.trim() ?? '';
const num = (el, ...path) => {
  const value = text(el, ...path);
  return value === '' ? null : Number(value);
};

/** UN/ECE Recommendation 20 unit codes seen most on Romanian invoices. */
export const UNIT_CODES = {
  H87: 'buc', C62: 'buc', EA: 'buc', XPP: 'buc', KGM: 'kg', GRM: 'g', TNE: 't', MTR: 'm', MTK: 'm²', MTQ: 'm³',
  LTR: 'l', MLT: 'ml', HUR: 'oră', DAY: 'zi', MON: 'lună', ANN: 'an', MIN: 'min', SET: 'set', PR: 'pereche',
  KWH: 'kWh', KMT: 'km', BX: 'cutie', XBX: 'cutie', PK: 'pachet', XPK: 'pachet', ACT: 'activitate', E48: 'serviciu',
};

/** VAT category codes (UNCL5305). */
export const TAX_CATEGORIES = ['S', 'Z', 'E', 'AE', 'K', 'G', 'O', 'L', 'M'];

/** Payment means (UNCL4461) commonly used. */
export const PAYMENT_MEANS = ['1', '10', '20', '30', '31', '42', '48', '49', '57', '58', '59', '68', '97'];

/** Invoice type codes (UNCL1001) allowed in RO e-Factura. */
export const TYPE_CODES = ['380', '381', '384', '389', '751'];

/** ISO 3166-2:RO county codes, as used in cbc:CountrySubentity. */
const COUNTIES = {
  'RO-AB': 'Alba', 'RO-AG': 'Argeș', 'RO-AR': 'Arad', 'RO-B': 'București', 'RO-BC': 'Bacău', 'RO-BH': 'Bihor',
  'RO-BN': 'Bistrița-Năsăud', 'RO-BR': 'Brăila', 'RO-BT': 'Botoșani', 'RO-BV': 'Brașov', 'RO-BZ': 'Buzău',
  'RO-CJ': 'Cluj', 'RO-CL': 'Călărași', 'RO-CS': 'Caraș-Severin', 'RO-CT': 'Constanța', 'RO-CV': 'Covasna',
  'RO-DB': 'Dâmbovița', 'RO-DJ': 'Dolj', 'RO-GJ': 'Gorj', 'RO-GL': 'Galați', 'RO-GR': 'Giurgiu', 'RO-HD': 'Hunedoara',
  'RO-HR': 'Harghita', 'RO-IF': 'Ilfov', 'RO-IL': 'Ialomița', 'RO-IS': 'Iași', 'RO-MH': 'Mehedinți', 'RO-MM': 'Maramureș',
  'RO-MS': 'Mureș', 'RO-NT': 'Neamț', 'RO-OT': 'Olt', 'RO-PH': 'Prahova', 'RO-SB': 'Sibiu', 'RO-SJ': 'Sălaj',
  'RO-SM': 'Satu Mare', 'RO-SV': 'Suceava', 'RO-TL': 'Tulcea', 'RO-TM': 'Timiș', 'RO-TR': 'Teleorman', 'RO-VL': 'Vâlcea',
  'RO-VN': 'Vrancea', 'RO-VS': 'Vaslui',
};

function address(el) {
  if (!el) return null;
  const county = text(el, 'CountrySubentity');
  return {
    street: text(el, 'StreetName'),
    additional: text(el, 'AdditionalStreetName'),
    line: text(el, 'AddressLine', 'Line'),
    city: text(el, 'CityName'),
    county: COUNTIES[county.toUpperCase()] ?? county,
    zip: text(el, 'PostalZone'),
    country: text(el, 'Country', 'IdentificationCode'),
  };
}

function party(el) {
  const p = child(el, 'Party');
  if (!p) return null;
  // VAT number (CUI with RO prefix) vs. other tax IDs.
  const taxSchemes = children(p, 'PartyTaxScheme').map((scheme) => ({
    id: text(scheme, 'CompanyID'),
    scheme: text(scheme, 'TaxScheme', 'ID'),
  }));
  const vat = taxSchemes.find((s) => s.scheme === 'VAT')?.id ?? taxSchemes[0]?.id ?? '';
  return {
    name: text(p, 'PartyLegalEntity', 'RegistrationName') || text(p, 'PartyName', 'Name'),
    tradeName: text(p, 'PartyName', 'Name'),
    vat,
    // Romanian "Nr. Reg. Com." or the CUI for companies without VAT registration.
    companyId: text(p, 'PartyLegalEntity', 'CompanyID'),
    legalInfo: text(p, 'PartyLegalEntity', 'CompanyLegalForm'),
    address: address(child(p, 'PostalAddress')),
    contact: {
      name: text(p, 'Contact', 'Name'),
      phone: text(p, 'Contact', 'Telephone'),
      email: text(p, 'Contact', 'ElectronicMail'),
    },
  };
}

function allowanceCharge(el) {
  return {
    charge: text(el, 'ChargeIndicator') === 'true',
    reason: text(el, 'AllowanceChargeReason') || text(el, 'AllowanceChargeReasonCode'),
    amount: num(el, 'Amount') ?? 0,
    taxCode: text(el, 'TaxCategory', 'ID'),
    taxPercent: num(el, 'TaxCategory', 'Percent'),
  };
}

/**
 * @param {string} xml
 * @returns {object} The invoice model.
 * @throws when it isn't a UBL Invoice or CreditNote.
 */
export function parseEFactura(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('not-xml');
  const root = doc.documentElement;
  if (root.localName !== 'Invoice' && root.localName !== 'CreditNote') throw new Error('not-invoice');
  const credit = root.localName === 'CreditNote';
  const currency = text(root, 'DocumentCurrencyCode');

  const lines = children(root, credit ? 'CreditNoteLine' : 'InvoiceLine').map((line) => {
    const quantityEl = child(line, credit ? 'CreditedQuantity' : 'InvoicedQuantity');
    const item = child(line, 'Item');
    return {
      id: text(line, 'ID'),
      name: text(item, 'Name'),
      description: text(item, 'Description'),
      sellerId: text(item, 'SellersItemIdentification', 'ID'),
      quantity: Number(quantityEl?.textContent ?? 0),
      unitCode: quantityEl?.getAttribute('unitCode') ?? '',
      price: num(line, 'Price', 'PriceAmount') ?? 0,
      baseQuantity: num(line, 'Price', 'BaseQuantity') ?? 1,
      total: num(line, 'LineExtensionAmount') ?? 0,
      taxCode: text(item, 'ClassifiedTaxCategory', 'ID'),
      taxPercent: num(item, 'ClassifiedTaxCategory', 'Percent'),
      note: text(line, 'Note'),
      allowances: children(line, 'AllowanceCharge').map(allowanceCharge),
    };
  });

  // The TaxTotal in the document currency (a second one may hold RON for foreign-currency invoices).
  const taxTotals = children(root, 'TaxTotal');
  const taxTotal =
    taxTotals.find((t) => child(t, 'TaxAmount')?.getAttribute('currencyID') === currency) ?? taxTotals[0] ?? null;
  const taxInAccounting = taxTotals.find((t) => t !== taxTotal);

  const monetary = child(root, 'LegalMonetaryTotal');
  const payment = child(root, 'PaymentMeans');

  return {
    credit,
    number: text(root, 'ID'),
    typeCode: text(root, credit ? 'CreditNoteTypeCode' : 'InvoiceTypeCode'),
    issueDate: text(root, 'IssueDate'),
    dueDate: text(root, 'DueDate') || text(root, 'PaymentMeans', 'PaymentDueDate'),
    taxPointDate: text(root, 'TaxPointDate'),
    currency,
    taxCurrency: text(root, 'TaxCurrencyCode'),
    notes: children(root, 'Note').map((note) => note.textContent.trim()).filter(Boolean),
    buyerReference: text(root, 'BuyerReference'),
    orderReference: text(root, 'OrderReference', 'ID'),
    contractReference: text(root, 'ContractDocumentReference', 'ID'),
    billingReference: text(root, 'BillingReference', 'InvoiceDocumentReference', 'ID'),
    period: { start: text(root, 'InvoicePeriod', 'StartDate'), end: text(root, 'InvoicePeriod', 'EndDate') },
    supplier: party(child(root, 'AccountingSupplierParty')),
    customer: party(child(root, 'AccountingCustomerParty')),
    delivery: {
      date: text(root, 'Delivery', 'ActualDeliveryDate'),
      address: address(child(root, 'Delivery', 'DeliveryLocation', 'Address')),
    },
    payment: {
      code: text(payment, 'PaymentMeansCode'),
      id: text(payment, 'PaymentID'),
      accounts: children(payment, 'PayeeFinancialAccount').map((account) => ({
        iban: text(account, 'ID'),
        name: text(account, 'Name'),
        bank: text(account, 'FinancialInstitutionBranch', 'ID'),
      })),
      terms: text(root, 'PaymentTerms', 'Note'),
    },
    allowances: children(root, 'AllowanceCharge').map(allowanceCharge),
    taxSubtotals: children(taxTotal, 'TaxSubtotal').map((sub) => ({
      taxable: num(sub, 'TaxableAmount') ?? 0,
      tax: num(sub, 'TaxAmount') ?? 0,
      code: text(sub, 'TaxCategory', 'ID'),
      percent: num(sub, 'TaxCategory', 'Percent'),
      exemption: text(sub, 'TaxCategory', 'TaxExemptionReason') || text(sub, 'TaxCategory', 'TaxExemptionReasonCode'),
    })),
    taxTotal: num(taxTotal, 'TaxAmount') ?? 0,
    taxInAccounting: taxInAccounting
      ? { amount: num(taxInAccounting, 'TaxAmount'), currency: child(taxInAccounting, 'TaxAmount').getAttribute('currencyID') }
      : null,
    totals: {
      lines: num(monetary, 'LineExtensionAmount') ?? 0,
      taxExclusive: num(monetary, 'TaxExclusiveAmount') ?? 0,
      taxInclusive: num(monetary, 'TaxInclusiveAmount') ?? 0,
      allowances: num(monetary, 'AllowanceTotalAmount') ?? 0,
      charges: num(monetary, 'ChargeTotalAmount') ?? 0,
      prepaid: num(monetary, 'PrepaidAmount') ?? 0,
      rounding: num(monetary, 'PayableRoundingAmount') ?? 0,
      payable: num(monetary, 'PayableAmount') ?? 0,
    },
    lines,
  };
}

const close = (a, b) => Math.abs(a - b) < 0.011;

/**
 * Arithmetic checks a reader would do by hand (EN 16931 BR-CO rules).
 * @returns {Array<{ rule: string, expected: number, actual: number }>} failures
 */
export function checkTotals(invoice) {
  const t = invoice.totals;
  const issues = [];
  const check = (rule, expected, actual) => {
    if (!close(expected, actual)) issues.push({ rule, expected: Math.round(expected * 100) / 100, actual });
  };
  check('lines', invoice.lines.reduce((sum, line) => sum + line.total, 0), t.lines);
  const docAllowances = invoice.allowances.filter((a) => !a.charge).reduce((sum, a) => sum + a.amount, 0);
  const docCharges = invoice.allowances.filter((a) => a.charge).reduce((sum, a) => sum + a.amount, 0);
  check('taxExclusive', t.lines - docAllowances + docCharges, t.taxExclusive);
  check('tax', invoice.taxSubtotals.reduce((sum, sub) => sum + sub.tax, 0), invoice.taxTotal);
  check('taxInclusive', t.taxExclusive + invoice.taxTotal, t.taxInclusive);
  check('payable', t.taxInclusive - t.prepaid + t.rounding, t.payable);
  return issues;
}

/**
 * Pulls invoice XML out of what ANAF hands out: a bare .xml, or the .zip
 * from SPV that holds the invoice plus a signature file (semnatura_*.xml).
 *
 * @returns {Promise<Array<{ name: string, xml: string }>>}
 */
export async function extractInvoices(file) {
  const isZip = /\.zip$/i.test(file.name) || file.type === 'application/zip' || file.type === 'application/x-zip-compressed';
  if (!isZip) return [{ name: file.name, xml: await file.text() }];
  const { unzipSync, strFromU8 } = await import('fflate');
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  return Object.entries(entries)
    .filter(([name]) => /\.xml$/i.test(name) && !/semnatura|signature/i.test(name))
    .map(([name, bytes]) => ({ name: `${file.name.replace(/\.zip$/i, '')}/${name}`, xml: strFromU8(bytes) }));
}
