import type { Agent, AgentWithRaw } from 'cn-links';
import { CnLink, detectAgent, detectMarketplace } from 'cn-links';

import { Button } from './components';
import { Config } from './Config';
import { agentLabel, barOrder } from './lib/agents';
import type { ItemStats } from './lib/insights/stats';
import type { QcSite } from './lib/qcSites';
import { QC_SITE_KEY, qcSiteLabel, qcUrl } from './lib/qcSites';
import { kvGet } from './lib/tools/kv';
import { parseXianyu, XIANYU_AGENTS, XIANYU_MODE_LABEL, xianyuAgentLink, xianyuSupport, xianyuUrl } from './lib/xianyu';
import {
  addObserver,
  handleExceptionElements,
  undoExceptionElements,
} from './lib/handleExceptionElements';
import { getImageAgent } from './lib/html/getImageAgent';
import { getPlatformImage } from './lib/html/getPlatformImage';
import { loadSettings } from './lib/loadSettings';
import { isWished, toggleWish } from './lib/tools/wishlist';
import { agentsWhereStickyIsNotAStyle, placeToolbar } from './lib/placeToolbar';
import type { CurrentPage, Settings } from './models';

function getThemeVars(theme: 'dark' | 'light') {
  // Tokens mirror doppel.fit: neutral-900 canvas, neutral-800 surfaces, pink accent, white CTA.
  if (theme === 'light') {
    return {
      bg: 'rgba(255, 255, 255, 0.96)',
      border: '#e5e7eb',
      shadow: '0 2px 14px rgba(0, 0, 0, 0.08)',
      textPrimary: '#171717',
      textSecondary: '#525252',
      btnBg: '#f3f4f6',
      btnBorder: 'transparent',
      btnHoverBg: '#e5e7eb',
      btnActive: '#171717',
      btnActiveBorder: 'transparent',
      btnActiveText: '#fafafa',
      qcBg: 'rgba(224, 68, 111, 0.1)',
      qcBorder: 'rgba(224, 68, 111, 0.35)',
      qcText: '#c0325a',
      closeColor: 'rgba(0,0,0,0.35)',
      logo: '#171717',
      accent: '#e0446f',
    };
  }
  return {
    bg: 'rgba(23, 23, 23, 0.94)',
    border: 'rgba(64, 64, 64, 0.8)',
    shadow: '0 4px 24px rgba(0, 0, 0, 0.45)',
    textPrimary: '#fafafa',
    textSecondary: '#a3a3a3',
    btnBg: '#262626',
    btnBorder: 'transparent',
    btnHoverBg: '#404040',
    btnActive: '#fafafa',
    btnActiveBorder: 'transparent',
    btnActiveText: '#171717',
    qcBg: 'rgba(238, 90, 133, 0.16)',
    qcBorder: 'rgba(238, 90, 133, 0.45)',
    qcText: '#fda4bd',
    closeColor: 'rgba(255,255,255,0.4)',
    logo: '#fafafa',
    accent: '#ee5a85',
  };
}

const FONT = `"Google Sans", "Product Sans", system-ui, -apple-system, "Segoe UI", sans-serif`;

