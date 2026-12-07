/**
 * Jadeship item pages (jadeship.com/item/<marketplace>/<id>) are public, server-rendered HTML.
 * The page embeds the whole sales feed (price + time of every recorded sale), which gives us
 * sales stats and price history without any private API.
 */
import { normMarketplace } from '../insights/keys';
import type { ItemRef } from '../insights/types';
import { cached, getText } from './http';

export type Sale = { price: number; t: number };

export type JadeshipItem = {
  url: string;
  title?: string;
  thumbnail?: string;
  priceCny?: number;
  priceUsd?: number;
  rank?: number;
  totalSales?: number;
  firstSale?: string;
  latestSale?: string;
  spreadsheets?: number;
  qcCount?: number;
  uufindsId?: string;
  weightGrams?: number;
  sales: Sale[];
};

const unescape = (s: string) => s.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
const num = (s?: string) => (s === undefined ? undefined : Number(s.replace(/,/g, '')));

export function parseJadeshipHtml(html: string, url: string): JadeshipItem {
  const out: JadeshipItem = { url, sales: [] };
  const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
  out.totalSales = num(desc.match(/Sold:\s*([\d,]+)/)?.[1]);
  out.rank = num(desc.match(/#([\d,]+) most popular/)?.[1]);
  out.priceCny = num(desc.match(/¥([\d.,]+)/)?.[1]);
  out.spreadsheets = num(desc.match(/Listed in ([\d,]+) spreadsheet/)?.[1]);

  const title = html.match(/<title>([^<|]+?)\s*\|\s*JadeShip/i)?.[1];
  if (title) out.title = title.trim();

  const qc = html.match(/(\d[\d,]*)<!-- --> QC pics available/);
  if (qc) out.qcCount = num(qc[1]);
  out.uufindsId = html.match(/uufinds\.com\/goodItemDetail\/qc\/(\d+)/)?.[1];

  const first = html.match(/First sale: <!-- -->([^<]+)</);
  const latest = html.match(/Latest sale:<!-- --> <!-- -->([^<]+)</);
  if (first) out.firstSale = first[1].trim();
  if (latest) out.latestSale = latest[1].trim();
  if (out.totalSales === undefined) out.totalSales = num(html.match(/Total sales: <!-- -->([\d,]+)/)?.[1]);

  out.priceUsd = num(desc.match(/\/\$([\d.,]+)/)?.[1]);

  // Embedded RSC payload (escaped JSON inside a script).
  const payload = unescape(html);
  const thumb = payload.match(/"thumbnailUrl":"(https:[^"]+)"/)?.[1];
  if (thumb) out.thumbnail = thumb;
  const weight = payload.match(/"weight":(\d+(?:\.\d+)?)/)?.[1];
  if (weight && Number(weight) > 0) out.weightGrams = Number(weight);

  const feed = payload.match(/"feed":\[(.*?)\]/s)?.[1] ?? '';
  for (const m of feed.matchAll(/"price":([\d.]+),"goodsOrderTime":"\$D([^"]+)"/g)) {
    const t = Date.parse(m[2]);
    if (!Number.isNaN(t)) out.sales.push({ price: Number(m[1]), t });
  }
  out.sales.sort((a, b) => a.t - b.t);
  return out;
}

export function jadeshipUrl(item: ItemRef) {
  return `https://www.jadeship.com/item/${normMarketplace(item.marketplace)}/${encodeURIComponent(item.id)}`;
}

export function getJadeshipItem(item: ItemRef, force = false): Promise<JadeshipItem | null> {
  const url = jadeshipUrl(item);
  return cached(`jadeship:${item.marketplace}:${item.id}`, 6 * 3600 * 1000, async () => {
    const html = await getText(url, { timeoutMs: 15000, retries: 1 });
    const parsed = parseJadeshipHtml(html, url);
    // Unknown items still render a page; treat "nothing found" as null.
    return parsed.totalSales === undefined && !parsed.title && !parsed.sales.length ? null : parsed;
  }, force);
}

/** Sales per month for the last `months` months (oldest → newest). */
export function salesByMonth(sales: Sale[], months = 12, now = Date.now()): { label: string; count: number }[] {
  const d = new Date(now);
  const buckets: { label: string; count: number; y: number; m: number }[] = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    buckets.push({ label: x.toLocaleString('en', { month: 'short' }), count: 0, y: x.getFullYear(), m: x.getMonth() });
  }
  for (const s of sales) {
    const x = new Date(s.t);
    const b = buckets.find((k) => k.y === x.getFullYear() && k.m === x.getMonth());
    if (b) b.count += 1;
  }
  return buckets.map(({ label, count }) => ({ label, count }));
}
