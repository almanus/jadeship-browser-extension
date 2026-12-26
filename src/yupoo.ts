/* eslint-disable @typescript-eslint/no-use-before-define -- function declarations are hoisted */
/**
 * Almanus on Yupoo stores (*.x.yupoo.com):
 *  - dark mode (on / off / auto: at night or when the system is dark), toggled with the pill or "D"
 *  - album prices converted to your currency (from titles like "109$", "¥268", "P280")
 *  - albums you already opened are marked "Seen" (and can be hidden)
 *  - the next page of albums loads as you scroll
 *  - copy a clean album link (no uid / referrer junk) and a back-to-top button
 *
 * Runs at document_start so dark mode applies before the page paints.
 */
import { convert, fmt, getRates } from './lib/tools/currency';
import {
  albumIdFrom,
  cleanAlbumUrl,
  darkNow,
  parsePrice,
  rememberId,
  storeFrom,
} from './lib/yupoo/parse';

type YpSettings = {
  ypDark: 'auto' | 'on' | 'off';
  ypPrices: boolean;
  ypSeen: boolean;
  ypInfinite: boolean;
  ypHideSeen: boolean;
  ypSeenAlbums: string[];
  almCurrency: string;
};
const DEFAULTS: YpSettings = {
  ypDark: 'auto',
  ypPrices: true,
  ypSeen: true,
  ypInfinite: true,
  ypHideSeen: false,
  ypSeenAlbums: [],
  almCurrency: 'EUR',
};
const FAST_KEY = 'almanus-yp-dark'; // page localStorage copy, read synchronously to avoid a white flash
const STORE = storeFrom(window.location.hostname) ?? 'yupoo';

let settings: YpSettings = { ...DEFAULTS };
let rates: Record<string, number> | null = null;
const seen = new Set<string>();

