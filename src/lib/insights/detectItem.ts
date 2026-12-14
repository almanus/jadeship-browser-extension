import { CnLink } from 'cn-links';

import { parseXianyu } from '../xianyu';
import { normMarketplace } from './keys';
import type { ItemRef } from './types';

export type PageContext = {
  item: ItemRef | null;
  /** Seller / store name worth searching on Reddit (yupoo store slug, FindQC seller…). */
  seller?: string;
  site: 'doppel' | 'findqc' | 'yupoo' | 'agent' | 'marketplace' | 'home';
};

const MARKETPLACES = ['taobao', 'tmall', 'weidian', '1688'];

function fromCnLink(href: string): ItemRef | null {
  const r = CnLink.safeInstantiate(href);
  if (!r.success) return null;
  const { marketplace, id } = r.data as unknown as { marketplace: string; id: string };
  if (!id || !MARKETPLACES.includes(String(marketplace))) return null;
  return { marketplace: String(marketplace), id: String(id) };
}

/** Pure URL detection (no DOM): doppel.fit, FindQC, agents and marketplaces. */
export function detectFromUrl(href: string): PageContext | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '');

  if (host === 'doppel.fit' || host.endsWith('.doppel.fit')) {
    const m = url.pathname.match(/^\/(?:[a-z]{2}\/)?(?:item|product|items)\/([a-z0-9]+)\/([\w-]+)/i);
    if (!m) return null;
    return { item: { marketplace: normMarketplace(m[1]), id: m[2] }, site: 'doppel' };
  }

  if (host === 'findqc.com' || host.endsWith('.findqc.com')) {
    const m = url.pathname.match(/^\/detail\/([a-z0-9]+)\/([\w-]+)/i);
    if (!m) return null;
    return { item: { marketplace: normMarketplace(m[1]), id: m[2] }, site: 'findqc' };
  }

  if (/\.x\.yupoo\.com$/.test(host)) {
    return { item: null, seller: host.split('.')[0], site: 'yupoo' };
  }

  const xy = parseXianyu(url);
  if (xy) {
    const onXianyu = /(^|\.)(goofish|xianyu)\.com$/.test(host) || /taobao\.com$/.test(host);
    return { item: { marketplace: 'xianyu', id: xy }, site: onXianyu ? 'marketplace' : 'agent' };
  }

  const item = fromCnLink(href);
  if (!item) return null;
  const site = /(taobao|tmall|weidian|1688)\.com$/.test(host) ? 'marketplace' : 'agent';
  return { item, site };
}

/** On a yupoo album, the first Taobao/Weidian/1688 link on the page is usually the item. */
export function findItemLinkOnPage(doc: Document): ItemRef | null {
  const anchors = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href]')).slice(0, 400);
  for (const a of anchors) {
    const xy = parseXianyu(a.href);
    if (xy) return { marketplace: 'xianyu', id: xy };
    if (!/(taobao|tmall|weidian|1688)\.com/.test(a.href)) continue;
    const item = fromCnLink(a.href);
    if (item) return item;
  }
  const text = (doc.body?.innerText ?? '').slice(0, 20000);
  const m = text.match(/https?:\/\/[^\s"'<>]*(?:taobao|tmall|weidian|1688)\.com[^\s"'<>]*/);
  return m ? fromCnLink(m[0]) : null;
}
