/**
 * Almanus item sidebar.
 *
 * Shows up on item pages (doppel.fit, FindQC, Superbuy and other agents, Taobao/Tmall/1688/Weidian,
 * Yupoo albums) as a small tab on the right edge. Opening it shows:
 *  - where the item has been mentioned on Reddit (posts + comments),
 *  - what Reddit says about the seller / Yupoo store,
 *  - the FindQC product intelligence, QC photos and outfit ideas Almanus saved when you
 *    looked at the same item on FindQC.
 */
import type { AgentWithRaw } from 'cn-links';
import { CnLink } from 'cn-links';

import { loadSettings } from './lib/loadSettings';
import type { PageContext } from './lib/insights/detectItem';
import { detectFromUrl, findItemLinkOnPage } from './lib/insights/detectItem';
import { captureFindqcItem, captureFindqcSeller } from './lib/insights/findqcCapture';
import { findqcUrl, itemKey, redditSearchUrl } from './lib/insights/keys';
import type { InsightsResponse, ItemRef, Mention, MentionResult, QcMedia } from './lib/insights/types';
import { agentLabel } from './lib/agents';
import type { QcSite } from './lib/qcSites';
import { QC_SITE_KEY, qcSiteLabel, qcUrl } from './lib/qcSites';
import { kvGet, kvOnChange, kvSet } from './lib/tools/kv';
import { parseXianyu, XIANYU_AGENTS, xianyuAgentLink, xianyuSupport, xianyuUrl } from './lib/xianyu';
import type { WishItem } from './lib/tools/wishlist';
import { getWishlist, isWished, toggleWish } from './lib/tools/wishlist';

type Mode = 'tab' | 'open' | 'off';
const MODE_KEY = 'almSidebarMode';
const TABY_KEY = 'almSidebarTabY';
const FONT = `"Google Sans", "Product Sans", system-ui, -apple-system, "Segoe UI", sans-serif`;
const SERIF = `"Playfair Display", Georgia, "Times New Roman", serif`;

// ---------- tiny DOM helpers (all text goes through textContent: Reddit/FindQC text is untrusted) ----------

type Kids = (Node | string | null | undefined | false)[];
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, kids: Kids = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = String(v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, String(v));
  }
  for (const kid of kids) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(typeof kid === 'string' ? document.createTextNode(kid) : kid);
  }
  return el;
}

const link = (href: string, kids: Kids, cls = '') =>
  h('a', { href, target: '_blank', rel: 'noreferrer noopener', class: cls }, kids);

function ago(ts: number) {
  if (!ts) return '';
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)}d ago`;
  if (s < 86400 * 365) return `${Math.round(s / (86400 * 30))}mo ago`;
  return `${Math.round(s / (86400 * 365))}y ago`;
}

/** Resolves undefined if the background doesn't answer (extension reloaded, worker killed, timeout). */
function send<T>(message: object, timeoutMs = 45000): Promise<T | undefined> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(undefined), timeoutMs);
    const done = (v: T | undefined) => {
      window.clearTimeout(timer);
      resolve(v);
    };
    try {
      chrome.runtime.sendMessage(message, (res) => done(chrome.runtime.lastError ? undefined : (res as T)));
    } catch {
      done(undefined);
    }
  });
}

const RAW: Record<string, (id: string) => string> = {
  taobao: (id) => `https://item.taobao.com/item.htm?id=${id}`,
  tmall: (id) => `https://detail.tmall.com/item.htm?id=${id}`,
  '1688': (id) => `https://detail.1688.com/offer/${id}.html`,
  weidian: (id) => `https://weidian.com/item.html?itemID=${id}`,
  xianyu: (id) => xianyuUrl(id),
};

function cnLinkFor(item: ItemRef): CnLink | null {
  const raw = RAW[item.marketplace]?.(item.id);
  if (!raw) return null;
  const r = CnLink.safeInstantiate(raw);
  return r.success ? r.data : null;
}

// ---------- styles ----------