function injectStyles(theme: 'dark' | 'light') {
  const existing = document.getElementById('almanus-toolbar-styles');
  if (existing) existing.remove();
  const v = getThemeVars(theme);
  const style = document.createElement('style');
  style.id = 'almanus-toolbar-styles';
  style.textContent = `
    @keyframes almanus-slide-down {
      from { transform: translateY(-100%); opacity: 0; }
      to   { transform: translateY(0);     opacity: 1; }
    }
    @keyframes almanus-fade-in {
      from { opacity: 0; transform: translateY(-2px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    .ra-ext-toolbar, .ra-ext-toolbar * { box-sizing: border-box; }
    .almanus-logo {
      font-family: ${FONT} !important;
      font-size: 17px !important;
      font-weight: 600 !important;
      letter-spacing: -0.045em !important;
      color: ${v.logo} !important;
      text-decoration: none !important;
      margin-right: 6px !important;
      flex-shrink: 0 !important;
    }
    .almanus-logo b { color: ${v.accent} !important; font-weight: 700 !important; }
    .almanus-btn {
      display: inline-flex !important;
      align-items: center !important;
      gap: 6px !important;
      margin: 0 2px !important;
      padding: 7px 13px !important;
      border-radius: 999px !important;
      border: 1px solid ${v.btnBorder} !important;
      background: ${v.btnBg} !important;
      color: ${v.textPrimary} !important;
      text-decoration: none !important;
      font-size: 12px !important;
      font-weight: 500 !important;
      font-family: ${FONT} !important;
      letter-spacing: 0 !important;
      white-space: nowrap !important;
      transition: background 0.15s ease, transform 0.12s ease !important;
      cursor: pointer !important;
      line-height: 1 !important;
    }
    .almanus-btn:hover { background: ${v.btnHoverBg} !important; }
    .almanus-btn:active { transform: scale(0.97) !important; }
    .almanus-btn-primary {
      background: ${v.btnActive} !important;
      border-color: ${v.btnActiveBorder} !important;
      color: ${v.btnActiveText} !important;
      font-weight: 600 !important;
    }
    .almanus-btn-primary:hover { background: ${v.btnActive} !important; filter: brightness(0.9) !important; }
    .almanus-btn-qc {
      background: ${v.qcBg} !important;
      border-color: ${v.qcBorder} !important;
      color: ${v.qcText} !important;
    }
    .almanus-btn-qc:hover { background: ${v.qcBg} !important; filter: brightness(1.15) !important; }
    .almanus-btn-stat { color: ${v.textSecondary} !important; }
    .almanus-btn-muted { opacity: .55 !important; }
    .almanus-note { font: 500 11px ${FONT} !important; color: ${v.textSecondary} !important; white-space: nowrap !important; margin: 0 6px !important; }
    .almanus-tag { display: inline-flex !important; align-items: center !important; gap: 5px !important; padding: 4px 9px !important; border-radius: 999px !important;
      background: rgba(255, 230, 15, 0.14) !important; color: ${v.textPrimary} !important; font: 600 11px ${FONT} !important; white-space: nowrap !important; }
    .almanus-btn-save { border-color: ${v.qcBorder} !important; }
    .almanus-btn-save .almanus-star { color: ${v.accent} !important; font-size: 14px !important; line-height: 1 !important; }
    .almanus-btn-saved { color: ${v.accent} !important; border-color: ${v.qcBorder} !important; background: ${v.qcBg} !important; }
    .almanus-pop {
      position: fixed !important; z-index: 2147483646 !important; width: 340px !important; max-height: 70vh !important; overflow: auto !important;
      padding: 14px !important; border-radius: 16px !important; background: ${theme === 'dark' ? '#171717' : '#ffffff'} !important;
      border: 1px solid ${v.border} !important; box-shadow: ${v.shadow} !important; color: ${v.textPrimary} !important;
      font: 400 12px/1.45 ${FONT} !important; text-align: left !important; animation: almanus-fade-in 0.14s ease-out both;
    }
    .almanus-pop * { font-family: ${FONT} !important; box-sizing: border-box !important; }
    .almanus-pop a { color: ${v.accent} !important; text-decoration: none !important; font-weight: 600 !important; }
    .almanus-pop .ap-h { display: flex !important; align-items: baseline !important; gap: 6px !important; margin-bottom: 10px !important; }
    .almanus-pop .ap-h b { font-size: 15px !important; font-weight: 700 !important; letter-spacing: -0.02em !important; }
    .almanus-pop .ap-h em { font-family: "Playfair Display", Georgia, serif !important; font-style: italic !important; font-weight: 500 !important; color: ${v.accent} !important; }
    .almanus-pop .ap-h span { margin-left: auto !important; color: ${v.textSecondary} !important; font-size: 11px !important; }
    .almanus-pop .ap-tiles { display: grid !important; grid-template-columns: repeat(3, 1fr) !important; gap: 6px !important; }
    .almanus-pop .ap-tile { padding: 8px 9px !important; border-radius: 12px !important; background: ${v.btnBg} !important; }
    .almanus-pop .ap-tile i { display: block !important; font-style: normal !important; font-size: 10px !important; letter-spacing: .05em !important; text-transform: uppercase !important; color: ${v.textSecondary} !important; }
    .almanus-pop .ap-tile b { display: block !important; font-size: 14px !important; font-weight: 700 !important; margin-top: 2px !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }
    .almanus-pop .ap-sec { margin: 12px 0 6px !important; font-size: 10.5px !important; font-weight: 700 !important; letter-spacing: .06em !important; text-transform: uppercase !important; color: ${v.textSecondary} !important; }
    .almanus-pop .ap-bars { display: flex !important; align-items: flex-end !important; gap: 3px !important; height: 54px !important; }
    .almanus-pop .ap-bar { flex: 1 !important; display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: flex-end !important; height: 100% !important; }
    .almanus-pop .ap-bar div { width: 100% !important; min-height: 2px !important; border-radius: 4px 4px 1px 1px !important; background: ${v.accent} !important; opacity: .85 !important; }
    .almanus-pop .ap-bar span { font-size: 8.5px !important; color: ${v.textSecondary} !important; margin-top: 3px !important; }
    .almanus-pop .ap-kv { display: flex !important; justify-content: space-between !important; padding: 3px 0 !important; color: ${v.textSecondary} !important; }
    .almanus-pop .ap-kv b { color: ${v.textPrimary} !important; font-weight: 600 !important; }
    .almanus-pop .ap-chips { display: flex !important; flex-wrap: wrap !important; gap: 4px !important; }
    .almanus-pop .ap-chip { padding: 2px 8px !important; border-radius: 999px !important; background: ${v.btnBg} !important; font-size: 11px !important; }
    .almanus-pop .ap-foot { display: flex !important; flex-wrap: wrap !important; gap: 10px !important; margin-top: 12px !important; padding-top: 10px !important; border-top: 1px solid ${v.border} !important; font-size: 11.5px !important; }
    .almanus-pop .ap-muted { color: ${v.textSecondary} !important; }
    .almanus-pop .ap-skel { height: 44px !important; border-radius: 12px !important; background: ${v.btnBg} !important; margin-bottom: 6px !important; animation: almanus-pulse 1.1s infinite !important; }
    @keyframes almanus-pulse { 50% { opacity: .45; } }
    .almanus-close-btn {
      background: none !important;
      border: none !important;
      cursor: pointer !important;
      color: ${v.closeColor} !important;
      font-size: 13px !important;
      padding: 6px 8px !important;
      border-radius: 999px !important;
      line-height: 1 !important;
      transition: color 0.13s ease !important;
      flex-shrink: 0 !important;
    }
    .almanus-close-btn:hover { color: ${v.textPrimary} !important; }
    .almanus-divider {
      width: 1px;
      height: 20px;
      background: ${v.border};
      margin: 0 8px;
      flex-shrink: 0;
    }
    .almanus-toast {
      position: fixed; top: 58px; left: 50%; transform: translateX(-50%);
      background: ${v.btnActive}; color: ${v.btnActiveText};
      padding: 8px 16px; border-radius: 999px; font: 600 12px ${FONT};
      box-shadow: ${v.shadow}; z-index: 2147483647;
      animation: almanus-fade-in 0.18s ease-out both;
    }
  `;
  document.head.appendChild(style);
}

