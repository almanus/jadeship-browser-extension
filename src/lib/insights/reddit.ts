/**
 * Finds Reddit posts and comments that mention an item id or a seller name.
 *
 * Two sources, both read-only:
 *  - reddit.com/search.json: live post search (titles + post text + link urls).
 *  - api.pullpush.io: public Reddit archive. Its comment search is what finds the
 *    "here's the link: item.taobao.com/...id=123" replies that Reddit's own search misses.
 */
import { getJson as httpJson, HttpError } from '../providers/http';
import type { MediaRef, Mention, MentionResult } from './types';

const TIMEOUT_MS = 15000;
const DEAD = /^\[(removed|deleted)\]$/i;

function clip(s: string, n: number) {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

function safePermalink(p: unknown): string | null {
  if (typeof p !== 'string' || !/^\/(r|u|user)\//.test(p)) return null;
  return `https://www.reddit.com${p}`;
}

function safeThumb(t: unknown): string | undefined {
  return typeof t === 'string' && /^https:\/\//.test(t) ? t : undefined;
}

const IMG = /\.(jpe?g|png|webp|gif)(\?|$)/i;
const fixAmp = (u: string) => u.replace(/&amp;/g, '&');
const https = (u: unknown): string | undefined => (typeof u === 'string' && /^https:\/\//.test(u) ? fixAmp(u) : undefined);

/** Photos / videos attached to a Reddit post (gallery, preview, direct image, reddit video). */
export function postMedia(d: any, max = 8): MediaRef[] {
  const out: MediaRef[] = [];
  const add = (m: MediaRef | null) => {
    if (m && !out.some((x) => x.url === m.url) && out.length < max) out.push(m);
  };
  const previewImg = https(d?.preview?.images?.[0]?.source?.url);
  const video = https(d?.secure_media?.reddit_video?.fallback_url ?? d?.media?.reddit_video?.fallback_url);
  if (video) add({ type: 'video', url: video, thumb: previewImg });
  const meta = d?.media_metadata;
  if (meta && typeof meta === 'object') {
    const order: string[] = Array.isArray(d?.gallery_data?.items) ? d.gallery_data.items.map((i: any) => i.media_id) : Object.keys(meta);
    for (const id of order) {
      const m = meta[id];
      if (!m || m.status === 'failed') continue;
      const full = https(m.s?.u ?? m.s?.gif);
      const small = https(Array.isArray(m.p) && m.p.length ? m.p[Math.min(m.p.length - 1, 3)].u : undefined);
      if (full) add({ type: 'image', url: full, thumb: small ?? full });
    }
  }
  const direct = https(d?.url_overridden_by_dest ?? d?.url);
  if (direct && IMG.test(direct)) add({ type: 'image', url: direct, thumb: previewImg ?? direct });
  else if (previewImg && !video && !out.length && d?.post_hint === 'image') add({ type: 'image', url: previewImg });
  return out;
}

export function fromRedditSearch(json: any): Mention[] {
  const children = json?.data?.children;
  if (!Array.isArray(children)) return [];
  const out: Mention[] = [];
  for (const c of children) {
    const d = c?.data;
    const permalink = safePermalink(d?.permalink);
    if (!d || !permalink) continue;
    out.push({
      id: `t3_${d.id}`,
      kind: 'post',
      title: clip(String(d.title ?? ''), 200),
      text: clip(String(d.selftext ?? ''), 400),
      subreddit: String(d.subreddit ?? ''),
      author: String(d.author ?? ''),
      score: Number(d.score) || 0,
      created: (Number(d.created_utc) || 0) * 1000,
      permalink,
      numComments: Number(d.num_comments) || 0,
      thumbnail: safeThumb(d.thumbnail),
      linkUrl: typeof d.url === 'string' ? d.url.slice(0, 300) : undefined,
      media: postMedia(d),
      source: 'reddit',
    });
  }
  return out;
}

export function fromPullpush(json: any, kind: 'post' | 'comment'): Mention[] {
  const rows = json?.data;
  if (!Array.isArray(rows)) return [];
  const out: Mention[] = [];
  for (const d of rows) {
    const permalink = safePermalink(d?.permalink);
    if (!permalink) continue;
    const body = String((kind === 'comment' ? d.body : d.selftext) ?? '');
    if (kind === 'comment' && (DEAD.test(body.trim()) || !body.trim())) continue;
    out.push({
      id: `${kind === 'comment' ? 't1' : 't3'}_${d.id}`,
      kind,
      title: kind === 'post' ? clip(String(d.title ?? ''), 200) : undefined,
      text: DEAD.test(body.trim()) ? '' : clip(body, 400),
      subreddit: String(d.subreddit ?? ''),
      author: String(d.author ?? ''),
      score: Number(d.score) || 0,
      created: (Number(d.created_utc) || 0) * 1000,
      permalink,
      numComments: kind === 'post' ? Number(d.num_comments) || 0 : undefined,
      thumbnail: kind === 'post' ? safeThumb(d.thumbnail) : undefined,
      linkUrl: kind === 'post' && typeof d.url === 'string' ? d.url.slice(0, 300) : undefined,
      media: kind === 'post' ? postMedia(d) : undefined,
      source: 'archive',
    });
  }
  return out;
}

/** True if `needle` really appears: digits anywhere, names only as a whole word. */
export function mentionsNeedle(hay: string, needle: string): boolean {
  const h = hay.toLowerCase();
  const n = needle.toLowerCase();
  if (/^\d+$/.test(n)) return h.includes(n);
  const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`, 'i').test(h);
}

/** Dedupes (live data wins over archive), keeps only real matches, newest first. */
export function mergeMentions(lists: Mention[][], needle: string): Mention[] {
  const seen = new Map<string, Mention>();
  for (const list of lists) {
    for (const m of list) {
      // Both searches are fuzzy ("TOPAMX" finds "Topamax"); keep only exact mentions.
      if (!mentionsNeedle(`${m.title ?? ''} ${m.text} ${m.linkUrl ?? ''} ${m.permalink}`, needle)) continue;
      const prev = seen.get(m.id);
      if (!prev || (prev.source === 'archive' && m.source === 'reddit')) seen.set(m.id, m);
    }
  }
  return Array.from(seen.values()).sort((a, b) => b.created - a.created);
}

// All requests go through the shared HTTP layer (timeouts, Dev-tab log).
const getJson = (url: string): Promise<any> =>
  httpJson(url, { timeoutMs: TIMEOUT_MS, credentials: url.includes('reddit.com') ? 'include' : 'omit' });
const getJsonStatus = getJson;

/** Reddit's own search. Tries www, then old.reddit. Throws 'blocked' if Reddit refuses both. */
async function liveReddit(phrase: string, limit: number): Promise<Mention[]> {
  const path = `/search.json?q=${phrase}&sort=new&limit=${limit}&raw_json=1&include_over_18=on`;
  let lastErr: unknown = null;
  for (const host of ['https://www.reddit.com', 'https://old.reddit.com']) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return fromRedditSearch(await getJsonStatus(host + path));
    } catch (e) {
      lastErr = e;
      if (!(e instanceof HttpError) || ![403, 429].includes(e.status)) break;
    }
  }
  if (lastErr instanceof HttpError && [403, 429].includes(lastErr.status)) throw new Error('blocked');
  throw lastErr;
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if ((e as Error).name !== 'AbortError' && !(e instanceof TypeError)) throw e;
    return fn(); // PullPush is often just slow; one more try
  }
}

export type SearchOptions = { limit?: number; skipLive?: boolean };
export type SearchOutcome = MentionResult & { liveBlocked: boolean };

export async function searchMentions(query: string, { limit = 25, skipLive = false }: SearchOptions = {}): Promise<SearchOutcome> {
  const q = encodeURIComponent(query);
  const phrase = /\s/.test(query) ? encodeURIComponent(`"${query}"`) : q;
  const errors: string[] = [];
  let liveBlocked = false;
  const run = async (label: string, job: () => Promise<Mention[]>) => {
    try {
      return await job();
    } catch (e) {
      const err = e as Error;
      if (err.message === 'blocked') {
        liveBlocked = true;
        errors.push(`${label}: Reddit refused the request, archive results shown`);
      } else {
        errors.push(`${label}: ${err.name === 'AbortError' ? 'timed out' : err.message}`);
      }
      return [];
    }
  };
  const lists = await Promise.all([
    skipLive ? Promise.resolve([]) : run('Live Reddit', () => liveReddit(phrase, limit)),
    run('Archive comments', () =>
      withRetry(async () => fromPullpush(await getJson(`https://api.pullpush.io/reddit/search/comment/?q=${phrase}&size=${limit}&sort=desc&sort_type=created_utc`), 'comment'))
    ),
    run('Archive posts', () =>
      withRetry(async () =>
        fromPullpush(await getJson(`https://api.pullpush.io/reddit/search/submission/?q=${phrase}&size=${Math.min(limit, 15)}&sort=desc&sort_type=created_utc`), 'post')
      )
    ),
  ]);
  return { mentions: mergeMentions(lists, query), fetchedAt: Date.now(), errors, liveBlocked };
}
