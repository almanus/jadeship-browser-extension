/**
 * Reads what a FindQC page already shows you (its visible text + image urls) into a
 * small snapshot. Nothing here talks to FindQC: it runs on pages you open yourself.
 * FindQC's layout can change at any time, so every field is optional.
 */
import type { FindqcSellerSnapshot, FindqcSnapshot, Mention, OutfitIdea } from './types';

const PLATFORMS = /^(TAOBAO|TMALL|1688|WEIDIAN)$/i;
const SLOTS = /^(Top|Tops|Bottom|Bottoms|Footwear|Shoes|Outerwear|Layer|Accessory|Accessories|Bag|Hat)$/i;
const NUM = /^\d+(\.\d+)?$/;

function lines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

function avg(values: number[]): number | undefined {
  if (!values.length) return undefined;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
}

function idx(ls: string[], re: RegExp, from = 0) {
  for (let i = from; i < ls.length; i += 1) if (re.test(ls[i])) return i;
  return -1;
}

export function cleanIntelligence(s: string): string {
  return s
    .replace(/\s*(\.\.\.|…)?\s*see (more|less)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseOutfits(ls: string[]): OutfitIdea[] {
  const start = idx(ls, /^Outfit Ideas$/i);
  if (start < 0) return [];
  let end = idx(ls, /^(Recently Viewed|You may also like|Similar items|Related)/i, start + 1);
  if (end < 0) end = ls.length;
  const out: OutfitIdea[] = [];
  let i = start + 1;
  while (i < end) {
    if (/^Explore styles/i.test(ls[i])) {
      i += 1;
    } else if (i + 2 < end && SLOTS.test(ls[i + 1]) && !SLOTS.test(ls[i])) {
      const idea: OutfitIdea = { style: ls[i], pieces: [] };
      let j = i + 1;
      while (j + 1 < end && SLOTS.test(ls[j])) {
        idea.pieces.push({ slot: ls[j], name: ls[j + 1] });
        j += 2;
      }
      out.push(idea);
      i = j;
    } else {
      i += 1;
    }
    if (out.length >= 12) break;
  }
  return out;
}

export function parseFindqcItem(
  text: string,
  imageUrls: string[],
  meta: { mallType: string; id: string; url: string; key: string }
): FindqcSnapshot {
  const ls = lines(text);
  const snap: FindqcSnapshot = { ...meta, tags: [], qcImages: [], outfits: [], savedAt: Date.now() };

  const vi = idx(ls, /^VISIT SELLER$/i);
  if (vi >= 2) {
    let p = vi - 1;
    const rating = NUM.test(ls[p]) ? ls[p--] : undefined;
    const platform = PLATFORMS.test(ls[p]) ? ls[p--] : undefined;
    const name = ls[p];
    if (name && name.length <= 80 && !/^(Raw Link|Find similar)$/i.test(name)) snap.seller = { name, rating, platform };
    const title = ls[vi + 1];
    if (title && title.length > 3) snap.title = title;
    const priceAt = idx(ls, /^[$€£¥]\s?[\d.,]+$/, vi + 1);
    if (priceAt > 0 && priceAt < vi + 6) snap.price = ls[priceAt];
  }

  const pi = idx(ls, /^PRODUCT INTELLIGENCE$/i);
  if (pi >= 0 && ls[pi + 1]) {
    snap.intelligence = cleanIntelligence(ls[pi + 1]);
    for (let i = pi + 2; i < Math.min(ls.length, pi + 12); i += 1) {
      if (/^(REAL BUYER REVIEW|View on|Other Agents|VERIFIED ASSETS|Premium QC)/i.test(ls[i])) break;
      if (ls[i].length <= 32) snap.tags.push(ls[i]);
    }
  }

  const ri = idx(ls, /^REAL BUYER REVIEW$/i);
  if (ri >= 0) {
    const rating = NUM.test(ls[ri + 1] ?? '') ? ls[ri + 1] : undefined;
    const count = /^\(\d+\)$/.test(ls[ri + 2] ?? '') ? ls[ri + 2].replace(/[()]/g, '') : undefined;
    const t = ls[ri + (count ? 3 : 2)];
    snap.review = { rating, count, text: t && !/^View on/i.test(t) ? t.slice(0, 400) : undefined };
  }

  // Only look at the item's own area, not the "Recently viewed" strip at the bottom.
  let mainEnd = idx(ls, /^(Outfit Ideas|Recently Viewed)$/i);
  if (mainEnd < 0) mainEnd = ls.length;
  const main = ls.slice(0, mainEnd).join('\n');
  const verifiedAt = idx(ls, /^VERIFIED ASSETS$/i);
  const head = ls.slice(0, verifiedAt > 0 ? verifiedAt : mainEnd).join('\n');
  const karma = head.match(/karma\s*(\d+)/i);
  if (karma) snap.karma = Number(karma[1]);
  const assets = main.match(/(\d+)\s+Assets/i);
  if (assets) snap.premiumQcCount = Number(assets[1]);
  snap.avgDispatchDays = avg(Array.from(main.matchAll(/Dispatch\s+([\d.]+)d/gi), (m) => Number(m[1])));
  snap.avgTransitDays = avg(Array.from(main.matchAll(/Transit\s+([\d.]+)d/gi), (m) => Number(m[1])));

  snap.outfits = parseOutfits(ls);
  snap.qcImages = pickQcImages(imageUrls);
  snap.karmaMentions = parseKarma(text, snap.savedAt, [], meta.url);
  return snap;
}

export function pickQcImages(urls: string[], max = 12): string[] {
  const out: string[] = [];
  for (const u of urls) {
    if (!/^https:\/\/[a-z0-9.-]*findqc\.com\/(qcimage|qcwk|gbs|ultraQcImage)\//i.test(u)) continue;
    const small = u.replace(/_\d+x\d+q\d+\.webp$/i, '_400x400q50.webp');
    if (!out.includes(small)) out.push(small);
    if (out.length >= max) break;
  }
  return out;
}

export function parseFindqcSeller(text: string, docTitle: string, url: string): FindqcSellerSnapshot | null {
  const name = docTitle.split(/\s+-\s+(T1688|TB|TAOBAO|WD|WEIDIAN|TMALL)\b/i)[0].replace(/\s*\|\s*Find ?QC.*$/i, '').trim();
  if (!name) return null;
  const ls = lines(text);
  const at = ls.findIndex((l) => l === name);
  const rating = at >= 0 ? ls.slice(at + 1, at + 6).find((l) => NUM.test(l) && Number(l) <= 5) : undefined;
  const si = idx(ls, /^SELLER INTELLIGENCE$/i);
  const intelligence = si >= 0 && ls[si + 1] ? cleanIntelligence(ls[si + 1]) : undefined;
  return { name, url, rating, intelligence, savedAt: Date.now() };
}

const UNIT_MS: Record<string, number> = {
  s: 1000, m: 60e3, min: 60e3, h: 3600e3, hr: 3600e3, hour: 3600e3, d: 86400e3, day: 86400e3,
  w: 7 * 86400e3, week: 7 * 86400e3, mo: 30 * 86400e3, month: 30 * 86400e3, y: 365 * 86400e3, yr: 365 * 86400e3, year: 365 * 86400e3,
};

/** "4d ago", "2 weeks ago", "1 month ago" → epoch ms (relative to `now`). */
export function relAgo(s: string, now: number): number | undefined {
  const m = s.match(/(\d+)\s*(mo|min|month|week|year|yr|hour|hr|day|[smhdwy])s?\s*ago/i);
  if (!m) return /just now|today/i.test(s) ? now : undefined;
  const ms = UNIT_MS[m[2].toLowerCase()];
  return ms ? now - Number(m[1]) * ms : undefined;
}

/** FindQC QC image paths often carry the upload date: /qcwk/20261126/… or /gbs/20261021/… */
export function dateFromQcPath(url: string): number | undefined {
  const m = url.match(/\/(20\d{2})(\d{2})(\d{2})\//);
  if (!m) return undefined;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(t) ? undefined : t;
}

const unquote = (s: string) => s.replace(/^["“]+|["”]+$/g, '').replace(/\s*\.\.\.\s*See more"?$/i, '').trim();

/**
 * FindQC's "Karma Reviews" and "Karma Post" blocks: Reddit posts it matched to this item.
 * Reviews:  <initial> | author | · | 4d ago | posted in | Sub | "quote" | ... See more" | "quote"
 * Posts:    <initial> | r/Sub ·1d ago | author | title | score | +1 items
 */
export function parseKarma(text: string, now: number, postLinks: string[] = [], pageUrl = ''): Mention[] {
  const ls = lines(text);
  const out: Mention[] = [];
  const ri = idx(ls, /^Karma Reviews?$/i);
  const pi = idx(ls, /^Karma Posts?$/i);
  const endOf = (from: number) => {
    const e = idx(ls, /^(Karma Posts?|Karma Reviews?|VERIFIED ASSETS|What other items|Content sourced from|Similar|Recently Viewed|Outfit Ideas)/i, from + 1);
    return e < 0 ? Math.min(ls.length, from + 80) : e;
  };
  if (ri >= 0) {
    const end = endOf(ri);
    for (let i = ri + 1; i < end; i += 1) {
      if (ls[i] !== 'posted in' || i < 3) continue;
      const when = ls[i - 1];
      const author = ls[i - 2] === '·' ? ls[i - 3] : ls[i - 2];
      const sub = ls[i + 1] ?? '';
      let quote = '';
      for (let j = i + 2; j < Math.min(end, i + 6); j += 1) {
        if (ls[j] === 'posted in') break;
        if (/^["“]/.test(ls[j])) {
          const q = unquote(ls[j]);
          if (q.length > quote.length) quote = q;
        }
      }
      const created = relAgo(when, now) ?? now;
      if (!quote) continue;
      out.push({
        id: `fqr:${author}:${created}:${quote.slice(0, 20)}`,
        kind: 'comment',
        text: quote.slice(0, 600),
        subreddit: sub.replace(/^r\//, ''),
        author,
        score: 0,
        created,
        permalink: pageUrl,
        source: 'findqc',
      });
    }
  }
  if (pi >= 0) {
    const end = endOf(pi);
    let n = 0;
    for (let i = pi + 1; i < end; i += 1) {
      const m = ls[i].match(/^r\/([A-Za-z0-9_]+)\s*·\s*(.+)$/);
      if (!m) continue;
      const author = ls[i + 1] ?? '';
      const title = ls[i + 2] ?? '';
      const score = /^\d+$/.test(ls[i + 3] ?? '') ? Number(ls[i + 3]) : 0;
      const created = relAgo(m[2], now) ?? now;
      out.push({
        id: `fqp:${author}:${created}:${title.slice(0, 20)}`,
        kind: 'post',
        title,
        text: '',
        subreddit: m[1],
        author,
        score,
        created,
        permalink: postLinks[n] ?? pageUrl,
        source: 'findqc',
      });
      n += 1;
    }
  }
  return out.sort((a, b) => b.created - a.created);
}
