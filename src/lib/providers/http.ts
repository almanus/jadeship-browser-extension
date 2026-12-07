/**
 * One place for every outside request the extension makes: timeouts, a retry for flaky
 * hosts, a small cache in chrome.storage, and a log the Dev tab can show.
 */
import { kvGet, kvSet } from '../tools/kv';

export type FetchLog = { at: number; url: string; status: number | string; ms: number; bytes: number };

const LOG_MAX = 40;
const log: FetchLog[] = [];
export const recentFetches = () => [...log];

function record(entry: FetchLog) {
  log.unshift(entry);
  log.splice(LOG_MAX);
}

export class HttpError extends Error {
  constructor(public status: number) {
    super(status === 429 ? 'rate limited' : `HTTP ${status}`);
  }
}

type Opts = { timeoutMs?: number; credentials?: RequestCredentials; retries?: number; headers?: Record<string, string> };

async function raw(url: string, { timeoutMs = 12000, credentials = 'omit', headers }: Opts): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(url, { signal: ctl.signal, credentials, headers });
    record({ at: t0, url, status: res.status, ms: Date.now() - t0, bytes: Number(res.headers.get('content-length')) || 0 });
    if (!res.ok) throw new HttpError(res.status);
    return res;
  } catch (e) {
    if (!(e instanceof HttpError)) record({ at: t0, url, status: (e as Error).name === 'AbortError' ? 'timeout' : 'network error', ms: Date.now() - t0, bytes: 0 });
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function withRetry<T>(fn: () => Promise<T>, retries: number): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const retriable = !(e instanceof HttpError) || e.status >= 500;
    if (retries <= 0 || !retriable) throw e;
    await new Promise((r) => setTimeout(r, 600));
    return withRetry(fn, retries - 1);
  }
}

export const getJson = <T = any>(url: string, opts: Opts = {}): Promise<T> =>
  withRetry(async () => (await raw(url, { headers: { Accept: 'application/json', ...opts.headers }, ...opts })).json(), opts.retries ?? 0);

export const getText = (url: string, opts: Opts = {}): Promise<string> =>
  withRetry(async () => (await raw(url, { headers: { Accept: 'text/html,*/*', ...opts.headers }, ...opts })).text(), opts.retries ?? 0);

/** Cached value in chrome.storage.local. Failures are not cached. */
export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, force = false): Promise<T> {
  const k = `almCache:${key}`;
  if (!force) {
    const r = await kvGet<Record<string, { at: number; v: T } | null>>({ [k]: null });
    const hit = r[k];
    if (hit && Date.now() - hit.at < ttlMs) return hit.v;
  }
  const v = await load();
  await kvSet({ [k]: { at: Date.now(), v } });
  return v;
}

export async function clearCache(): Promise<number> {
  if (typeof chrome === 'undefined') return 0;
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith('almCache:') || k.startsWith('almMen:'));
  if (keys.length) await chrome.storage.local.remove(keys);
  return keys.length;
}
