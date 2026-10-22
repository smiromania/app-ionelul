/**
 * Packaged food by barcode from Open Food Facts (open database, ODbL): one
 * public GET with only the product code, listed in the CSP in public/_headers.
 * Nothing about the person is sent.
 */
const API = 'https://world.openfoodfacts.org/api/v2/product/';

/** EAN-8, UPC-A, EAN-13 or GTIN-14: digits only. */
export const isFoodBarcode = (code) => /^\d{8}$|^\d{12,14}$/.test(code);

const number = (value) =>
  typeof value === 'number' && Number.isFinite(value)
    ? value
    : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))
      ? Number(value)
      : null;

/**
 * @returns {Promise<null | { code: string, name: string, brand: string, kcal: number, protein: number, carbs: number, fat: number, fiber: number, serving: number | null }>}
 *   values per 100 g (or 100 ml); null when the product is unknown or has no energy value
 */
export async function lookupBarcode(code, locale = 'en', { fetch: get = globalThis.fetch } = {}) {
  if (!isFoodBarcode(code)) return null;
  const fields = ['code', 'product_name', `product_name_${locale}`, 'product_name_en', 'brands', 'serving_quantity', 'nutriments'].join(
    ',',
  );
  const response = await get(`${API}${code}.json?fields=${fields}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (data.status !== 1 || !data.product) return null;
  const { product } = data;
  const n = product.nutriments ?? {};
  // Some products only give kilojoules.
  const kj = number(n['energy-kj_100g']) ?? number(n.energy_100g);
  const kcal = number(n['energy-kcal_100g']) ?? (kj == null ? null : kj / 4.184);
  if (kcal == null) return null;
  return {
    code,
    name: (product[`product_name_${locale}`] || product.product_name || product.product_name_en || '').trim() || code,
    brand: (product.brands ?? '').split(',')[0].trim(),
    kcal,
    protein: number(n.proteins_100g) ?? 0,
    carbs: number(n.carbohydrates_100g) ?? 0,
    fat: number(n.fat_100g) ?? 0,
    fiber: number(n.fiber_100g) ?? 0,
    serving: number(product.serving_quantity) || null,
  };
}