const BodyElement = (settings: Settings, agent?: Agent) => {
  const v = getThemeVars(settings.theme ?? 'dark');
  const elem = document.createElement('div');
  elem.classList.add('ra-ext-toolbar');

  elem.style.background = v.bg;
  elem.style.backdropFilter = 'blur(20px) saturate(160%)';
  (elem.style as any).WebkitBackdropFilter = 'blur(20px) saturate(160%)';
  elem.style.borderBottom = `1px solid ${v.border}`;
  elem.style.boxShadow = v.shadow;
  elem.style.width = '100%';
  elem.style.height = '48px';
  elem.style.zIndex = '10000';
  elem.style.flexShrink = '0';
  elem.style.animation = 'almanus-slide-down 0.26s cubic-bezier(0.16, 1, 0.3, 1) both';

  if (
    settings.stickyToolbar &&
    (!agent || !agentsWhereStickyIsNotAStyle.includes(agent))
  ) {
    elem.style.position = 'sticky';
    elem.style.top = '0px';
  }
  return elem;
};


const toast = (text: string) => {
  document.querySelector('.almanus-toast')?.remove();
  const t = document.createElement('div');
  t.className = 'almanus-toast';
  t.textContent = text;
  document.body.appendChild(t);
  window.setTimeout(() => t.remove(), 1700);
};

/** ☆ Save / ★ Saved — keeps a local list shown in the popup's "Saved" tab. */
const SaveButton = (link: CnLink) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.classList.add('almanus-btn', 'almanus-btn-save');
  const paint = (on: boolean) => {
    btn.innerHTML = `<span class="almanus-star">${on ? '★' : '☆'}</span><span>${on ? 'Saved' : 'Save item'}</span>`;
    btn.classList.toggle('almanus-btn-saved', on);
    btn.title = on ? 'In your list: Almanus popup → Saved. Click to remove.' : 'Save to your list (Almanus popup → Saved) to compare and buy later';
  };
  paint(false);
  isWished(link.marketplace, link.id).then(paint).catch(() => {});
  btn.addEventListener('click', async (e) => {
    e.preventDefault();
    const raw = link.as('raw').href;
    const title = (document.title || `${link.marketplace} ${link.id}`).replace(/\s+/g, ' ').trim().slice(0, 120);
    const on = await toggleWish({ marketplace: link.marketplace, id: link.id, title, url: raw });
    paint(on);
    toast(on ? 'Saved to your Almanus list' : 'Removed from your list');
  });
  return btn;
};

