import { kvGet, kvSet } from './kv';

export const CURRENCIES: { code: string; label: string }[] = [
  { code: 'EUR', label: 'Euro' },
  { code: 'USD', label: 'US Dollar' },
  { code: 'GBP', label: 'British Pound' },
  { code: 'CAD', label: 'Canadian Dollar' },
  { code: 'AUD', label: 'Australian Dollar' },
  { code: 'PLN', label: 'Polish Złoty' },
  { code: 'SEK', label: 'Swedish Krona' },
  { code: 'NOK', label: 'Norwegian Krone' },
  { code: 'DKK', label: 'Danish Krone' },
  { code: 'CHF', label: 'Swiss Franc' },
  { code: 'CZK', label: 'Czech Koruna' },
  { code: 'HUF', label: 'Hungarian Forint' },
  { code: 'RON', label: 'Romanian Leu' },
  { code: 'BRL', label: 'Brazilian Real' },
  { code: 'MXN', label: 'Mexican Peso' },
  { code: 'JPY', label: 'Japanese Yen' },
  { code: 'KRW', label: 'Korean Won' },
  { code: 'SGD', label: 'Singapore Dollar' },
  { code: 'AED', label: 'UAE Dirham' },
  { code: 'TRY', label: 'Turkish Lira' },
];

export type Rates = { ts: number; rates: Record<string, number> };
const MAX_AGE = 12 * 60 * 60 * 1000;

/** CNY → everything. Cached for 12h; falls back to the stale cache when offline. */
export async function getRates(force = false): Promise<Rates | null> {
  const { almRates } = await kvGet({ almRates: null as Rates | null });
  if (!force && almRates && Date.now() - almRates.ts < MAX_AGE) return almRates;
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/CNY');
    const data = await res.json();
    if (data?.result === 'success' && data.rates) {
      const fresh: Rates = { ts: Date.now(), rates: data.rates };
      await kvSet({ almRates: fresh });
      return fresh;
    }
  } catch (e) {
    console.debug('[almanus] rate fetch failed', e);
  }
  return almRates;
}

export function convert(amount: number, from: string, to: string, rates: Record<string, number>) {
  const f = from === 'CNY' ? 1 : rates[from];
  const t = to === 'CNY' ? 1 : rates[to];
  if (!f || !t) return NaN;
  return (amount / f) * t;
}

export function fmt(n: number, code: string) {
  if (!Number.isFinite(n)) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: code, maximumFractionDigits: 2 }).format(n);
  } catch {
    return `${n.toFixed(2)} ${code}`;
  }
}