function css(theme: 'dark' | 'light') {
  const dark = theme === 'dark';
  return `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .wrap {
    --bg: ${dark ? '#171717' : '#ffffff'};
    --surface: ${dark ? '#262626' : '#f3f4f6'};
    --hover: ${dark ? '#404040' : '#e5e7eb'};
    --border: ${dark ? '#333333' : '#e5e7eb'};
    --text: ${dark ? '#fafafa' : '#171717'};
    --muted: ${dark ? '#a3a3a3' : '#6b7280'};
    --accent: ${dark ? '#ee5a85' : '#e0446f'};
    --cta-bg: ${dark ? '#fafafa' : '#171717'};
    --cta-text: ${dark ? '#171717' : '#fafafa'};
    --good: ${dark ? '#6fbf97' : '#2f7a57'};
    font-family: ${FONT}; color: var(--text); font-size: 13px; line-height: 1.45;
    -webkit-font-smoothing: antialiased;
  }
  a { color: inherit; text-decoration: none; }
  button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; }

  .tab {
    position: fixed; right: 0; top: 24%; z-index: 2147483000; touch-action: none; user-select: none;
    display: flex; flex-direction: column; align-items: center; gap: 6px;
    width: 42px; padding: 9px 0 10px; border-radius: 14px 0 0 14px;
    background: var(--bg); border: 1px solid var(--border); border-right: 0;
    box-shadow: 0 6px 24px rgba(0,0,0,${dark ? 0.45 : 0.12}); transition: width .15s ease, opacity .2s;
  }
  .tab:hover { width: 48px; }
  .tab img { width: 26px; height: 26px; border-radius: 7px; display: block; }
  .tab .count { min-width: 22px; padding: 1px 6px; border-radius: 999px; font-size: 11px; font-weight: 700; text-align: center;
    background: var(--surface); color: var(--muted); }
  .tab .count.hot { background: var(--accent); color: #fff; }
  .tab .lbl { writing-mode: vertical-rl; transform: rotate(180deg); font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
  .tab.hidden { opacity: 0; pointer-events: none; }
  .tab.dragging { cursor: grabbing; }
  .tab .count.none { display: none; }
  .field { display: flex; gap: 6px; }
  .field input { flex: 1; min-width: 0; height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--border);
    background: var(--bg); color: var(--text); font: inherit; outline: none; }
  .field input:focus { border-color: var(--muted); }
  .row { display: flex; align-items: center; gap: 8px; padding: 7px 4px; border-radius: 10px; }
  .row:hover { background: var(--hover); }
  .row .t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
  .row .k { font-size: 11px; color: var(--muted); flex: none; }
  .dot { width: 8px; height: 8px; border-radius: 999px; flex: none; background: var(--muted); }
  .dot.ok { background: var(--good); }
  .dot.bad { background: var(--accent); }
  .kv { display: flex; justify-content: space-between; font-size: 12px; padding: 3px 0; color: var(--muted); }
  .kv b { color: var(--text); font-weight: 600; }

  .panel {
    position: fixed; top: 12px; right: 12px; bottom: 12px; width: 384px; max-width: calc(100vw - 24px); z-index: 2147483001;
    display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--border); border-radius: 16px;
    box-shadow: 0 18px 60px rgba(0,0,0,${dark ? 0.55 : 0.18}); overflow: hidden;
    transform: translateX(calc(100% + 32px)); transition: transform .22s cubic-bezier(.2,.8,.2,1);
  }
  .panel.open { transform: translateX(0); }
  .head { display: flex; align-items: center; gap: 10px; padding: 12px 12px 12px 14px; border-bottom: 1px solid var(--border); }
  .head img { width: 26px; height: 26px; border-radius: 7px; }
  .brand { font-size: 17px; font-weight: 700; letter-spacing: -.02em; }
  .brand b { color: var(--accent); }
  .idchip { margin-left: 2px; padding: 3px 8px; border-radius: 999px; background: var(--surface); color: var(--muted); font-size: 11px;
    max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .head .sp { flex: 1; }
  .icon { width: 30px; height: 30px; border-radius: 999px; display: grid; place-items: center; color: var(--muted); }
  .icon:hover { background: var(--surface); color: var(--text); }
  .body { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px; scrollbar-width: thin; }

  .hero { padding: 4px 2px 2px; }
  .hero h2 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -.02em; line-height: 1.2; }
  .hero h2 em { font-family: ${SERIF}; font-style: italic; font-weight: 500; }
  .hero p { margin: 4px 0 0; color: var(--muted); font-size: 12px; }

  .actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .pill { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 13px; border-radius: 999px;
    background: var(--surface); font-weight: 600; font-size: 12px; white-space: nowrap; }
  .pill:hover { background: var(--hover); }
  .pill.cta { background: var(--cta-bg); color: var(--cta-text); }
  .pill.cta:hover { opacity: .9; }
  .pill.on { color: var(--accent); }
  .card .pill:not(.cta) { background: var(--bg); }
  .card .pill:not(.cta):hover { background: var(--hover); }

  .card { background: var(--surface); border-radius: 14px; padding: 12px; }
  .card-h { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
  .card-h h3 { margin: 0; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .card-h .sp { flex: 1; }
  .card-h a, .more { font-size: 12px; font-weight: 600; color: var(--accent); }
  .badge { padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: var(--bg); }
  .badge.hot { background: var(--accent); color: #fff; }

  .m { display: block; padding: 9px 10px; margin: 0 -4px; border-radius: 10px; }
  .m:hover { background: var(--hover); }
  .m-top { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--muted); }
  .sub { color: var(--text); font-weight: 700; }
  .kind { padding: 0 6px; border-radius: 999px; background: var(--bg); font-size: 10px; text-transform: uppercase; letter-spacing: .05em; }
  .m-title { margin-top: 3px; font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .m-text { margin-top: 2px; color: var(--muted); font-size: 12px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
  .empty { color: var(--muted); font-size: 12px; padding: 2px 0 4px; }
  .err { color: var(--muted); font-size: 11px; opacity: .8; margin-top: 6px; }
  .skel { height: 46px; border-radius: 10px; margin: 6px 0; background: linear-gradient(90deg, var(--bg) 0%, var(--hover) 50%, var(--bg) 100%);
    background-size: 200% 100%; animation: sh 1.2s infinite linear; }
  @keyframes sh { from { background-position: 200% 0; } to { background-position: -200% 0; } }

  .stats { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
  .stat { padding: 4px 9px; border-radius: 999px; background: var(--bg); font-size: 11px; font-weight: 600; }
  .stat b { color: var(--accent); }
  .stat.good b { color: var(--good); }
  .intel { margin: 0; font-size: 12.5px; }
  .tags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
  .tag { padding: 2px 8px; border-radius: 999px; border: 1px solid var(--border); font-size: 11px; color: var(--muted); }
  .review { margin-top: 8px; padding: 8px 10px; border-radius: 10px; background: var(--bg); font-size: 12px; color: var(--muted); }
  .review b { color: var(--text); }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 8px; }
  .grid a { display: block; aspect-ratio: 1; border-radius: 10px; overflow: hidden; background: var(--bg); }
  .grid img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .sec { margin-top: 10px; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .outfits { display: flex; gap: 8px; overflow-x: auto; margin-top: 6px; padding-bottom: 4px; scrollbar-width: thin; }
  .outfit { flex: 0 0 168px; padding: 9px 10px; border-radius: 12px; background: var(--bg); }
  .outfit .st { font-weight: 700; font-size: 12px; padding-bottom: 6px; margin-bottom: 4px; border-bottom: 1px solid var(--border); }
  .outfit .st::after { content: ''; display: block; width: 22px; height: 2px; background: var(--accent); margin-top: 6px; border-radius: 2px; }
  .pc { display: flex; gap: 6px; font-size: 11.5px; padding: 3px 0; }
  .pc span:first-child { color: var(--muted); width: 54px; flex: none; }
  .pc a { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pc a:hover { color: var(--accent); }
  .promo { background: var(--surface); border-radius: 14px; padding: 14px; }
  .promo h4 { margin: 0 0 4px; font-size: 15px; letter-spacing: -.01em; }
  .promo h4 em { font-family: ${SERIF}; font-style: italic; font-weight: 500; }
  .promo p { margin: 0 0 10px; color: var(--muted); font-size: 12px; }
  .foot { display: flex; align-items: center; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--border); font-size: 11px; color: var(--muted); }
  .foot .sp { flex: 1; }
  .seg { display: inline-flex; padding: 2px; border-radius: 999px; background: var(--surface); }
  .seg button { padding: 3px 9px; border-radius: 999px; font-size: 11px; color: var(--muted); }
  .seg button.on { background: var(--bg); color: var(--text); font-weight: 700; }
  .retry { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; background: var(--bg); font-size: 12px; color: var(--muted); }
  .retry .sp { flex: 1; }
  .src { padding: 0 6px; border-radius: 999px; font-size: 10px; letter-spacing: .04em; text-transform: uppercase; border: 1px solid var(--border); }
  .src.fq { color: var(--accent); border-color: var(--accent); }
  .mthumbs { display: flex; gap: 4px; margin-top: 6px; }
  .mthumbs img { width: 44px; height: 44px; object-fit: cover; border-radius: 8px; display: block; background: var(--bg); }
  .tile { position: relative; display: block; aspect-ratio: 1; border-radius: 10px; overflow: hidden; background: var(--bg); }
  .tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .tile .when { position: absolute; left: 4px; bottom: 4px; padding: 1px 6px; border-radius: 999px; font-size: 10px; font-weight: 700;
    background: rgba(0,0,0,.62); color: #fff; }
  .tile .play { position: absolute; inset: 0; display: grid; place-items: center; color: #fff; font-size: 22px; text-shadow: 0 2px 8px rgba(0,0,0,.6); }
  .tile.novid { display: grid; place-items: center; color: var(--muted); font-size: 11px; text-align: center; padding: 6px; }
  .vids { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; }
  .savebox { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; border: 1px dashed var(--accent); }
  .savebox.on { border-style: solid; background: var(--surface); }
  .savebox .star { font-size: 22px; color: var(--accent); line-height: 1; }
  .savebox .txt { flex: 1; min-width: 0; font-size: 12px; color: var(--muted); }
  .savebox .txt b { display: block; color: var(--text); font-size: 13px; }
  .toast { position: fixed; right: 24px; bottom: 24px; z-index: 2147483002; padding: 9px 14px; border-radius: 999px;
    background: var(--cta-bg); color: var(--cta-text); font-weight: 600; font-size: 12px; box-shadow: 0 8px 24px rgba(0,0,0,.3);
    opacity: 0; transform: translateY(6px); transition: all .2s; pointer-events: none; }
  .toast.show { opacity: 1; transform: none; }
  `;
}