/** Copies the link converted to your own agent. */
const CopyButton = (link: CnLink, agent: AgentWithRaw) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.classList.add('almanus-btn');
  btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg><span>Copy ${agent === 'raw' ? 'link' : agentLabel(agent)}</span>`;
  btn.addEventListener('click', async (e) => {
    e.preventDefault();
    const href = link.as(agent, undefined, '27').href;
    try {
      await navigator.clipboard.writeText(href);
      toast('Link copied');
    } catch {
      toast('Could not copy');
    }
  });
  return btn;
};

const itemOf = (link: CnLink) => ({ marketplace: String(link.marketplace), id: String(link.id) });

function sendMsg<T>(message: object): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (res) => resolve(chrome.runtime.lastError ? undefined : (res as T)));
    } catch {
      resolve(undefined);
    }
  });
}

const QCButton = (link: CnLink, site: QcSite) => {
  const btn = document.createElement('a');
  const item = itemOf(link);
  btn.href = qcUrl(site, item);
  btn.target = '_blank';
  btn.rel = 'noreferrer noopener';
  btn.title = `QC photos on ${qcSiteLabel(site)} (change in Almanus settings)`;
  btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/></svg><span>QC photos</span>`;
  btn.classList.add('almanus-btn', 'almanus-btn-qc');
  if (site === 'uufinds') {
    sendMsg<{ uufindsId: string | null }>({ type: 'alm:qcLink', item }).then((r) => {
      if (r?.uufindsId) btn.href = qcUrl(site, item, r.uufindsId);
    });
  }
  return btn;
};

// ---------- Stats popover ----------

type Kid = Node | string | null | undefined | false;
function el(tag: string, cls = '', kids: Kid[] = [], text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  for (const k of kids) if (k) e.append(typeof k === 'string' ? document.createTextNode(k) : k);
  return e;
}
const fmtN = (n?: number) => (n === undefined || n === null || Number.isNaN(n) ? '—' : n.toLocaleString('en'));
const tile = (label: string, value: string) => el('div', 'ap-tile', [el('i', '', [], label), el('b', '', [], value)]);
const kv = (k: string, v?: string | number | null) => (v === undefined || v === null || v === '' ? null : el('div', 'ap-kv', [k, el('b', '', [], String(v))]));
const aLink = (href: string, text: string) => {
  const a = el('a', '', [], text) as HTMLAnchorElement;
  a.href = href;
  a.target = '_blank';
  a.rel = 'noreferrer noopener';
  return a;
};

