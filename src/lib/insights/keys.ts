import type { ItemRef } from './types';

/** Taobao and Tmall share one id space, so they share one cache key. */
export function normMarketplace(mp: string): string {
  const m = mp.toLowerCase();
  if (m === 'tmall' || m === 'tb' || m === 'tm' || m === 'tmall.com')
    return 'taobao';
  if (m === 't1688' || m === 'ali1688' || m === 'alibaba') return '1688';
  if (m === 'wd') return 'weidian';
  if (m === 'goofish' || m === 'xy' || m === 'idlefish' || m === 'idle')
    return 'xianyu';
  return m;
}

export function itemKey(item: ItemRef): string {
  return `${normMarketplace(item.marketplace)}:${item.id}`;
}

const TO_FINDQC: Record<string, string> = {
  taobao: 'TB',
  '1688': 'T1688',
  weidian: 'WD',
};

export function findqcUrl(item: ItemRef): string {
  const mall = TO_FINDQC[normMarketplace(item.marketplace)] ?? 'TB';
  return `https://findqc.com/detail/${mall}/${encodeURIComponent(item.id)}`;
}

export function doppelUrl(item: ItemRef): string {
  return `https://doppel.fit/item/${normMarketplace(
    item.marketplace
  )}/${encodeURIComponent(item.id)}`;
}

export function redditSearchUrl(q: string): string {
  return `https://www.reddit.com/search/?q=${encodeURIComponent(q)}&sort=new`;
}

export function normSeller(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}