/* ── styles ─────────────────────────────────────────────── */
const CSS = `
html.alm-yp-dark { color-scheme: dark; }
html.alm-yp-dark, html.alm-yp-dark body { background: #0e1013 !important; color: #e7e9ec !important; }
html.alm-yp-dark [data-alm-bg="1"] { background-color: #171a1f !important; }
html.alm-yp-dark [data-alm-bg="2"] { background-color: #1f232a !important; }
html.alm-yp-dark [data-alm-fg="1"] { color: #e7e9ec !important; }
html.alm-yp-dark [data-alm-fg="2"] { color: #a3a9b1 !important; }
html.alm-yp-dark [data-alm-bd] { border-color: #2b3038 !important; }
html.alm-yp-dark input, html.alm-yp-dark textarea, html.alm-yp-dark select {
  background-color: #171a1f !important; color: #e7e9ec !important; border-color: #2b3038 !important; }
html.alm-yp-dark input::placeholder { color: #7d838b !important; }
html.alm-yp-dark .showalbumheader__gallerysubtitle a, html.alm-yp-dark .htmlwrap__main a { color: #5fd19b !important; }
html.alm-yp-dark .album__title, html.alm-yp-dark .showalbumheader__gallerytitle { color: #e7e9ec !important; }
html.alm-yp-dark img.album__img, html.alm-yp-dark img.image__img { filter: brightness(.92); }

.alm-yp-price { position: absolute; z-index: 3; top: 6px; left: 6px; padding: 2px 7px; border-radius: 999px;
  background: rgba(14,16,19,.82); color: #fff; font: 600 11px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  pointer-events: none; backdrop-filter: blur(4px); }
.alm-yp-hprice { display: inline-block; margin-left: 8px; padding: 1px 9px; border-radius: 999px; vertical-align: middle;
  background: rgba(73,188,133,.16); color: #2f9d6a; font: 600 13px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
html.alm-yp-dark .alm-yp-hprice { color: #5fd19b; }
.alm-yp-seen { opacity: .5; transition: opacity .15s; }
.alm-yp-seen:hover { opacity: 1; }
.alm-yp-seen-tag { position: absolute; z-index: 3; top: 6px; right: 6px; padding: 2px 7px; border-radius: 999px;
  background: rgba(14,16,19,.82); color: #cfd3d8; font: 600 10px/1.5 -apple-system, BlinkMacSystemFont, sans-serif; pointer-events: none; }
html.alm-yp-hide-seen .alm-yp-seen { display: none !important; }
.alm-yp-page { display: block; flex-basis: 100%; width: 100%; margin: 18px 0 8px; text-align: center; color: #8a9098;
  font: 600 12px -apple-system, BlinkMacSystemFont, sans-serif; letter-spacing: .04em; text-transform: uppercase; }
.alm-yp-loader { padding: 18px; text-align: center; color: #8a9098; font: 500 12px -apple-system, BlinkMacSystemFont, sans-serif; }

#alm-yp-pill { position: fixed; z-index: 2147483000; left: 16px; bottom: 16px; display: flex; align-items: center; gap: 2px;
  padding: 4px; border-radius: 999px; background: rgba(20,22,26,.92); border: 1px solid rgba(255,255,255,.08);
  box-shadow: 0 6px 24px rgba(0,0,0,.28); backdrop-filter: blur(8px); font: 600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
#alm-yp-pill .alm-b { position: relative; display: inline-flex; align-items: center; gap: 5px; height: 30px; min-width: 30px; justify-content: center;
  padding: 0 9px; border: 0; border-radius: 999px; background: transparent; color: #d6d9dd; cursor: pointer; font: inherit; }
#alm-yp-pill .alm-b:hover { background: rgba(255,255,255,.08); color: #fff; }
#alm-yp-pill .alm-b.on { color: #5fd19b; }
#alm-yp-pill .alm-logo { padding: 0 8px 0 10px; color: #fff; font-weight: 700; letter-spacing: -.02em; }
#alm-yp-pill .alm-logo b { color: #e8467c; }
#alm-yp-pill .alm-dot { position: absolute; top: 5px; right: 5px; width: 5px; height: 5px; border-radius: 50%; background: #5fd19b; }
#alm-yp-pill [hidden] { display: none !important; }
#alm-yp-toast { position: fixed; z-index: 2147483001; left: 16px; bottom: 60px; padding: 7px 12px; border-radius: 10px;
  background: #14161a; color: #fff; font: 500 12px -apple-system, BlinkMacSystemFont, sans-serif; box-shadow: 0 6px 24px rgba(0,0,0,.3);
  opacity: 0; transform: translateY(4px); transition: opacity .15s, transform .15s; pointer-events: none; }
#alm-yp-toast.show { opacity: 1; transform: none; }
`;

function injectStyles() {
  if (document.getElementById('alm-yp-style')) return;
  const style = document.createElement('style');
  style.id = 'alm-yp-style';
  style.textContent = CSS;
  (document.head || document.documentElement).appendChild(style);
}

/* ── dark mode ──────────────────────────────────────────── */
const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)');
const isDark = () =>
  darkNow(settings.ypDark, !!systemDark?.matches, new Date().getHours());

function luminance(color: string): { l: number; a: number } | null {
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b, a = '1'] = m[1].split(/[,\s/]+/).filter(Boolean);
  const lin = (v: string) => {
    const c = Number(v) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return {
    l: 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b),
    a: Number(a),
  };
}

const SKIP = new Set([
  'IMG',
  'VIDEO',
  'CANVAS',
  'PICTURE',
  'SOURCE',
  'SCRIPT',
  'STYLE',
  'svg',
  'path',
  'IFRAME',
]);
const marked = new WeakSet<Element>();