function renderStats(pop: HTMLElement, st: ItemStats | undefined, link: CnLink) {
  const item = itemOf(link);
  const js = st?.jadeship;
  const uuf = st?.uufinds;
  const fq = st?.findqc;
  const kids: Kid[] = [el('div', 'ap-h', [el('b', '', ['Item ', el('em', '', [], 'stats')]), el('span', '', [], `${item.marketplace} · ${item.id}`)])];

  if (!st) {
    kids.push(el('div', 'ap-muted', [], 'Could not reach the Almanus background. Reload the page and try again.'));
  } else if (!js && !uuf && !fq) {
    kids.push(el('div', 'ap-muted', [], 'No sales or QC data found for this item yet.'));
  } else {
    const price = js?.priceCny !== undefined ? `¥${js.priceCny}${js.priceUsd ? ` · $${js.priceUsd}` : ''}` : fq?.price ?? (uuf?.detail?.priceUsd ? `$${uuf.detail.priceUsd}` : '—');
    const last30 = js?.months.length ? js.months[js.months.length - 1].count : undefined;
    kids.push(
      el('div', 'ap-tiles', [
        tile('Price', price),
        tile('Total sales', fmtN(js?.totalSales ?? uuf?.detail?.sales)),
        tile('Rank', js?.rank ? `#${fmtN(js.rank)}` : '—'),
        tile('This month', fmtN(last30)),
        tile('QC photos', fmtN(uuf?.summary?.qcPhotos ?? js?.qcCount)),
        tile('Reddit', st.redditMentions !== undefined ? fmtN(st.redditMentions) : '—'),
      ])
    );
    if (js?.months.some((m) => m.count > 0)) {
      const max = Math.max(...js.months.map((m) => m.count), 1);
      kids.push(
        el('div', 'ap-sec', [], 'Sales · last 12 months'),
        el(
          'div',
          'ap-bars',
          js.months.map((m) => {
            const bar = el('div');
            bar.style.setProperty('height', `${Math.max(3, Math.round((m.count / max) * 100))}%`, 'important');
            const col = el('div', 'ap-bar', [bar, el('span', '', [], m.label.slice(0, 1))]);
            col.title = `${m.label}: ${m.count} sale${m.count === 1 ? '' : 's'}`;
            return col;
          })
        )
      );
    }
    if (js) {
      kids.push(
        el('div', 'ap-sec', [], 'Sales & price'),
        kv('First sale', js.firstSale),
        kv('Latest sale', js.latestSale),
        kv('Price range paid', js.priceMin !== undefined ? `¥${js.priceMin} – ¥${js.priceMax}` : null),
        kv('In spreadsheets', js.spreadsheets),
        kv('Weight', js.weightGrams ? `${js.weightGrams} g` : null)
      );
    }
    if (uuf) {
      const d = uuf.detail;
      kids.push(
        el('div', 'ap-sec', [], 'QC'),
        kv('QC albums', uuf.summary?.qcAlbums || null),
        kv('Last QC', d?.lastQcAt ? `${new Date(d.lastQcAt).toLocaleDateString()}${d.lastQcBy ? ` via ${d.lastQcBy}` : ''}` : null),
        kv('Weight (QC)', d?.weightGrams ? `${d.weightGrams} g` : null)
      );
      const agents = (uuf.summary?.agents ?? []).filter((a) => a.count > 0).sort((a, b) => b.count - a.count).slice(0, 6);
      if (agents.length) kids.push(el('div', 'ap-chips', agents.map((a) => el('span', 'ap-chip', [], `${a.name} ${a.count}`))));
    }
    if (fq) {
      kids.push(
        el('div', 'ap-sec', [], 'FindQC'),
        kv('Karma (Reddit)', fq.karma),
        kv('Buyer review', fq.review?.rating ? `★ ${fq.review.rating}${fq.review.count ? ` (${fq.review.count})` : ''}` : null),
        kv('Avg dispatch', fq.avgDispatchDays !== undefined ? `${fq.avgDispatchDays} days` : null),
        kv('Avg transit', fq.avgTransitDays !== undefined ? `${fq.avgTransitDays} days` : null),
        kv('Premium QC', fq.premiumQcCount)
      );
    }
  }
  const foot = el('div', 'ap-foot');
  if (st?.jadeship?.url) foot.append(aLink(st.jadeship.url, 'Jadeship'));
  if (st?.uufinds?.id) foot.append(aLink(qcUrl('uufinds', item, st.uufinds.id), 'UUFinds'));
  foot.append(aLink(st?.findqc?.url ?? qcUrl('findqc', item), 'FindQC'), aLink(qcUrl('doppel', item), 'doppel.fit'));
  if (!st?.findqc) foot.append(el('span', 'ap-muted', [], 'Open on FindQC once for karma & shipping times'));
  kids.push(foot);
  pop.replaceChildren(...(kids.filter(Boolean) as Node[]));
}

