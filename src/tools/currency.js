/**
 * Exchange rates: European Central Bank reference rates through the Frankfurter
 * API (a plain GET, nothing about the visitor is sent). The last good answer is
 * kept in this browser, so rates still show when the connection drops.
 */
const URL = 'https://api.frankfurter.dev/v2/rates?base=EUR';
const KEY = 'currency.rates.v1';
const FRESH_MS = 6 * 60 * 60 * 1000;

/** Currencies shown first in the lists. */
export const POPULAR = ['RON', 'EUR', 'USD', 'GBP', 'CHF', 'HUF', 'PLN', 'CZK', 'SEK', 'NOK', 'DKK', 'TRY', 'JPY', 'CNY', 'CAD', 'AUD'];

function readCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(KEY));
    return cached?.rates?.EUR === 1 ? cached : null;
  } catch {
    return null;
  }
}

/** { rates: { EUR: 1, USD: 1.1, ... }, date: 'YYYY-MM-DD', stale: boolean }; throws when there are no rates at all. */
export async function loadRates() {
  const cached = readCache();
  if (cached && Date.now() - cached.fetched < FRESH_MS) return { rates: cached.rates, date: cached.date, stale: false };
  try {
    const response = await fetch(URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const list = await response.json();
    const rates = { EUR: 1 };
    let date = '';
    for (const item of list) {
      rates[item.quote] = item.rate;
      if (item.date > date) date = item.date;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify({ rates, date, fetched: Date.now() }));
    } catch {
      // Storage can be blocked; the rates still work for this visit.
    }
    return { rates, date, stale: false };
  } catch (error) {
    if (cached) return { rates: cached.rates, date: cached.date, stale: true };
    throw error;
  }
}

/** A currency's name in `locale`, falling back to its code. */
export function currencyName(code, locale) {
  try {
    return new Intl.DisplayNames(locale, { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}