/** Marks light backgrounds / dark text so the dark CSS can recolour any element, known class or not. */
function markElement(el: Element) {
  if (
    marked.has(el) ||
    SKIP.has(el.tagName) ||
    (el as HTMLElement).closest?.('#alm-yp-pill')
  )
    return;
  marked.add(el);
  const cs = getComputedStyle(el);
  const bg = luminance(cs.backgroundColor);
  if (bg && bg.a > 0.35 && bg.l > 0.62)
    el.setAttribute('data-alm-bg', bg.l > 0.85 ? '1' : '2');
  const fg = luminance(cs.color);
  if (fg && fg.l < 0.4) el.setAttribute('data-alm-fg', fg.l < 0.12 ? '1' : '2');
  if (
    parseFloat(cs.borderTopWidth) > 0 ||
    parseFloat(cs.borderBottomWidth) > 0
  ) {
    const bd = luminance(cs.borderTopColor);
    if (bd && bd.l > 0.55) el.setAttribute('data-alm-bd', '');
  }
}

const markQueue: Element[] = [];
let markScheduled = false;
const idle = (fn: () => void) =>
  (window as any).requestIdleCallback
    ? (window as any).requestIdleCallback(fn, { timeout: 300 })
    : setTimeout(fn, 16);
function flushMarks() {
  markScheduled = false;
  const batch = markQueue.splice(0, 600);
  // Read light colours with dark mode briefly off would flash; computed colours of unmarked elements are still the site's own.
  batch.forEach(markElement);
  if (markQueue.length) scheduleMarks();
}
function scheduleMarks() {
  if (markScheduled) return;
  markScheduled = true;
  idle(flushMarks);
}
function queueMarks(root: Element) {
  markQueue.push(root, ...Array.from(root.querySelectorAll('*')));
  scheduleMarks();
}

function applyDark() {
  const on = isDark();
  document.documentElement.classList.toggle('alm-yp-dark', on);
  try {
    localStorage.setItem(FAST_KEY, on ? '1' : '0');
  } catch {
    /* storage blocked */
  }
  if (on && document.body) queueMarks(document.body);
  paintPill();
}

/* ── prices ─────────────────────────────────────────────── */
function fmtShort(n: number, code: string) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `${Math.round(n)} ${code}`;
  }
}

function priceLabel(
  title: string,
  always: boolean
): { text: string; tip: string } | null {
  if (!settings.ypPrices || !rates) return null;
  const p = parsePrice(title);
  if (!p) return null;
  const to = settings.almCurrency || 'EUR';
  if (p.currency === to && !always) return null;
  const val = convert(p.amount, p.currency, to, rates);
  if (!Number.isFinite(val)) return null;
  const from = fmt(p.amount, p.currency);
  return {
    text: p.currency === to ? from : `≈ ${fmtShort(val, to)}`,
    tip: `${from} ≈ ${fmt(val, to)} (Almanus, rate from open.er-api.com)`,
  };
}

/* ── album cards (lists) ────────────────────────────────── */
function decorateCard(card: HTMLAnchorElement) {
  const wrap = (card.querySelector('.album__imgwrap') as HTMLElement) ?? card;
  if (getComputedStyle(wrap).position === 'static')
    wrap.style.position = 'relative';
  const title =
    card.getAttribute('title') ||
    card.querySelector('.album__title')?.textContent ||
    '';

  card.querySelector('.alm-yp-price')?.remove();
  const price = priceLabel(title, false);
  if (price) {
    const badge = document.createElement('span');
    badge.className = 'alm-yp-price';
    badge.textContent = price.text;
    badge.title = price.tip;
    wrap.appendChild(badge);
  }

  const id = albumIdFrom(card.getAttribute('href'));
  const wasSeen = !!id && settings.ypSeen && seen.has(`${STORE}/${id}`);
  card.classList.toggle('alm-yp-seen', wasSeen);
  card.querySelector('.alm-yp-seen-tag')?.remove();
  if (wasSeen) {
    const tag = document.createElement('span');
    tag.className = 'alm-yp-seen-tag';
    tag.textContent = 'Seen';
    wrap.appendChild(tag);
  }
}

const cards = () =>
  Array.from(document.querySelectorAll<HTMLAnchorElement>('a.album__main'));