const StatsButton = (link: CnLink) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg><span>Stats</span>`;
  btn.classList.add('almanus-btn', 'almanus-btn-stat');
  btn.title = 'Sales, price history and QC stats';

  let pop: HTMLElement | null = null;
  let pinned = false;
  let hideTimer = 0;
  let data: Promise<ItemStats | undefined> | null = null;

  const place = () => {
    if (!pop) return;
    const r = btn.getBoundingClientRect();
    pop.style.setProperty('top', `${Math.round(r.bottom + 8)}px`, 'important');
    pop.style.setProperty('left', `${Math.round(Math.max(8, Math.min(r.left, window.innerWidth - 348)))}px`, 'important');
  };
  const show = () => {
    window.clearTimeout(hideTimer);
    if (!pop) {
      pop = el('div', 'almanus-pop', [el('div', 'ap-skel'), el('div', 'ap-skel'), el('div', 'ap-skel')]);
      pop.addEventListener('mouseenter', () => window.clearTimeout(hideTimer));
      pop.addEventListener('mouseleave', () => !pinned && hide(250));
      document.body.appendChild(pop);
      data = data ?? sendMsg<ItemStats>({ type: 'alm:stats', item: itemOf(link) });
      const target = pop;
      data.then((st) => {
        if (pop === target) renderStats(target, st, link);
        if (!st) data = null; // allow a retry next time
      });
    }
    place();
  };
  const hide = (delay = 0) => {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      pop?.remove();
      pop = null;
      pinned = false;
    }, delay);
  };
  btn.addEventListener('mouseenter', show);
  btn.addEventListener('mouseleave', () => !pinned && hide(250));
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (pinned) {
      hide();
      return;
    }
    pinned = true;
    show();
  });
  document.addEventListener('click', (e) => {
    if (pinned && pop && !pop.contains(e.target as Node) && e.target !== btn) hide();
  });
  window.addEventListener('scroll', place, { passive: true });
  return btn;
};

const AgentButton = (
  href: string,
  agent: AgentWithRaw,
  marketplace: string,
  isMyAgent: boolean
) => {
  const btn = document.createElement('a');
  btn.href = href;
  btn.target = '_blank';
  btn.rel = 'noreferrer';
  btn.title = isMyAgent ? `Open on ${agentLabel(agent)} (your agent)` : `Open on ${agentLabel(agent)}`;
  if (agent === 'raw') {
    btn.innerHTML = `${getPlatformImage(marketplace as any)}<span>${marketplace}</span>`;
  } else {
    btn.innerHTML = `${getImageAgent(agent as Agent)}<span>${agentLabel(agent)}</span>`;
  }
  btn.classList.add('almanus-btn');
  if (isMyAgent) btn.classList.add('almanus-btn-primary');
  btn.style.animationFillMode = 'both';
  return btn;
};

const Links = (currentPage: CurrentPage, settings: Settings) => {
  const div = document.createElement('div');
  div.style.height = '100%';
  div.style.display = 'flex';
  div.style.alignItems = 'center';
  div.style.justifyContent = 'flex-start';
  div.style.flex = '1';
  div.style.minWidth = '0';
  div.style.overflowX = 'auto';
  div.style.setProperty('scrollbar-width', 'none');

  // Your agent first, then the others you added in Settings → Agents in the bar.
  const list: AgentWithRaw[] = barOrder(settings.myAgent, settings.agentsInToolbar ?? [], currentPage.agent ?? undefined);
  // On an agent page also offer the original Taobao/Weidian/1688 link.
  if (currentPage.agent) list.push('raw');

  list.forEach((agent, idx) => {
    let href: string;
    try {
      href = currentPage.link.as(agent, undefined, '27').href;
    } catch {
      return;
    }
    const btn = AgentButton(href, agent, currentPage.link.marketplace, agent === settings.myAgent);
    btn.style.animation = `almanus-fade-in 0.18s ease-out ${0.06 + idx * 0.035}s both`;
    btn.style.flexShrink = '0';
    div.appendChild(btn);
  });

  return div;
};

const Inner = () => {
  const elem = document.createElement('div');
  elem.style.height = '100%';
  elem.style.paddingLeft = '12px';
  elem.style.paddingRight = '12px';
  elem.style.display = 'flex';
  elem.style.flexDirection = 'row';
  elem.style.alignItems = 'center';
  elem.style.maxWidth = '1400px';
  elem.style.marginLeft = 'auto';
  elem.style.marginRight = 'auto';
  elem.style.gap = '6px';
  return elem;
};

/** Xianyu / Goofish items: cn-links can't build these, and only some agents buy from Xianyu. */
function xianyuToolbar(settings: Settings, id: string, body: HTMLBodyElement) {
  const agent = detectAgent(window.location.href);
  const mine = settings.myAgent;
  const raw = xianyuUrl(id);
  handleExceptionElements(agent);
  const elem = BodyElement(settings, agent);
  const inner = Inner();

  const left = document.createElement('div');
  left.style.display = 'flex';
  left.style.alignItems = 'center';
  left.style.flexShrink = '0';
  left.style.gap = '4px';
  const logo = document.createElement('a');
  logo.className = 'almanus-logo';
  logo.href = Config.social.homepage;
  logo.target = '_blank';
  logo.rel = 'noreferrer noopener';
  logo.innerHTML = 'almanus<b>.</b>';
  left.appendChild(logo);

  const tag = document.createElement('span');
  tag.className = 'almanus-tag';
  tag.innerHTML = `${getPlatformImage('xianyu' as any)}<span>Xianyu</span>`;
  tag.title = 'Second-hand listing on Xianyu (Goofish). One-off items have no QC photos or sales stats.';
  left.appendChild(tag);

  // Save
  const save = document.createElement('button');
  save.type = 'button';
  save.classList.add('almanus-btn', 'almanus-btn-save');
  const paint = (on: boolean) => {
    save.innerHTML = `<span class="almanus-star">${on ? '★' : '☆'}</span><span>${on ? 'Saved' : 'Save item'}</span>`;
    save.classList.toggle('almanus-btn-saved', on);
    save.title = on ? 'In your list: Almanus popup → Saved. Click to remove.' : 'Save to your list (Almanus popup → Saved)';
  };
  paint(false);
  isWished('xianyu', id).then(paint).catch(() => {});
  save.addEventListener('click', async (e) => {
    e.preventDefault();
    const title = (document.title || `Xianyu ${id}`).replace(/_闲鱼$/, '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const on = await toggleWish({ marketplace: 'xianyu', id, title, url: raw });
    paint(on);
    toast(on ? 'Saved to your Almanus list' : 'Removed from your list');
  });
  left.appendChild(save);

  // Copy: your agent if it can buy from Xianyu, else the Goofish link
  const mineHref = xianyuAgentLink(mine, id);
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.classList.add('almanus-btn');
  const copyLabel = mineHref && mine !== 'raw' ? agentLabel(mine) : 'Goofish link';
  copy.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg><span>Copy ${copyLabel}</span>`;
  copy.addEventListener('click', async (e) => {
    e.preventDefault();
    try {
      await navigator.clipboard.writeText(mineHref ?? raw);
      toast('Link copied');
    } catch {
      toast('Could not copy');
    }
  });
  left.appendChild(copy);

  const divider = document.createElement('div');
  divider.classList.add('almanus-divider');

  // Agents that can buy from Xianyu: yours first, then the rest.
  const links = document.createElement('div');
  links.style.height = '100%';
  links.style.display = 'flex';
  links.style.alignItems = 'center';
  links.style.flex = '1';
  links.style.minWidth = '0';
  links.style.overflowX = 'auto';
  links.style.setProperty('scrollbar-width', 'none');
  const order: string[] = [...XIANYU_AGENTS.filter((a) => a === mine), ...XIANYU_AGENTS.filter((a) => a !== mine)].filter((a) => a !== agent);
  if (agent) order.push('raw');
  order.forEach((a, idx) => {
    const href = xianyuAgentLink(a, id);
    if (!href) return;
    const mode = a === 'raw' ? null : xianyuSupport(a);
    const btn = document.createElement('a');
    btn.href = href;
    btn.target = '_blank';
    btn.rel = 'noreferrer';
    btn.classList.add('almanus-btn');
    if (a === mine) btn.classList.add('almanus-btn-primary');
    if (mode && mode !== 'direct' && a !== mine) btn.classList.add('almanus-btn-muted');
    const name = a === 'raw' ? 'Goofish' : agentLabel(a);
    btn.innerHTML = `${a === 'raw' ? getPlatformImage('xianyu' as any) : getImageAgent(a as Agent)}<span>${name}${mode === 'form' ? ' · form' : mode === 'login' ? ' · login' : ''}</span>`;
    btn.title = a === 'raw' ? 'Open on Goofish (Xianyu web)' : `${agentLabel(a)} ${XIANYU_MODE_LABEL[mode!]} for Xianyu items`;
    btn.style.animation = `almanus-fade-in 0.18s ease-out ${0.06 + idx * 0.035}s both`;
    btn.style.flexShrink = '0';
    links.appendChild(btn);
  });
  if (mine !== 'raw' && !xianyuSupport(mine)) {
    const note = document.createElement('span');
    note.className = 'almanus-note';
    note.textContent = `${agentLabel(mine)} can't buy from Xianyu`;
    links.appendChild(note);
  }

  const closeBtn = document.createElement('button');
  closeBtn.classList.add('almanus-close-btn');
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', () => {
    elem.style.display = 'none';
    undoExceptionElements(agent);
  });

  inner.append(left, divider, links, closeBtn);
  elem.appendChild(inner);
  elem.style.flexShrink = '0';
  elem.style.width = '100%';
  placeToolbar(settings, body, elem, agent);
  return true;
}

