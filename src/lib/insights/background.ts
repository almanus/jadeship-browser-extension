/**
 * Service-worker side of the sidebar and toolbar:
 *  alm:insights  Reddit mentions (+ FindQC karma), seller, FindQC snapshot, QC media
 *  alm:stats     item stats for the toolbar popover (Jadeship, UUFinds, FindQC, Reddit)
 *  alm:qcLink    UUFinds id for "open QC on UUFinds"
 *  alm:dev       Dev-tab probes
 */
import { clearCache, recentFetches } from '../providers/http';
import { getDoppelAgents } from '../providers/doppel';
import { getJadeshipItem } from '../providers/jadeship';
import { getUufindsDetail, getUufindsSummary, getUufindsVideos } from '../providers/uufinds';
import { kvGet, kvSet } from '../tools/kv';
import { mediaFromFindqc, mediaFromMentions, mediaFromUufinds, sortMedia } from './media';
import { searchMentions } from './reddit';
import { getItemStats } from './stats';
import { getCachedMentions, getFindqc, getFindqcSeller, MENTION_TTL_MS, putMentions } from './store';
import type { InsightsRequest, InsightsResponse, ItemRef, Mention, MentionResult } from './types';

const inflight = new Map<string, Promise<MentionResult>>();
const BLOCK_KEY = 'almRedditBlockedUntil';
const BLOCK_MS = 6 * 60 * 60 * 1000; // if Reddit refuses us, leave it alone for a while

/** Seller names worth a Reddit search: latin letters, long enough not to match everything. */
export function searchableSeller(name?: string): string | null {
  if (!name) return null;
  const n = name.trim();
  if (n.length < 4 || n.length > 60) return null;
  if (!/[a-z]/i.test(n)) return null; // Chinese-only shop names are rarely written on Reddit
  return n;
}

async function mentions(q: string, force: boolean, limit: number): Promise<MentionResult> {
  if (!force) {
    const cached = await getCachedMentions(q);
    if (cached && Date.now() - cached.fetchedAt < MENTION_TTL_MS) return cached;
  }
  const key = q.toLowerCase();
  if (!inflight.has(key)) {
    inflight.set(
      key,
      kvGet<Record<string, number>>({ [BLOCK_KEY]: 0 })
        .then(({ [BLOCK_KEY]: until }) => searchMentions(q, { limit, skipLive: Date.now() < until }))
        .then(async ({ liveBlocked, ...res }) => {
          if (liveBlocked) await kvSet({ [BLOCK_KEY]: Date.now() + BLOCK_MS });
          // Don't cache a total failure; try again next time.
          if (res.mentions.length || res.errors.length < 3) await putMentions(q, res);
          return res;
        })
        .finally(() => inflight.delete(key))
    );
  }
  return inflight.get(key)!;
}

/** Reddit results + what FindQC's "karma" found, deduped, newest first. */
export function withKarma(res: MentionResult | null, karma: Mention[] | undefined): MentionResult | null {
  if (!karma?.length) return res;
  const base = res ?? { mentions: [], fetchedAt: Date.now(), errors: [] };
  const titles = new Set(base.mentions.map((m) => (m.title ?? '').toLowerCase()).filter(Boolean));
  const extra = karma.filter((k) => !(k.title && titles.has(k.title.toLowerCase())));
  return { ...base, mentions: [...base.mentions, ...extra].sort((a, b) => b.created - a.created) };
}

/** Sales / QC databases only cover Taobao, Weidian and 1688 (not second-hand Xianyu). */
export const hasShopData = (item: ItemRef) => ['taobao', 'tmall', 'weidian', '1688'].includes(item.marketplace);

async function uufindsIdFor(item: ItemRef, force = false): Promise<string | undefined> {
  if (!hasShopData(item)) return undefined;
  try {
    return (await getJadeshipItem(item, force))?.uufindsId;
  } catch {
    return undefined;
  }
}

export async function getInsights(req: InsightsRequest): Promise<InsightsResponse> {
  const force = !!req.force;
  const findqc = req.item ? await getFindqc(req.item) : null;
  const sellerName = searchableSeller(req.seller) ?? searchableSeller(findqc?.seller?.name);
  const [itemRes, seller, findqcSeller, uufId, uufSummary] = await Promise.all([
    req.item ? mentions(req.item.id, force, 25) : Promise.resolve(null),
    sellerName ? mentions(sellerName, force, 15) : Promise.resolve(null),
    req.seller || findqc?.seller?.name ? getFindqcSeller(req.seller || findqc!.seller!.name) : Promise.resolve(null),
    req.item ? uufindsIdFor(req.item, force) : Promise.resolve(undefined),
    req.item && hasShopData(req.item) ? getUufindsSummary(req.item, force).catch(() => null) : Promise.resolve(null),
  ]);
  const videos = uufId ? await getUufindsVideos(uufId, force).catch(() => []) : [];
  const item = withKarma(itemRes, findqc?.karmaMentions);
  const media = sortMedia([...mediaFromMentions(item?.mentions ?? []), ...mediaFromUufinds(videos, uufId), ...mediaFromFindqc(findqc)]);
  return {
    item,
    seller,
    findqc,
    findqcSeller,
    media,
    qcMore: req.item && hasShopData(req.item) ? { photos: uufSummary?.qcPhotos || undefined, videos: videos.length || undefined, uufindsId: uufId } : undefined,
  };
}

// ---------- Dev tab probes ----------