const ICONS = {
  close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  refresh: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/></svg>',
};

function iconBtn(svg: string, title: string, onclick: () => void) {
  const b = h('button', { class: 'icon', title, 'aria-label': title, onclick });
  b.innerHTML = svg; // static, trusted markup
  return b;
}

// ---------- rendering ----------

function mentionRow(m: Mention) {
  const title = m.title || (m.kind === 'comment' ? '' : '(no title)');
  return link(
    m.permalink,
    [
      h('div', { class: 'm-top' }, [
        h('span', { class: 'sub', text: m.subreddit ? `r/${m.subreddit}` : 'Reddit' }),
        h('span', { class: 'kind', text: m.source === 'findqc' && m.kind === 'comment' ? 'review' : m.kind }),
        m.source === 'findqc' ? h('span', { class: 'src fq', title: 'Found by FindQC karma', text: 'FindQC' }) : null,
        m.score ? h('span', { text: `↑ ${m.score}` }) : null,
        m.numComments ? h('span', { text: `💬 ${m.numComments}` }) : null,
        h('span', { text: ago(m.created) }),
      ]),
      title ? h('div', { class: 'm-title', text: title }) : null,
      m.text ? h('div', { class: 'm-text', text: m.text }) : null,
      m.media?.length
        ? h('div', { class: 'mthumbs' }, m.media.slice(0, 5).map((x) => {
            const img = h('img', { src: x.thumb ?? x.url, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
            img.addEventListener('error', () => img.remove());
            return img;
          }))
        : null,
    ],
    'm'
  );
}

function retryBox(text: string, onRetry: () => void) {
  return h('div', { class: 'retry' }, [h('span', { text }), h('span', { class: 'sp' }), h('button', { class: 'pill', text: 'Retry', onclick: onRetry })]);
}

function mentionList(
  res: MentionResult | null | undefined,
  initial: number,
  emptyText: string,
  searchQ: string,
  status: { loading: boolean; retry?: () => void } = { loading: true }
) {
  const box = h('div');
  if (!res) {
    if (status.loading) {
      box.append(h('div', { class: 'skel' }), h('div', { class: 'skel' }), h('div', { class: 'skel' }));
    } else {
      box.append(retryBox('Reddit search did not answer.', status.retry ?? (() => {})));
      box.append(link(redditSearchUrl(searchQ), ['Search Reddit yourself →'], 'more'));
    }
    return box;
  }
  if (!res.mentions.length) {
    box.append(h('div', { class: 'empty', text: emptyText }));
  } else {
    const list = h('div');
    const draw = (n: number) => {
      list.replaceChildren(...res.mentions.slice(0, n).map(mentionRow));
      if (res.mentions.length > n) {
        list.append(
          h('button', { class: 'more', style: { padding: '6px 2px' }, text: `Show all ${res.mentions.length}`, onclick: () => draw(res.mentions.length) })
        );
      }
    };
    draw(initial);
    box.append(list);
  }
  if (res.errors.length) box.append(h('div', { class: 'err', text: `Partly unavailable: ${res.errors.join(' · ')}` }));
  box.append(link(redditSearchUrl(searchQ), ['Search Reddit yourself →'], 'more'));
  return box;
}

type State = {
  ctx: PageContext;
  data: InsightsResponse | null;
  agent: AgentWithRaw;
  wished: boolean;
  justSavedFindqc: boolean;
  qcSite: QcSite;
  /** true while a request is out; false once it answered or failed */
  loading: boolean;
  failed?: boolean;
  // home panel
  saved?: WishItem[];
  lookup?: { input: string; item: ItemRef | null; data: InsightsResponse | null; error?: string };
};

type Actions = {
  refresh: () => void;
  toast: (t: string) => void;
  setWished: (v: boolean) => void;
  redraw: () => void;
};

function agentLink(item: ItemRef, agent: AgentWithRaw): string | null {
  if (item.marketplace === 'xianyu') return xianyuAgentLink(agent, item.id);
  const cn = cnLinkFor(item);
  if (!cn) return null;
  try {
    return cn.as(agent, undefined, '27').href;
  } catch {
    return null;
  }
}

function renderHome(s: State, actions: Actions): Node[] {
  const out: Node[] = [];
  out.push(
    h('div', { class: 'hero' }, [
      h('h2', {}, ['Shop China. Pay ', h('em', { text: 'smarter.' })]),
      h('p', { text: 'Paste a Taobao, Weidian, 1688, Xianyu or agent link to check Reddit, QC and FindQC.' }),
    ])
  );

  const input = h('input', { type: 'text', placeholder: 'Paste a product link…', value: s.lookup?.input ?? '' }) as HTMLInputElement;
  const check = async () => {
    const value = input.value.trim();
    if (!value) return;
    const xy = parseXianyu(value);
    const r = CnLink.safeInstantiate(value);
    const ok = !!xy || (r.success && ['taobao', 'tmall', 'weidian', '1688'].includes(String((r.data as any).marketplace)));
    if (!ok) {
      s.lookup = { input: value, item: null, data: null, error: 'That is not a Taobao, Tmall, Weidian, 1688, Xianyu or agent product link.' };
      actions.redraw();
      return;
    }
    const d = r.success ? (r.data as any) : null;
    const item = xy ? { marketplace: 'xianyu', id: xy } : { marketplace: String(d?.marketplace), id: String(d?.id) };
    s.lookup = { input: value, item, data: null };
    actions.redraw();
    const data = await send<InsightsResponse>({ type: 'alm:insights', item });
    if (s.lookup?.item?.id === item.id) {
      s.lookup.data = data ?? { item: null, seller: null, findqc: null, findqcSeller: null, error: 'no answer' };
      actions.redraw();
    }
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') check();
  });
  const card = h('div', { class: 'card' }, [h('div', { class: 'field' }, [input, h('button', { class: 'pill cta', text: 'Check', onclick: check })])]);
  const lk = s.lookup;
  if (lk?.error) card.append(h('div', { class: 'err', text: lk.error }));
  if (lk?.item) {
    const item = lk.item;
    const buy = agentLink(item, s.agent);
    card.append(
      h('div', { class: 'actions', style: { marginTop: '10px' } }, [
        buy ? link(buy, [s.agent === 'raw' ? 'Open item' : `Buy on ${agentLabel(s.agent)}`], 'pill cta') : null,
        item.marketplace === 'xianyu' ? null : link(qcUrl(s.qcSite, item, lk.data?.qcMore?.uufindsId), [`QC on ${qcSiteLabel(s.qcSite)}`], 'pill'),
      ]),
      h('div', { class: 'sec', text: `On Reddit${lk.data?.item ? ` · ${lk.data.item.mentions.length}` : ''}` }),
      mentionList(lk.data?.item, 3, 'No Reddit posts or comments mention this item id yet.', item.id, { loading: !lk.data, retry: check })
    );
    const fq = lk.data?.findqc;
    if (fq?.intelligence) card.append(h('div', { class: 'sec', text: 'FindQC' }), h('p', { class: 'intel', text: fq.intelligence }));
  }
  out.push(card);

  const saved = s.saved ?? [];
  const savedCard = h('div', { class: 'card' }, [
    h('div', { class: 'card-h' }, [h('h3', { text: 'Saved items' }), h('span', { class: 'badge', text: String(saved.length) }), h('span', { class: 'sp' })]),
  ]);
  if (!saved.length) {
    savedCard.append(h('div', { class: 'empty', text: 'Nothing saved yet. On any product page, press "☆ Save item" in the Almanus bar at the top or in this sidebar. Saved items wait here and in the popup → Saved, ready to buy with your agent.' }));
  } else {
    for (const w of saved.slice(0, 6)) {
      const href = agentLink({ marketplace: w.marketplace, id: w.id }, s.agent) ?? w.url;
      savedCard.append(link(href, [h('span', { class: 't', text: w.title || `${w.marketplace} ${w.id}` }), h('span', { class: 'k', text: ago(w.addedAt) })], 'row'));
    }
    if (saved.length > 6) savedCard.append(h('div', { class: 'empty', text: `+${saved.length - 6} more in the Almanus popup → Saved` }));
  }
  out.push(savedCard);
  return out;
}

function whenLabel(t?: number) {
  return t ? ago(t) : '';
}

function mediaTile(m: QcMedia) {
  const kids: Kids = [];
  const src = m.thumb ?? (m.type === 'image' ? m.url : undefined);
  if (src) {
    const img = h('img', { src, alt: m.type === 'video' ? 'QC video' : 'QC photo', loading: 'lazy', referrerpolicy: 'no-referrer' });
    kids.push(img);
  }
  if (m.type === 'video' && src) kids.push(h('span', { class: 'play', text: '▶' }));
  const w = whenLabel(m.t);
  if (w) kids.push(h('span', { class: 'when', text: w }));
  const a = link(m.type === 'video' ? m.url : m.link || m.url, kids, `tile${!src && m.type === 'video' ? ' novid' : ''}`);
  a.title = [m.label, w].filter(Boolean).join(' · ');
  if (!src && m.type === 'video') a.prepend(`▶ ${m.label ?? 'QC video'}`);
  a.querySelector('img')?.addEventListener('error', () => {
    if (m.type !== 'video') {
      a.remove();
      return;
    }
    a.querySelector('img')?.remove();
    a.querySelector('.play')?.remove();
    a.classList.add('novid');
    a.prepend(`▶ ${m.label ?? 'QC video'}`);
  });
  return a;
}

function mediaCard(title: string, list: QcMedia[], cls: 'grid' | 'vids', max: number, more: Node | null, s: State, emptyText: string) {
  const card = h('div', { class: 'card' }, [
    h('div', { class: 'card-h' }, [
      h('h3', { text: title }),
      s.data ? h('span', { class: `badge${list.length ? ' hot' : ''}`, text: String(list.length) }) : null,
      h('span', { class: 'sp' }),
      list.length ? h('span', { class: 'k', style: { fontSize: '11px', color: 'var(--muted)' }, text: 'newest first' }) : null,
    ]),
  ]);
  if (!s.data && s.loading) {
    card.append(h('div', { class: 'skel' }));
  } else if (!list.length) {
    card.append(h('div', { class: 'empty', text: emptyText }));
  } else {
    const box = h('div', { class: cls, style: cls === 'grid' ? { marginTop: '0' } : {} });
    const draw = (n: number) => {
      box.replaceChildren(...list.slice(0, n).map(mediaTile));
    };
    draw(max);
    card.append(box);
    if (list.length > max) {
      const btn = h('button', { class: 'more', style: { padding: '8px 2px 0' }, text: `Show all ${list.length}` });
      btn.addEventListener('click', () => {
        draw(list.length);
        btn.remove();
      });
      card.append(btn);
    }
  }
  if (more) card.append(h('div', { style: { marginTop: '8px' } }, [more]));
  return card;
}

function saveBox(s: State, actions: Actions, item: ItemRef) {
  const data = s.data;
  return h('div', { class: `savebox${s.wished ? ' on' : ''}` }, [
    h('span', { class: 'star', text: s.wished ? '★' : '☆' }),
    h('div', { class: 'txt' }, [
      h('b', { text: s.wished ? 'Saved to your list' : 'Save this item for later' }),
      s.wished ? 'Find it in the Almanus popup → Saved, with Buy and QC buttons.' : 'Keeps it in the Almanus popup → Saved so you can compare and buy later.',
    ]),
    h('button', {
      class: `pill${s.wished ? '' : ' cta'}`,
      text: s.wished ? 'Remove' : '☆ Save',
      onclick: async () => {
        const raw = RAW[item.marketplace]?.(item.id) ?? location.href;
        const title = (data?.findqc?.title || document.title || `${item.marketplace} ${item.id}`).replace(/\s+/g, ' ').trim().slice(0, 120);
        const on = await toggleWish({ marketplace: item.marketplace, id: item.id, title, url: raw });
        actions.setWished(on);
        actions.toast(on ? 'Saved: Almanus popup → Saved' : 'Removed from your list');
      },
    }),
  ]);
}

function renderBody(s: State, actions: Actions) {
  if (s.ctx.site === 'home') return renderHome(s, actions);
  const { ctx, data } = s;
  const item = ctx.item;
  const out: Node[] = [];
  const onQcSite = ctx.site === 'doppel' || ctx.site === 'findqc';
  const retry = () => actions.refresh();

  const nItem = data?.item?.mentions.length ?? 0;
  out.push(
    h('div', { class: 'hero' }, [
      h('h2', {}, item ? ['What people ', h('em', { text: 'say.' })] : ['This store on ', h('em', { text: 'Reddit.' })]),
      h('p', {
        text: item
          ? `${item.marketplace} · ${item.id}${data?.item ? ` · ${nItem} Reddit mention${nItem === 1 ? '' : 's'}` : ''}`
          : `${ctx.seller ?? ''}`,
      }),
    ])
  );

  if (s.failed && !item) out.push(retryBox('Almanus could not load data for this page.', retry));

  const isXianyu = item?.marketplace === 'xianyu';
  if (item) {
    const acts = h('div', { class: 'actions' });
    if (s.agent && !location.hostname.includes(String(s.agent))) {
      const buy = agentLink(item, s.agent);
      if (buy) acts.append(link(buy, [s.agent === 'raw' ? 'Open item' : `Buy on ${agentLabel(s.agent)}`], 'pill cta'));
    }
    if (isXianyu) {
      // Your agent can't buy from Xianyu: offer the ones that can.
      if (!xianyuSupport(s.agent)) {
        for (const a of XIANYU_AGENTS.filter((x) => xianyuSupport(x) === 'direct')) {
          acts.append(link(xianyuAgentLink(a, item.id)!, [`Buy on ${agentLabel(a)}`], 'pill'));
        }
      }
      if (!/goofish\.com$/.test(location.hostname)) acts.append(link(xianyuUrl(item.id), ['Open on Goofish'], 'pill'));
    } else {
      const qcHost = s.qcSite === 'doppel' ? 'doppel' : s.qcSite === 'findqc' ? 'findqc' : '';
      if (ctx.site !== qcHost || !qcHost) acts.append(link(qcUrl(s.qcSite, item, data?.qcMore?.uufindsId), [`QC on ${qcSiteLabel(s.qcSite)}`], 'pill'));
    }
    out.push(acts);
    out.push(saveBox(s, actions, item));
    if (isXianyu) {
      out.push(
        h('div', { class: 'card' }, [
          h('div', { class: 'card-h' }, [h('h3', { text: 'Xianyu item' }), h('span', { class: 'sp' })]),
          h('p', {
            class: 'intel',
            text: 'Second-hand listing: each one is a single item, so there are no QC photos or sales stats. Ask your agent for photos before you pay.',
          }),
          h('div', { class: 'sec', text: 'Agents that can buy it' }),
          ...XIANYU_AGENTS.map((a) =>
            link(xianyuAgentLink(a, item.id)!, [
              h('span', { class: 't', text: agentLabel(a) }),
              h('span', { class: 'k', text: xianyuSupport(a) === 'direct' ? 'opens the item' : xianyuSupport(a) === 'form' ? 'order form' : 'needs login' }),
            ], 'row')
          ),
        ])
      );
    }

    // 1. Reddit mentions (Reddit + PullPush archive + FindQC karma), newest first
    out.push(
      h('div', { class: 'card' }, [
        h('div', { class: 'card-h' }, [
          h('h3', { text: 'Reddit mentions' }),
          data?.item ? h('span', { class: `badge${nItem ? ' hot' : ''}`, text: String(nItem) }) : null,
          h('span', { class: 'sp' }),
          nItem ? h('span', { style: { fontSize: '11px', color: 'var(--muted)' }, text: 'newest first' }) : null,
        ]),
        mentionList(data?.item, 5, 'No Reddit posts or comments mention this item id yet.', item.id, { loading: s.loading, retry }),
        data?.findqc?.karmaUrl ? link(data.findqc.karmaUrl, ['All FindQC karma posts →'], 'more') : null,
      ])
    );

    // 2. QC videos, 3. QC photos (not on doppel.fit / FindQC, which already show their own)
    if (!onQcSite && !isXianyu) {
      const media = data?.media ?? [];
      const videos = media.filter((m) => m.type === 'video');
      const photos = media.filter((m) => m.type === 'image');
      const more = data?.qcMore;
      const moreLink = (n: number | undefined, what: string) =>
        link(qcUrl(s.qcSite, item, more?.uufindsId), [`${n ? `${n.toLocaleString('en')} ${what}` : `More ${what}`} on ${qcSiteLabel(s.qcSite)} →`], 'more');
      out.push(
        mediaCard('QC videos', videos, 'vids', 4, videos.length || more?.videos ? moreLink(undefined, 'videos') : null, s,
          'No QC videos found on Reddit or UUFinds for this item yet.'),
        mediaCard('QC photos', photos, 'grid', 9, moreLink(more?.photos, 'QC photos'), s,
          'No QC photos in Reddit posts yet. Open the item on FindQC once and Almanus keeps its photos here.')
      );
    }
  }

  // Seller / store
  const fq = data?.findqc ?? null;
  const fqSeller = data?.findqcSeller ?? null;
  const sellerName = fqSeller?.name || fq?.seller?.name || ctx.seller;
  if (sellerName || data?.seller) {
    const rating = fqSeller?.rating || fq?.seller?.rating;
    const card = h('div', { class: 'card' }, [
      h('div', { class: 'card-h' }, [
        h('h3', { text: ctx.site === 'yupoo' ? 'Store' : 'Seller' }),
        data?.seller ? h('span', { class: `badge${data.seller.mentions.length ? ' hot' : ''}`, text: String(data.seller.mentions.length) }) : null,
        h('span', { class: 'sp' }),
        fqSeller?.url ? link(fqSeller.url, ['FindQC seller →']) : null,
      ]),
      h('div', { class: 'stats' }, [
        sellerName ? h('span', { class: 'stat', text: sellerName }) : null,
        rating ? h('span', { class: 'stat' }, [h('b', { text: `★ ${rating}` })]) : null,
      ]),
      fqSeller?.intelligence ? h('p', { class: 'intel', text: fqSeller.intelligence }) : null,
    ]);
    if (data?.seller) {
      card.append(mentionList(data.seller, 3, 'No Reddit threads mention this seller by name.', sellerName ?? '', { loading: false, retry }));
    } else if (!data && s.loading) {
      card.append(h('div', { class: 'skel' }));
    } else if (sellerName && data) {
      card.append(h('div', { class: 'empty', text: 'Seller name is not searchable on Reddit (non-latin name).' }));
    }
    out.push(card);
  }

  // FindQC intel (photos are in the QC photos card above)
  if (item && fq) {
    const stats = h('div', { class: 'stats' }, [
      fq.karma !== undefined ? h('span', { class: 'stat' }, ['karma ', h('b', { text: String(fq.karma) })]) : null,
      fq.review?.rating ? h('span', { class: 'stat' }, [h('b', { text: `★ ${fq.review.rating}` }), fq.review.count ? ` (${fq.review.count})` : '']) : null,
      fq.premiumQcCount ? h('span', { class: 'stat', text: `${fq.premiumQcCount} premium QC` }) : null,
      fq.avgDispatchDays !== undefined ? h('span', { class: 'stat good' }, ['dispatch ', h('b', { text: `${fq.avgDispatchDays}d` })]) : null,
      fq.avgTransitDays !== undefined ? h('span', { class: 'stat good' }, ['transit ', h('b', { text: `${fq.avgTransitDays}d` })]) : null,
      fq.price ? h('span', { class: 'stat', text: fq.price }) : null,
    ]);
    const card = h('div', { class: 'card' }, [
      h('div', { class: 'card-h' }, [
        h('h3', { text: 'FindQC' }),
        h('span', { class: 'badge', text: s.justSavedFindqc ? 'saved now' : `saved ${ago(fq.savedAt)}` }),
        h('span', { class: 'sp' }),
        ctx.site === 'findqc' ? null : link(fq.url, ['Open →']),
      ]),
      stats.childElementCount ? stats : null,
      fq.intelligence ? h('div', { class: 'sec', style: { marginTop: '0' }, text: 'Product intelligence' }) : null,
      fq.intelligence ? h('p', { class: 'intel', text: fq.intelligence }) : null,
      fq.tags.length ? h('div', { class: 'tags' }, fq.tags.map((t) => h('span', { class: 'tag', text: t }))) : null,
      fq.review?.text ? h('div', { class: 'review' }, [h('b', { text: 'Buyer review · ' }), fq.review.text]) : null,
    ]);
    if (fq.outfits.length) {
      card.append(h('div', { class: 'sec', text: 'Outfit ideas' }));
      card.append(
        h(
          'div',
          { class: 'outfits' },
          fq.outfits.map((o) =>
            h('div', { class: 'outfit' }, [
              h('div', { class: 'st', text: o.style }),
              ...o.pieces.map((pc) =>
                h('div', { class: 'pc' }, [
                  h('span', { text: pc.slot }),
                  link(`https://www.google.com/search?q=${encodeURIComponent(pc.name)}`, [pc.name]),
                ])
              ),
            ])
          )
        )
      );
    }
    out.push(card);
  } else if (item && !isXianyu && ctx.site !== 'findqc') {
    out.push(
      h('div', { class: 'promo' }, [
        h('h4', {}, ['FindQC ', h('em', { text: 'intel.' })]),
        h('p', {
          text: 'Open this item on FindQC once. Almanus keeps its karma (Reddit reviews), QC photos, shipping times and outfit ideas, and shows them here.',
        }),
        link(findqcUrl(item), ['Open on FindQC →'], 'pill cta'),
      ])
    );
  } else if (item && ctx.site === 'findqc' && data) {
    out.push(h('div', { class: 'promo' }, [h('p', { style: { margin: 0 }, text: 'Reading this FindQC page… scroll down so karma posts and QC photos load, Almanus saves them automatically.' })]));
  }

  return out;
}

// ---------- app ----------

async function main() {
  if (window.top !== window) return;
  if (document.getElementById('almanus-sidebar-host')) return;

  const { [MODE_KEY]: initialMode } = await kvGet<Record<string, Mode>>({ [MODE_KEY]: 'tab' });
  let mode: Mode = initialMode;
  const settings = await loadSettings();
  const theme: 'dark' | 'light' = settings?.theme ?? 'dark';
  let agent = (settings?.myAgent ?? 'superbuy') as AgentWithRaw;
  let { [QC_SITE_KEY]: qcSite } = await kvGet<Record<string, QcSite>>({ [QC_SITE_KEY]: 'doppel' });

  // FindQC seller pages: just remember the seller, no sidebar needed.
  if (/(^|\.)findqc\.com$/.test(location.hostname) && /^\/sellers\//.test(location.pathname)) {
    captureFindqcSeller();
  }

  const host = h('div', { id: 'almanus-sidebar-host' });
  const root = host.attachShadow({ mode: 'open' });
  const style = h('style', { text: css(theme) });
  const wrap = h('div', { class: 'wrap' });
  root.append(style, wrap);

  const iconUrl = chrome.runtime.getURL('public/icons/icon-48.png');
  const count = h('span', { class: 'count', text: '·' });
  const tabLabel = h('span', { class: 'lbl', text: 'reddit' });
  const tab = h('button', { class: 'tab', title: 'Almanus: Reddit mentions, seller & FindQC intel', 'aria-label': 'Open Almanus sidebar' }, [
    h('img', { src: iconUrl, alt: '' }),
    count,
    tabLabel,
  ]);
  const panel = h('aside', { class: 'panel', 'aria-label': 'Almanus' });
  const toastEl = h('div', { class: 'toast' });
  wrap.append(tab, panel, toastEl);

  let toastTimer = 0;
  const toast = (t: string) => {
    toastEl.textContent = t;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 1800);
  };

  let state: State | null = null;
  let open = false;
  let loadSeq = 0;

  const setOpen = (v: boolean) => {
    open = v;
    panel.classList.toggle('open', v);
    tab.classList.toggle('hidden', v);
  };
  // Drag the tab up/down so it never sits on a site's own buttons; click opens the panel.
  const { [TABY_KEY]: savedY } = await kvGet<Record<string, number>>({ [TABY_KEY]: 0.24 });
  const placeTab = (frac: number) => {
    const f = Math.min(0.9, Math.max(0.06, frac));
    tab.style.top = `${Math.round(f * 100)}%`;
    return f;
  };
  let tabFrac = placeTab(savedY);
  let drag: { y0: number; top0: number; moved: boolean } | null = null;
  tab.addEventListener('pointerdown', (e) => {
    drag = { y0: e.clientY, top0: tab.getBoundingClientRect().top, moved: false };
    tab.setPointerCapture(e.pointerId);
  });
  tab.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = e.clientY - drag.y0;
    if (Math.abs(dy) > 5) drag.moved = true;
    if (drag.moved) {
      tab.classList.add('dragging');
      tabFrac = placeTab((drag.top0 + dy) / window.innerHeight);
    }
  });
  tab.addEventListener('pointerup', () => {
    if (!drag) return;
    const { moved } = drag;
    drag = null;
    tab.classList.remove('dragging');
    if (moved) kvSet({ [TABY_KEY]: tabFrac });
    else setOpen(true);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) setOpen(false);
  });

  const draw = () => {
    if (!state) return;
    const s = state;
    const head = h('div', { class: 'head' }, [
      h('img', { src: iconUrl, alt: '' }),
      h('span', { class: 'brand' }, ['almanus', h('b', { text: '.' })]),
      s.ctx.item ? h('span', { class: 'idchip', title: itemKey(s.ctx.item), text: `${s.ctx.item.marketplace} ${s.ctx.item.id}` }) : null,
      h('span', { class: 'sp' }),
      s.ctx.site === 'home' ? null : iconBtn(ICONS.refresh, 'Refresh', () => load(true)),
      iconBtn(ICONS.close, 'Close (Esc)', () => setOpen(false)),
    ]);
    const body = h('div', { class: 'body' }, renderBody(s, { refresh: () => load(true), toast, setWished: (v) => { s.wished = v; draw(); }, redraw: draw }));
    const seg = h('div', { class: 'seg' }, (
      [
        ['tab', 'Tab'],
        ['open', 'Auto-open'],
        ['off', 'Off'],
      ] as [Mode, string][]
    ).map(([m, label]) =>
      h('button', {
        class: mode === m ? 'on' : '',
        text: label,
        onclick: async () => {
          mode = m;
          await kvSet({ [MODE_KEY]: m });
          if (m === 'off') {
            toast('Sidebar off. Turn it back on in the Almanus popup → Settings');
            setTimeout(() => host.remove(), 1200);
          }
          draw();
        },
      })
    ));
    const foot = h('div', { class: 'foot' }, [h('span', { text: 'Sidebar' }), seg, h('span', { class: 'sp' }), h('span', { text: 'Reddit · FindQC · UUFinds' })]);
    const scroll = panel.querySelector('.body')?.scrollTop ?? 0;
    panel.replaceChildren(head, body, foot);
    body.scrollTop = scroll;

    const n = s.data?.item?.mentions.length ?? s.data?.seller?.mentions.length;
    tab.title = s.ctx.site === 'home' ? 'Almanus' : `Almanus: ${n ?? 0} Reddit mentions, QC videos & photos`;
    count.textContent = s.data ? String(n ?? 0) : '·';
    count.classList.toggle('hot', !!n);
    count.classList.toggle('none', s.ctx.site === 'home');
    tabLabel.textContent = s.ctx.site === 'home' ? 'almanus' : 'reddit';
  };

  async function load(force = false, attempt = 0): Promise<void> {
    if (!state) return;
    const seq = ++loadSeq;
    state.loading = true;
    state.failed = false;
    if (force) state.data = null;
    draw();
    const res = await send<InsightsResponse>({ type: 'alm:insights', item: state.ctx.item, seller: state.ctx.seller, force });
    if (seq !== loadSeq || !state) return;
    if (!res || res.error) {
      // The background worker may have been asleep or restarted: try once more on its own.
      if (attempt === 0) {
        load(force, 1);
        return;
      }
      state.loading = false;
      state.failed = true;
      if (!state.data) state.data = null;
      draw();
      return;
    }
    state.loading = false;
    state.data = res;
    draw();
  }

  function detect(): PageContext | null {
    const ctx = detectFromUrl(location.href);
    if (ctx?.site === 'yupoo') {
      const item = findItemLinkOnPage(document);
      // Store slug alone is too generic to search; people paste "store.x.yupoo.com".
      return { ...ctx, item, seller: `${ctx.seller}.x.yupoo.com` };
    }
    return ctx;
  }

  let lastHref = '';
  let lastKey = '';
  async function sync() {
    if (location.href === lastHref) return;
    lastHref = location.href;
    const ctx: PageContext = detect() ?? { item: null, site: 'home' };
    const key = `${ctx.site}|${ctx.item ? itemKey(ctx.item) : ''}|${ctx.seller ?? ''}`;
    if (key === lastKey) return;
    lastKey = key;

    if (mode === 'off') {
      host.remove();
      state = null;
      return;
    }
    if (!host.isConnected) document.documentElement.append(host);
    const wished = ctx.item ? await isWished(ctx.item.marketplace, ctx.item.id).catch(() => false) : false;
    const prevLookup = state?.lookup;
    state = { ctx, data: null, agent, qcSite, wished, justSavedFindqc: false, loading: ctx.site !== 'home' };
    if (ctx.site === 'home') {
      // Nothing to look up on non-item pages: show the link checker and saved items.
      const s = state;
      s.lookup = prevLookup;
      draw();
      getWishlist().then((w) => { s.saved = w.sort((a, b) => b.addedAt - a.addedAt); draw(); }).catch(() => {});
      return;
    }
    draw();
    if (mode === 'open') setOpen(true);
    load();

    if (ctx.site === 'findqc' && ctx.item) {
      const mall = location.pathname.split('/')[2] ?? '';
      const item = ctx.item;
      const capture = async () => {
        const snap = await captureFindqcItem(item, mall);
        if (snap && state && state.ctx.item && itemKey(state.ctx.item) === itemKey(item)) {
          state.justSavedFindqc = true;
          load();
        }
      };
      await capture();
      // Premium QC and outfit ideas load as you scroll: save again when scrolling settles.
      let t = 0;
      let runs = 0;
      const onScroll = () => {
        window.clearTimeout(t);
        t = window.setTimeout(() => {
          if (!state?.ctx.item || itemKey(state.ctx.item) !== itemKey(item) || runs > 8) {
            window.removeEventListener('scroll', onScroll);
            return;
          }
          runs += 1;
          capture();
        }, 1500);
      };
      window.addEventListener('scroll', onScroll, { passive: true });
    }
  }

  await sync();
  // Single-page sites (doppel.fit, FindQC, Superbuy) change URL without reloading.
  window.setInterval(() => {
    try {
      sync();
    } catch {
      /* extension reloaded */
    }
  }, 1200);

  kvOnChange((changes, area) => {
    if (area !== 'local') return;
    // Agent / QC site changed in the popup: redraw with the new choice.
    if (changes.myAgent || changes[QC_SITE_KEY]) {
      if (changes.myAgent?.newValue) agent = changes.myAgent.newValue as AgentWithRaw;
      if (changes[QC_SITE_KEY]?.newValue) qcSite = changes[QC_SITE_KEY].newValue as QcSite;
      if (state) {
        state.agent = agent;
        state.qcSite = qcSite;
        draw();
      }
    }
    if (changes.almWishlist && state?.ctx.item) {
      const it = state.ctx.item;
      isWished(it.marketplace, it.id).then((w) => { if (state) { state.wished = w; draw(); } }).catch(() => {});
    }
    if (!changes[MODE_KEY]) return;
    mode = changes[MODE_KEY].newValue as Mode;
    lastHref = '';
    lastKey = '';
    sync();
  });
}

main();