async function toolbar() {
  const settings = await loadSettings();

  if (!settings?.showToolbar) return false;

  const xianyuId = parseXianyu(window.location.href);
  if (xianyuId) {
    const b = document.querySelector('body');
    if (!b) return false;
    injectStyles(settings.theme ?? 'dark');
    return xianyuToolbar(settings, xianyuId, b);
  }

  const cnLinkResponse = CnLink.safeInstantiate(window.location.href);
  if (!cnLinkResponse.success) return null;

  const currentPage: CurrentPage = {
    link: cnLinkResponse.data,
    agent: detectAgent(window.location.href),
    marketplace: detectMarketplace(new URL(window.location.href)),
  };

  const body = document.querySelector('body');
  if (!body) return false;

  const theme: 'dark' | 'light' = settings.theme ?? 'dark';
  injectStyles(theme);

  const { [QC_SITE_KEY]: qcSite } = await kvGet<Record<string, QcSite>>({ [QC_SITE_KEY]: 'doppel' });
  const qcBtn = QCButton(currentPage.link, qcSite);

  let statBtn: HTMLElement | null = null;
  try {
    statBtn = StatsButton(currentPage.link);
  } catch (err) {
    console.error(err);
  }

  const agent = detectAgent(window.location.href);
  handleExceptionElements(agent);

  const elem = BodyElement(settings, agent);
  const inner = Inner();

  // Left: QC + Stats
  const leftGroup = document.createElement('div');
  leftGroup.style.display = 'flex';
  leftGroup.style.alignItems = 'center';
  leftGroup.style.flexShrink = '0';
  leftGroup.style.gap = '4px';
  const logo = document.createElement('a');
  logo.className = 'almanus-logo';
  logo.href = Config.social.homepage;
  logo.target = '_blank';
  logo.rel = 'noreferrer noopener';
  logo.innerHTML = 'almanus<b>.</b>';
  leftGroup.appendChild(logo);
  if (settings.onlineFeaturesQcPhotos) leftGroup.appendChild(qcBtn);
  leftGroup.appendChild(SaveButton(currentPage.link));
  leftGroup.appendChild(CopyButton(currentPage.link, settings.myAgent));
  if (statBtn) leftGroup.appendChild(statBtn);

  // Divider
  const divider = document.createElement('div');
  divider.classList.add('almanus-divider');

  // Center: agent links
  const linksElem = Links(currentPage, settings);

  // Close btn
  const closeBtn = document.createElement('button');
  closeBtn.classList.add('almanus-close-btn');
  closeBtn.textContent = '✕';

  inner.appendChild(leftGroup);
  if (leftGroup.childNodes.length > 0) inner.appendChild(divider);
  inner.appendChild(linksElem);
  inner.appendChild(closeBtn);

  elem.appendChild(inner);
  elem.style.flexShrink = '0';
  elem.style.width = '100%';

  placeToolbar(settings, body, elem, agent);

  body.addEventListener('click', (event) => {
    if (
      event.target &&
      (event.target as Element).classList.contains('almanus-close-btn')
    ) {
      const toolbarElem = document.querySelector('.ra-ext-toolbar') as HTMLDivElement;
      if (toolbarElem) toolbarElem.style.display = 'none';
      undoExceptionElements(currentPage.agent);
    }
  });

  const observer = addObserver(currentPage.marketplace);
  if (observer) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  return true;
}

