/**
 * Xianyu (闲鱼, web: goofish.com) support. cn-links doesn't know Xianyu, so Almanus reads and
 * builds these links itself.
 *
 * Agent formats were checked by opening real Xianyu items on each agent (2026-12-14):
 *  - direct: the agent's product page shows the Xianyu item (Superbuy, CSSBuy)
 *  - form:   the agent opens its manual "fill & buy" form with the link filled in (KakoBuy, LoongBuy)
 *  - login:  only reachable after logging in, couldn't be checked (Sugargoo)
 * Not supported (item not found / "sold out" for every Xianyu item): OopBuy, Hipobuy, JoyaGoo,
 * OrientDig, iTaoBuy, EastMallBuy, LoveGoBuy, USFans.
 */
import type { AgentWithRaw } from 'cn-links';

export const XIANYU = 'xianyu';

export type XianyuMode = 'direct' | 'form' | 'login';

const enc = encodeURIComponent;

export const xianyuUrl = (id: string) =>
  `https://www.goofish.com/item?id=${enc(id)}`;

const AGENTS: Record<
  string,
  { mode: XianyuMode; build: (id: string) => string }
> = {
  superbuy: {
    mode: 'direct',
    build: (id) =>
      `https://www.superbuy.com/en/page/buy/?from=search-input&url=${enc(
        xianyuUrl(id)
      )}`,
  },
  cssbuy: {
    mode: 'direct',
    build: (id) =>
      `https://www.cssbuy.com/shop/goodsDetail?type=xianyu&id=${enc(id)}`,
  },
  kakobuy: {
    mode: 'form',
    build: (id) =>
      `https://www.kakobuy.com/item/details?url=${enc(xianyuUrl(id))}`,
  },
  loongbuy: {
    mode: 'form',
    build: (id) =>
      `https://www.loongbuy.com/product-details?url=${enc(xianyuUrl(id))}`,
  },
  sugargoo: {
    mode: 'login',
    build: (id) =>
      `https://www.sugargoo.com/#/products?productLink=${enc(xianyuUrl(id))}`,
  },
};

export const XIANYU_AGENTS = Object.keys(AGENTS);

export function xianyuSupport(agent: string): XianyuMode | null {
  return AGENTS[agent]?.mode ?? null;
}

export const XIANYU_MODE_LABEL: Record<XianyuMode, string> = {
  direct: 'opens the item',
  form: 'opens a pre-filled order form',
  login: 'needs login',
};

/** Link for `agent`, or null if that agent can't buy from Xianyu. 'raw' gives the goofish link. */
export function xianyuAgentLink(
  agent: AgentWithRaw | string,
  id: string
): string | null {
  if (agent === 'raw') return xianyuUrl(id);
  return AGENTS[agent]?.build(id) ?? null;
}

const ID = /^\d{6,20}$/;
const isGoofishHost = (h: string) =>
  h === 'goofish.com' ||
  h.endsWith('.goofish.com') ||
  h === 'xianyu.com' ||
  h.endsWith('.xianyu.com');

function wrapped(url: URL): string | null {
  const fromQuery = ['url', 'productLink', 'productUrl', 'goodsUrl', 'link']
    .map((k) => url.searchParams.get(k))
    .find(Boolean);
  if (fromQuery) return fromQuery;
  // hash routes like sugargoo.com/#/products?productLink=…
  const q = url.hash.indexOf('?');
  if (q < 0) return null;
  const hp = new URLSearchParams(url.hash.slice(q + 1));
  return (
    ['productLink', 'url', 'link'].map((k) => hp.get(k)).find(Boolean) ?? null
  );
}

/**
 * Xianyu item id from a goofish / xianyu / 2.taobao.com link, an Xianyu idle-fish page on
 * taobao's mobile site, or an agent link that wraps one. Returns null for anything else.
 */
export function parseXianyu(input: string | URL, depth = 0): string | null {
  let url: URL;
  try {
    url = input instanceof URL ? input : new URL(String(input).trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const id = url.searchParams.get('id') ?? url.searchParams.get('itemId');

  if (isGoofishHost(host)) {
    if (id && ID.test(id)) return id;
    const m = url.pathname.match(/\/item\/(\d{6,20})(?:\.htm)?/);
    return m ? m[1] : null;
  }
  if (host === '2.taobao.com' && id && ID.test(id)) return id;
  // Xianyu's mobile pages hosted on taobao: market.m.taobao.com/app/idleFish-F2e/…?id=
  if (
    /(^|\.)m\.taobao\.com$/.test(host) &&
    /idle-?fish|2shou/i.test(url.pathname) &&
    id &&
    ID.test(id)
  )
    return id;

  if (
    host === 'cssbuy.com' &&
    url.pathname.startsWith('/shop/goodsDetail') &&
    url.searchParams.get('type') === 'xianyu' &&
    id &&
    ID.test(id)
  ) {
    return id;
  }
  const typed = url.pathname.match(
    /\/product\/(?:xianyu|goofish)\/(\d{6,20})/i
  );
  if (typed) return typed[1];
  if (
    /^(xianyu|goofish|idle)$/i.test(
      url.searchParams.get('platform') ??
        url.searchParams.get('shop_type') ??
        ''
    ) &&
    id &&
    ID.test(id)
  )
    return id;

  if (depth < 2) {
    const inner = wrapped(url);
    if (inner) return parseXianyu(inner, depth + 1);
  }
  return null;
}

/** First Xianyu link in a block of text (e.g. the app's share text). */
export function findXianyuInText(text: string): string | null {
  const urls = text.match(/https?:\/\/[^\s"'<>，。]+/g) ?? [];
  return urls.map((u) => parseXianyu(u)).find(Boolean) ?? null;
}
