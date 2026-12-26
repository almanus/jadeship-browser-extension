/** Pure helpers for Yupoo stores (*.x.yupoo.com). */

export type YupooPrice = { amount: number; currency: 'CNY' | 'USD' | 'EUR' };

const NUM = '(\\d{2,5}(?:[.,]\\d{1,2})?)';
// Order matters: explicit currency words/symbols first, then Yupoo shorthands (💰260, P260).
const PATTERNS: [RegExp, YupooPrice['currency']][] = [
  [new RegExp(`[¥￥]\\s?${NUM}`, 'i'), 'CNY'],
  [new RegExp(`${NUM}\\s?(?:[¥￥元]|rmb|cny)(?![a-z])`, 'i'), 'CNY'],
  [new RegExp(`(?:rmb|cny)\\s?${NUM}`, 'i'), 'CNY'],
  [new RegExp(`\\$\\s?${NUM}`), 'USD'],
  [new RegExp(`${NUM}\\s?(?:\\$|usd(?![a-z]))`, 'i'), 'USD'],
  [new RegExp(`usd\\s?${NUM}`, 'i'), 'USD'],
  [new RegExp(`€\\s?${NUM}|${NUM}\\s?(?:€|eur(?![a-z]))`, 'i'), 'EUR'],
  [new RegExp(`💰\\s?${NUM}`), 'CNY'],
  [new RegExp(`(?:^|[\\s#【\\[(（|])[Pp]\\s?${NUM}(?![\\d.]|[a-z])`), 'CNY'],
];

/** Price written in an album title, e.g. "#J334 109$ Jordan 3", "¥268 …", "P280 …". */
export function parsePrice(
  title: string | null | undefined
): YupooPrice | null {
  const t = (title ?? '').trim();
  if (!t) return null;
  const hit = PATTERNS.map(([re, currency]) => {
    const m = t.match(re);
    const raw = m && m.slice(1).find(Boolean);
    return raw ? { amount: Number(raw.replace(',', '.')), currency } : null;
  }).find((x) => x && Number.isFinite(x.amount) && x.amount >= 10);
  return hit ?? null;
}

/** Album id from an album URL or path ("/albums/89014425?uid=1" → "89014425"). */
export function albumIdFrom(href: string | null | undefined): string | null {
  const m = (href ?? '').match(/\/albums\/(\d{4,})/);
  return m ? m[1] : null;
}

/** Store slug from a Yupoo host ("evakicks.x.yupoo.com" → "evakicks"). */
export function storeFrom(host: string): string | null {
  const m = host.toLowerCase().match(/^([a-z0-9-]+)\.x\.yupoo\.com$/);
  return m ? m[1] : null;
}

/** Shareable album link without Yupoo's tracking params (uid, referrercate, isSubCate…). */
export function cleanAlbumUrl(href: string): string {
  try {
    const u = new URL(href);
    const id = albumIdFrom(u.pathname);
    if (id) return `${u.origin}/albums/${id}`;
    ['uid', 'isSubCate', 'referrercate', 'navSource', 'from'].forEach((k) =>
      u.searchParams.delete(k)
    );
    return u.href;
  } catch {
    return href;
  }
}

/** Dark mode setting → on/off right now. "auto" = system is dark, or it's night (20:00–07:00). */
export function darkNow(
  mode: string,
  systemDark: boolean,
  hour: number
): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return systemDark || hour >= 20 || hour < 7;
}

/** Keep at most `max` ids, newest last. */
export function rememberId(list: string[], id: string, max = 3000): string[] {
  const next = list.filter((x) => x !== id);
  next.push(id);
  return next.length > max ? next.slice(next.length - max) : next;
}