// Agents like Superbuy can switch items without a full page load (search box, related items,
// back/forward). Watch the URL and rebuild the bar when the item changes.
let shownFor = '';
let running = false;
let forceNext = false; // settings changed: rebuild even if the item is the same
async function syncToolbar() {
  if (running) return;
  const xy = parseXianyu(window.location.href);
  const r = xy ? null : CnLink.safeInstantiate(window.location.href);
  const key = xy ? `xianyu:${xy}` : r?.success ? `${r.data.marketplace}:${r.data.id}` : '';
  if (key === shownFor && !forceNext) return;
  forceNext = false;
  running = true;
  try {
    document.querySelectorAll('.ra-ext-toolbar').forEach((el) => el.remove());
    if (!key && shownFor) undoExceptionElements(detectAgent(window.location.href));
    shownFor = key;
    if (key) await toolbar();
  } catch (err) {
    console.debug('[almanus] toolbar failed', err);
  } finally {
    running = false;
    if (forceNext) syncToolbar();
  }
}

syncToolbar();
window.setInterval(() => {
  syncToolbar();
}, 1200);

// Settings changed in the popup: rebuild the bar right away (no page reload needed).
const LIVE_KEYS = ['myAgent', 'agentsInToolbar', 'showToolbar', 'theme', 'stickyToolbar', 'onlineFeaturesQcPhotos', QC_SITE_KEY];
try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !LIVE_KEYS.some((k) => k in changes)) return;
    document.querySelectorAll('.almanus-pop').forEach((p) => p.remove());
    forceNext = true;
    syncToolbar();
  });
} catch {
  /* not running as an extension */
}