function decorateAll() {
  cards().forEach(decorateCard);
  document.documentElement.classList.toggle(
    'alm-yp-hide-seen',
    settings.ypSeen && settings.ypHideSeen
  );
  paintPill();
}

/* ── album page ─────────────────────────────────────────── */
const albumId = albumIdFrom(window.location.pathname);

function decorateAlbumHeader() {
  const head = document.querySelector('.showalbumheader__gallerytitle');
  if (!head) return;
  head.querySelector('.alm-yp-hprice')?.remove();
  const price = priceLabel(head.textContent || document.title, true);
  if (!price) return;
  const badge = document.createElement('span');
  badge.className = 'alm-yp-hprice';
  badge.textContent = price.text;
  badge.title = price.tip;
  head.appendChild(badge);
}

function rememberAlbum() {
  if (!albumId || !settings.ypSeen) return;
  const key = `${STORE}/${albumId}`;
  if (seen.has(key)) return;
  seen.add(key);
  const next = rememberId(settings.ypSeenAlbums, key);
  settings.ypSeenAlbums = next;
  chrome.storage.local.set({ ypSeenAlbums: next });
}

/* ── infinite scroll ────────────────────────────────────── */
let loading = false;
let sentinel: HTMLElement | null = null;
let io: IntersectionObserver | null = null;
let pageNo = 1;

function nextHref(root: ParentNode): string | null {
  const btns = Array.from(
    root.querySelectorAll<HTMLAnchorElement>(
      '.pagination__main a.pagination__button'
    )
  );
  const active = btns.findIndex((a) =>
    a.classList.contains('pagination__active')
  );
  const after = active >= 0 ? btns.slice(active + 1) : [];
  const next =
    after.find((a) => a.classList.contains('pagination__number')) ??
    after.find((a) => !a.classList.contains('pagination__disabled'));
  const href = next?.getAttribute('href');
  return href && !next?.classList.contains('pagination__disabled')
    ? href
    : null;
}

/** The grid item for a card: Yupoo wraps each album link in its own div (.showindex__children). */
function cardUnit<T extends Element | undefined>(card: T): Element {
  const parent = card?.parentElement;
  if (
    parent &&
    parent.querySelectorAll('a.album__main').length === 1 &&
    parent.children.length <= 2
  )
    return parent;
  return card as Element;
}

