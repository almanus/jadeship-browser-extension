import { kvGet, kvSet } from './kv';

export type WishItem = {
  key: string; // marketplace:id
  marketplace: string;
  id: string;
  title: string;
  url: string; // raw marketplace link
  addedAt: number;
};

const KEY = 'almWishlist';

export const wishKey = (marketplace: string, id: string) => `${marketplace}:${id}`;

export async function getWishlist(): Promise<WishItem[]> {
  const { almWishlist } = await kvGet({ [KEY]: [] as WishItem[] });
  return (almWishlist as WishItem[]) ?? [];
}

/** Adds the item, or removes it if already saved. Returns the new "saved" state. */
export async function toggleWish(item: Omit<WishItem, 'key' | 'addedAt'>): Promise<boolean> {
  const list = await getWishlist();
  const key = wishKey(item.marketplace, item.id);
  const exists = list.some((i) => i.key === key);
  const next = exists
    ? list.filter((i) => i.key !== key)
    : [{ ...item, key, addedAt: Date.now() }, ...list].slice(0, 300);
  await kvSet({ [KEY]: next });
  return !exists;
}

export async function removeWish(key: string) {
  const list = await getWishlist();
  await kvSet({ [KEY]: list.filter((i) => i.key !== key) });
}

export async function isWished(marketplace: string, id: string) {
  const list = await getWishlist();
  const key = wishKey(marketplace, id);
  return list.some((i) => i.key === key);
}
