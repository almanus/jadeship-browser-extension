/** chrome.storage.local cache for mentions and FindQC snapshots, with a size cap. */
import { kvGet, kvSet } from '../tools/kv';
import { itemKey, normSeller } from './keys';
import type { FindqcSellerSnapshot, FindqcSnapshot, ItemRef, MentionResult } from './types';

const INDEX_KEY = 'almInsIdx';
const MAX_ENTRIES = 300;
export const MENTION_TTL_MS = 6 * 60 * 60 * 1000;

export const mentionKey = (q: string) => `almMen:${q.toLowerCase()}`;
export const fqcKey = (item: ItemRef) => `almFqc:${itemKey(item)}`;
export const fqcSellerKey = (name: string) => `almFqcSeller:${normSeller(name)}`;

async function touch(key: string) {
  const { [INDEX_KEY]: idx } = await kvGet<Record<string, string[]>>({ [INDEX_KEY]: [] });
  const next = [key, ...idx.filter((k) => k !== key)];
  const evicted = next.splice(MAX_ENTRIES);
  await kvSet({ [INDEX_KEY]: next });
  if (evicted.length && typeof chrome !== 'undefined') chrome.storage.local.remove(evicted);
}

async function getOne<T>(key: string): Promise<T | null> {
  const r = await kvGet<Record<string, T | null>>({ [key]: null });
  return r[key] ?? null;
}

export async function getCachedMentions(q: string): Promise<MentionResult | null> {
  return getOne<MentionResult>(mentionKey(q));
}

export async function putMentions(q: string, res: MentionResult) {
  await kvSet({ [mentionKey(q)]: res });
  await touch(mentionKey(q));
}

export const getFindqc = (item: ItemRef) => getOne<FindqcSnapshot>(fqcKey(item));
export const getFindqcSeller = (name: string) => getOne<FindqcSellerSnapshot>(fqcSellerKey(name));

export async function putFindqc(item: ItemRef, snap: FindqcSnapshot) {
  await kvSet({ [fqcKey(item)]: snap });
  await touch(fqcKey(item));
}

export async function putFindqcSeller(snap: FindqcSellerSnapshot) {
  await kvSet({ [fqcSellerKey(snap.name)]: snap });
  await touch(fqcSellerKey(snap.name));
}