async function loadNext() {
  if (loading || !settings.ypInfinite) return;
  const href = nextHref(document);
  const list = cardUnit(cards()[0])?.parentElement;
  if (!href || !list) {
    io?.disconnect();
    sentinel?.remove();
    return;
  }
  loading = true;
  if (sentinel) sentinel.textContent = 'Loading more albums…';
  try {
    const res = await fetch(new URL(href, window.location.href).href, {
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const have = new Set(cards().map((c) => c.getAttribute('href')));
    const fresh = Array.from(
      doc.querySelectorAll<HTMLAnchorElement>('a.album__main')
    ).filter((c) => !have.has(c.getAttribute('href')));
    pageNo += 1;
    if (fresh.length) {
      const divider = document.createElement('div');
      divider.className = 'alm-yp-page';
      divider.textContent = `Page ${pageNo}`;
      list.appendChild(divider);
      fresh.forEach((c) => {
        const node = document.importNode(cardUnit(c), true);
        list.appendChild(node);
        const card = node.matches('a.album__main')
          ? node
          : node.querySelector('a.album__main');
        if (card) decorateCard(card as HTMLAnchorElement);
      });
    }
    const pag = document.querySelector('.pagination__main');
    const newPag = doc.querySelector('.pagination__main');
    if (pag && newPag) pag.replaceWith(document.importNode(newPag, true));
    if (sentinel) sentinel.textContent = '';
    if (!fresh.length || !nextHref(document)) {
      io?.disconnect();
      if (sentinel) sentinel.textContent = 'That is every album in this list.';
    }
  } catch (e: any) {
    if (sentinel)
      sentinel.textContent = `Couldn't load the next page (${
        e?.message ?? 'error'
      }). Use the page buttons below.`;
    io?.disconnect();
  } finally {
    loading = false;
  }
}

function setupInfinite() {
  if (!settings.ypInfinite || io || !nextHref(document)) return;
  const pag = document.querySelector('.pagination__main');
  if (!pag) return;
  const active = pag.querySelector('.pagination__active');
  pageNo = Number(active?.textContent?.trim()) || 1;
  sentinel = document.createElement('div');
  sentinel.className = 'alm-yp-loader';
  pag.parentElement?.insertBefore(sentinel, pag);
  io = new IntersectionObserver(
    (entries) => entries.some((e) => e.isIntersecting) && loadNext(),
    { rootMargin: '900px 0px' }
  );
  io.observe(sentinel);
}

/* ── pill ───────────────────────────────────────────────── */
const ICON = {
  moon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  sun: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  eye: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.4 10.4 0 0 1 12 19c-6.5 0-10-7-10-7a18 18 0 0 1 4.1-5M9.9 5.2A9.6 9.6 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-2.2 3.2M1 1l22 22"/></svg>',
  link: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  up: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
};

// Yupoo scrolls inside <body>, not the window; handle both.
const scrollTop = () =>
  Math.max(
    window.scrollY,
    document.body?.scrollTop ?? 0,
    document.documentElement.scrollTop
  );
function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
  document.body?.scrollTo({ top: 0, behavior: 'smooth' });
}

let pill: HTMLElement | null = null;
function toast(text: string) {
  let t = document.getElementById('alm-yp-toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'alm-yp-toast';
    document.body.appendChild(t);
  }
  t.textContent = text;
  t.classList.add('show');
  window.clearTimeout((t as any).timer);
  (t as any).timer = window.setTimeout(() => t?.classList.remove('show'), 1600);
}

function toggleDark() {
  const next = isDark() ? 'off' : 'on';
  settings.ypDark = next;
  chrome.storage.local.set({ ypDark: next });
  applyDark();
  toast(
    next === 'on'
      ? 'Dark mode on (D to toggle)'
      : 'Dark mode off. Auto mode is in the Almanus popup.'
  );
}

function buildPill() {
  if (pill || !document.body) return;
  pill = document.createElement('div');
  pill.id = 'alm-yp-pill';
  pill.innerHTML = `
    <span class="alm-b alm-logo" title="Almanus on Yupoo">almanus<b>.</b></span>
    <button class="alm-b" data-act="dark" title="Dark mode (D)"></button>
    <button class="alm-b" data-act="seen" title="Hide albums you've opened"></button>
    <button class="alm-b" data-act="link" title="Copy a clean link to this album">${ICON.link}</button>
    <button class="alm-b" data-act="top" title="Back to top">${ICON.up}</button>`;
  pill.addEventListener('click', async (e) => {
    const act = (e.target as HTMLElement)
      .closest('button')
      ?.getAttribute('data-act');
    if (act === 'dark') toggleDark();
    if (act === 'seen') {
      settings.ypHideSeen = !settings.ypHideSeen;
      chrome.storage.local.set({ ypHideSeen: settings.ypHideSeen });
      decorateAll();
      toast(
        settings.ypHideSeen ? 'Hiding albums you opened' : 'Showing all albums'
      );
    }
    if (act === 'link') {
      try {
        await navigator.clipboard.writeText(
          cleanAlbumUrl(window.location.href)
        );
        toast('Clean album link copied');
      } catch {
        toast('Could not copy');
      }
    }
    if (act === 'top') scrollToTop();
  });
  document.body.appendChild(pill);
  document.addEventListener('scroll', paintPill, {
    passive: true,
    capture: true,
  });
  paintPill();
}

function paintPill() {
  if (!pill) return;
  const dark = isDark();
  const darkBtn = pill.querySelector<HTMLElement>('[data-act="dark"]')!;
  darkBtn.innerHTML =
    (dark ? ICON.sun : ICON.moon) +
    (settings.ypDark === 'auto' ? '<span class="alm-dot"></span>' : '');
  darkBtn.title = `${dark ? 'Light' : 'Dark'} mode (D)${
    settings.ypDark === 'auto' ? ' · now on Auto' : ''
  }`;
  const seenBtn = pill.querySelector<HTMLElement>('[data-act="seen"]')!;
  const anySeen = cards().some((c) => c.classList.contains('alm-yp-seen'));
  seenBtn.hidden = !settings.ypSeen || (!anySeen && !settings.ypHideSeen);
  seenBtn.innerHTML = settings.ypHideSeen ? ICON.eyeOff : ICON.eye;
  seenBtn.classList.toggle('on', settings.ypHideSeen);
  seenBtn.title = settings.ypHideSeen
    ? 'Show albums you opened'
    : 'Hide albums you opened';
  pill.querySelector<HTMLElement>('[data-act="link"]')!.hidden = !albumId;
  pill.querySelector<HTMLElement>('[data-act="top"]')!.hidden =
    scrollTop() < 800;
}

/* ── start ──────────────────────────────────────────────── */
function onReady() {
  injectStyles();
  buildPill();
  applyDark();
  rememberAlbum();
  decorateAll();
  decorateAlbumHeader();
  setupInfinite();

  new MutationObserver((muts) => {
    muts.forEach((m) =>
      m.addedNodes.forEach((n) => {
        if (n.nodeType !== 1 || (n as Element).id?.startsWith('alm-yp')) return;
        const el = n as Element;
        if (document.documentElement.classList.contains('alm-yp-dark'))
          queueMarks(el);
        if (el.matches?.('a.album__main'))
          decorateCard(el as HTMLAnchorElement);
        else
          el.querySelectorAll?.<HTMLAnchorElement>('a.album__main').forEach(
            decorateCard
          );
      })
    );
  }).observe(document.body, { childList: true, subtree: true });

  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'd' || e.metaKey || e.ctrlKey || e.altKey)
      return;
    const t = e.target as HTMLElement;
    if (t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName))
      return;
    toggleDark();
  });
}

