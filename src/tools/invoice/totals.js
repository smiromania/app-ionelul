/** Money maths for the invoice form and the PDF. */

/** Line and invoice totals; VAT is rounded per rate, as invoices are checked. */
export function computeTotals(items) {
  const lines = items.map((item) => {
    const net = round2((Number(item.qty) || 0) * (Number(item.price) || 0));
    return { net, rate: Number(item.vat) || 0 };
  });
  const byRate = new Map();
  for (const { net, rate } of lines) byRate.set(rate, (byRate.get(rate) ?? 0) + net);
  const breakdown = [...byRate.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([rate, base]) => ({ rate, base: round2(base), vat: round2((base * rate) / 100) }));
  const net = round2(breakdown.reduce((sum, row) => sum + row.base, 0));
  const vat = round2(breakdown.reduce((sum, row) => sum + row.vat, 0));
  return { lines, breakdown, net, vat, total: round2(net + vat) };
}

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