export type DevProbe =
  | 'reddit' | 'pullpush' | 'jadeship' | 'uufinds-summary' | 'uufinds-detail' | 'uufinds-videos'
  | 'doppel-agents' | 'findqc-snapshot' | 'findqc-reach' | 'insights' | 'stats';

export type DevResult = { ok: boolean; ms: number; count?: number; summary: string; data?: unknown };

const truncate = (v: unknown) => {
  const s = JSON.stringify(v, null, 1) ?? 'null';
  return s.length > 6000 ? `${s.slice(0, 6000)}\n… (${s.length} chars)` : s;
};

export async function runDevProbe(probe: DevProbe, item: ItemRef): Promise<DevResult> {
  const t0 = Date.now();
  const done = (ok: boolean, summary: string, data?: unknown, count?: number): DevResult => ({ ok, ms: Date.now() - t0, summary, count, data: data === undefined ? undefined : truncate(data) });
  try {
    switch (probe) {
      case 'reddit': {
        const r = await searchMentions(item.id, { limit: 10 });
        const live = r.mentions.filter((m) => m.source === 'reddit').length;
        return done(!r.liveBlocked, r.liveBlocked ? 'Reddit refused (403/429); archive only' : `${live} live results`, r, r.mentions.length);
      }
      case 'pullpush': {
        const r = await searchMentions(item.id, { limit: 10, skipLive: true });
        return done(r.errors.length < 2, `${r.mentions.length} archive results${r.errors.length ? ` · ${r.errors.join('; ')}` : ''}`, r, r.mentions.length);
      }
      case 'jadeship': {
        const r = await getJadeshipItem(item, true);
        return done(!!r, r ? `sold ${r.totalSales ?? '?'} · rank #${r.rank ?? '?'} · ${r.sales.length} sales in feed · uufinds ${r.uufindsId ?? '—'}` : 'no data', r ? { ...r, sales: r.sales.slice(-5) } : null, r?.sales.length);
      }
      case 'uufinds-summary': {
        const r = await getUufindsSummary(item, true);
        return done(!!r, r ? `${r.qcPhotos} QC photos · ${r.qcAlbums} albums` : 'no data', r);
      }
      case 'uufinds-detail': {
        const id = await uufindsIdFor(item);
        if (!id) return done(false, 'no UUFinds id (Jadeship did not link one)');
        const r = await getUufindsDetail(id, true);
        return done(!!r, r ? `id ${id} · ${r.weightGrams ?? '?'}g · last QC ${r.lastQcAt ? new Date(r.lastQcAt).toLocaleDateString() : '—'}` : 'no data', r);
      }
      case 'uufinds-videos': {
        const id = await uufindsIdFor(item);
        if (!id) return done(false, 'no UUFinds id (Jadeship did not link one)');
        const r = await getUufindsVideos(id, true);
        return done(true, `${r.length} videos`, r, r.length);
      }
      case 'doppel-agents': {
        const r = await getDoppelAgents(true);
        return done(r.length > 0, `${r.length} agents`, r, r.length);
      }
      case 'findqc-snapshot': {
        const r = await getFindqc(item);
        return done(!!r, r ? `saved ${new Date(r.savedAt).toLocaleString()} · ${r.qcDated?.length ?? r.qcImages.length} QC photos · ${r.karmaMentions?.length ?? 0} karma posts` : 'not saved yet: open the item on FindQC once', r);
      }
      case 'findqc-reach': {
        const res = await fetch('https://findqc.com/', { credentials: 'omit' });
        return done(res.ok, `HTTP ${res.status} (FindQC's data API is signed; Almanus only reads pages you open)`);
      }
      case 'insights': {
        const r = await getInsights({ type: 'alm:insights', item, force: true });
        return done(true, `${r.item?.mentions.length ?? 0} mentions · ${r.media?.length ?? 0} media`, r, r.media?.length);
      }
      case 'stats': {
        const r = await getItemStats(item, true);
        return done(!!(r.jadeship || r.uufinds || r.findqc), r.errors.join('; ') || 'ok', r);
      }
      default:
        return done(false, 'unknown probe');
    }
  } catch (e) {
    return done(false, (e as Error).message || String(e));
  }
}

export function startInsights() {
  if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    const reply = (p: Promise<unknown>, fallback: (e: unknown) => unknown) => {
      p.then(sendResponse).catch((e) => sendResponse(fallback(e)));
      return true;
    };
    switch (msg?.type) {
      case 'alm:insights':
        return reply(getInsights(msg as InsightsRequest), (e) => ({ item: null, seller: null, findqc: null, findqcSeller: null, error: String(e) }));
      case 'alm:stats':
        return reply(getItemStats(msg.item, !!msg.force), (e) => ({ item: msg.item, jadeship: null, uufinds: null, findqc: null, errors: [String(e)] }));
      case 'alm:qcLink':
        return reply(uufindsIdFor(msg.item).then((uufindsId) => ({ uufindsId: uufindsId ?? null })), () => ({ uufindsId: null }));
      case 'alm:dev':
        if (msg.probe === 'log') return reply(Promise.resolve(recentFetches()), () => []);
        if (msg.probe === 'clear-cache') return reply(clearCache().then((n) => ({ removed: n })), () => ({ removed: 0 }));
        if (msg.probe === 'reset-reddit') return reply(kvSet({ [BLOCK_KEY]: 0 }).then(() => ({ ok: true })), () => ({ ok: false }));
        return reply(runDevProbe(msg.probe as DevProbe, msg.item), (e) => ({ ok: false, ms: 0, summary: String(e) }));
      default:
        return false;
    }
  });
}