function start() {
  // 1) Instant guess from the page's own storage, so night browsing never flashes white.
  try {
    if (localStorage.getItem(FAST_KEY) === '1')
      document.documentElement.classList.add('alm-yp-dark');
  } catch {
    /* storage blocked */
  }
  injectStyles();

  // 2) Real settings.
  chrome.storage.local.get(DEFAULTS, (r) => {
    settings = { ...DEFAULTS, ...(r as YpSettings) };
    settings.ypSeenAlbums.forEach((k) => seen.add(k));
    document.documentElement.classList.toggle('alm-yp-dark', isDark());
    if (document.readyState === 'loading')
      document.addEventListener('DOMContentLoaded', onReady, { once: true });
    else onReady();
    getRates()
      .then((rt) => {
        rates = rt?.rates ?? null;
        decorateAll();
        decorateAlbumHeader();
      })
      .catch(() => {});
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const keys = Object.keys(changes).filter(
      (k) => k in DEFAULTS
    ) as (keyof YpSettings)[];
    if (!keys.length) return;
    keys.forEach((k) => {
      (settings as any)[k] = changes[k].newValue ?? DEFAULTS[k];
    });
    if (changes.ypSeenAlbums)
      (settings.ypSeenAlbums ?? []).forEach((k) => seen.add(k));
    if (changes.ypDark) applyDark();
    if (changes.ypInfinite && settings.ypInfinite) setupInfinite();
    decorateAll();
    decorateAlbumHeader();
  });

  systemDark?.addEventListener?.(
    'change',
    () => settings.ypDark === 'auto' && applyDark()
  );
  // Auto mode follows the clock too: re-check every 10 minutes.
  window.setInterval(
    () => settings.ypDark === 'auto' && applyDark(),
    10 * 60 * 1000
  );
}

start();
