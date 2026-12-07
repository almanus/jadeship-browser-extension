// Taobao / Xianyu DM chat buttons.
//
// Injects two icon buttons into the chat composer toolbar, styled to match the
// site's own icons (size/colour/spacing copied from the existing siblings):
//
//   文→A   toggle: translate the seller's messages into English (and keep
//           translating new ones as they arrive)
//   A→文   translate whatever is typed in the composer into Chinese, in place,
//           ready to send
//
// The chat may live in an iframe, so this runs in all frames. Everything is
// anchored on the composer's placeholder text, which is near-identical on both
// sites ("请输入消息，按Enter键..."), with geometry-based fallbacks.

(() => {
  const API = () => window.__TBNT;
  const PLACEHOLDER_RE = /请输入消息|按\s*Enter\s*键|点击发送按钮|Type a message|Enter to send/i;
  const CJK = /[一-鿿]/;

  let composer = null;
  let toolbar = null;
  let thread = null;
  let incomingOn = false;
  let threadObserver = null;

  // ── Finding the composer ────────────────────────────────────────

  function visible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 40 && r.height > 8;
  }

  function editables() {
    return [...document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""]')].filter(visible);
  }

  function findComposer() {
    const eds = editables();
    if (!eds.length) return null;

    // 1. placeholder attribute on the editable itself
    for (const el of eds) {
      const ph = el.getAttribute('placeholder') || el.getAttribute('data-placeholder') || '';
      if (PLACEHOLDER_RE.test(ph)) return el;
    }
    // 2. a separate element rendering the placeholder text — take the editable
    //    nearest to it
    for (const el of document.querySelectorAll('div,span,p')) {
      if (el.children.length) continue;
      const t = el.textContent?.trim();
      if (!t || t.length > 60 || !PLACEHOLDER_RE.test(t)) continue;
      const pr = el.getBoundingClientRect();
      let best = null, bestD = Infinity;
      for (const ed of eds) {
        const er = ed.getBoundingClientRect();
        const d = Math.abs(er.top - pr.top) + Math.abs(er.left - pr.left);
        if (d < bestD) { bestD = d; best = ed; }
      }
      if (best && bestD < 400) return best;
    }
    // 3. fallback: the lowest wide editable on screen
    return eds
      .filter(e => e.getBoundingClientRect().width > 150)
      .sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top)[0] || null;
  }

  // The icon row sitting directly above the composer.
  function findToolbar(cmp) {
    let node = cmp;
    const cr = cmp.getBoundingClientRect();
    for (let depth = 0; depth < 6 && node; depth++, node = node.parentElement) {
      const parent = node.parentElement;
      if (!parent) break;
      for (const child of parent.children) {
        if (child === node || child.contains(cmp)) continue;
        const icons = child.querySelectorAll('svg, img, i');
        if (icons.length < 2) continue;
        const r = child.getBoundingClientRect();
        if (r.height > 0 && r.height <= 90 && r.width > 60 && r.top <= cr.top + 10) return child;
      }
    }
    return null;
  }

  // The message list. Long conversations scroll, so that's the strongest signal,
  // but a short thread doesn't overflow — fall back to the nearest ancestor that
  // actually holds conversation text, and to <body> rather than to something too
  // small (translating a bit of extra chrome is harmless; missing the thread is not).
  // True if `node` holds Chinese text in a subtree that is neither the composer
  // nor its own chrome (toolbar / placeholder) — i.e. it holds actual messages.
  function holdsMessages(node, cmp, bar) {
    for (const child of node.children) {
      if (child === cmp || child.contains(cmp)) continue;
      if (bar && (child === bar || child.contains(bar))) continue;
      const t = (child.innerText || '').trim();
      if (!t || t.length <= 6 || PLACEHOLDER_RE.test(t)) continue;
      if (CJK.test(t)) return true;
    }
    return false;
  }

  function findThread(cmp, bar) {
    let node = cmp.parentElement;
    while (node && node !== document.body) {
      const r = node.getBoundingClientRect();
      if (node.scrollHeight > node.clientHeight + 40 && r.height > 150) return node;
      node = node.parentElement;
    }
    // biggest scrollable block that isn't the composer's own container
    let best = null;
    for (const el of document.querySelectorAll('div,section,ul')) {
      if (el.contains(cmp)) continue;
      const r = el.getBoundingClientRect();
      if (r.height > 200 && el.scrollHeight > el.clientHeight + 40) {
        if (!best || r.height > best.getBoundingClientRect().height) best = el;
      }
    }
    if (best) return best;
    // climb until we find a container that actually holds messages
    node = cmp.parentElement;
    for (let i = 0; i < 8 && node && node !== document.body; i++, node = node.parentElement) {
      if (holdsMessages(node, cmp, bar)) return node;
    }
    return document.body;
  }

  // ── OEM-looking buttons ─────────────────────────────────────────

  const svgNS = 'http://www.w3.org/2000/svg';

  // A line-art speech bubble holding the language you get out of it.
  // Incoming (their message → English): tail bottom-left, "A".
  // Outgoing (your message → Chinese):  tail bottom-right, "文".
  function icon(dir) {
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');

    const bubble = document.createElementNS(svgNS, 'path');
    bubble.setAttribute('d', 'M6 3.75h12a2.25 2.25 0 0 1 2.25 2.25v8a2.25 2.25 0 0 1-2.25 2.25h-7.4L6.4 19.6v-3.35H6A2.25 2.25 0 0 1 3.75 14V6A2.25 2.25 0 0 1 6 3.75z');
    bubble.setAttribute('stroke', 'currentColor');
    bubble.setAttribute('stroke-width', '1.5');
    bubble.setAttribute('stroke-linejoin', 'round');
    bubble.classList.add('tbnt-bubble');
    if (dir === 'en2zh') bubble.setAttribute('transform', 'translate(24,0) scale(-1,1)');

    const ch = document.createElementNS(svgNS, 'text');
    ch.setAttribute('x', '12');
    ch.setAttribute('y', dir === 'en2zh' ? '13.4' : '13.2');
    ch.setAttribute('text-anchor', 'middle');
    ch.setAttribute('font-size', dir === 'en2zh' ? '9' : '9.5');
    ch.setAttribute('font-weight', '600');
    ch.setAttribute('fill', 'currentColor');
    ch.setAttribute('stroke', 'none');
    ch.setAttribute('font-family', '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif');
    ch.textContent = dir === 'en2zh' ? '文' : 'A';

    svg.append(bubble, ch);
    return svg;
  }

  // Copy the visual footprint of the toolbar's existing icons: size, colour,
  // stroke weight and horizontal rhythm.
  function matchSiblingStyle(btn, bar) {
    const sample = [...bar.querySelectorAll('svg, img, i')]
      .find(e => { const r = e.getBoundingClientRect(); return r.width >= 12 && r.width <= 48; });
    let size = 22;
    if (sample) {
      const r = sample.getBoundingClientRect();
      size = Math.max(16, Math.min(32, Math.round(r.width)));
      const cs = getComputedStyle(sample.parentElement || sample);
      if (cs.color) btn.style.color = cs.color;
      if (cs.marginLeft && cs.marginLeft !== '0px') btn.style.marginLeft = cs.marginLeft;
      // match the line weight of neighbouring line-art icons
      const strokedPath = sample.tagName?.toLowerCase() === 'svg'
        ? sample.querySelector('[stroke-width]') : null;
      const sw = strokedPath?.getAttribute('stroke-width') || sample.getAttribute?.('stroke-width');
      if (sw && parseFloat(sw) > 0) {
        btn.querySelector('.tbnt-bubble')?.setAttribute('stroke-width', sw);
      }
    }
    const svg = btn.querySelector('svg');
    svg.setAttribute('width', size);
    svg.setAttribute('height', size);
  }

  function makeButton(dir, title, onClick) {
    const btn = document.createElement('span');
    btn.className = 'tbnt-btn';
    btn.setAttribute('role', 'button');
    btn.setAttribute('tabindex', '0');
    btn.title = title;
    btn.appendChild(icon(dir));
    const fire = e => { e.preventDefault(); e.stopPropagation(); onClick(btn); };
    btn.addEventListener('click', fire);
    btn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') fire(e); });
    return btn;
  }

  function flash(btn, cls, ms = 1400) {
    btn.classList.add(cls);
    setTimeout(() => btn.classList.remove(cls), ms);
  }

  // ── Composer read/write (React-safe) ────────────────────────────

  function getComposerText(el) {
    return el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' ? el.value : el.innerText;
  }

  function setComposerText(el, text) {
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set;
      if (setter) setter.call(el, text); else el.value = text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      el.focus();
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      let ok = false;
      try { ok = document.execCommand('insertText', false, text); } catch { ok = false; }
      if (!ok) {
        el.textContent = text;
        el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
      }
    }
    el.focus();
  }

  // ── Actions ─────────────────────────────────────────────────────

  async function translateIncoming(btn) {
    const api = API();
    if (!api) return;
    incomingOn = !incomingOn;
    btn.classList.toggle('tbnt-on', incomingOn);
    btn.title = incomingOn ? 'Seller messages: translating to English (click to stop)'
                           : 'Translate the seller\'s messages to English';
    threadObserver?.disconnect();
    threadObserver = null;
    if (!incomingOn) return;

    if (!thread || !thread.isConnected) thread = findThread(composer, toolbar);
    const run = async () => {
      try { await api.translateGroupsIn(thread); }
      catch (e) { console.warn('[Taobao Translator] chat:', e.message); flash(btn, 'tbnt-err'); }
    };
    await run();
    let t = null;
    threadObserver = new MutationObserver(() => {
      clearTimeout(t);
      t = setTimeout(run, 400);
    });
    threadObserver.observe(thread, { childList: true, subtree: true, characterData: true });
  }

  async function translateOutgoing(btn) {
    const api = API();
    if (!api || !composer) return;
    const text = getComposerText(composer).trim();
    if (!text) { flash(btn, 'tbnt-err'); return; }
    if (CJK.test(text) && !/[a-zA-Z]{3}/.test(text)) { flash(btn, 'tbnt-ok'); return; } // already Chinese
    btn.classList.add('tbnt-busy');
    try {
      const [zh] = await api.translateTexts([text], 'en2zh');
      if (zh) { setComposerText(composer, zh); flash(btn, 'tbnt-ok'); }
      else flash(btn, 'tbnt-err');
    } catch (e) {
      console.warn('[Taobao Translator] chat:', e.message);
      flash(btn, 'tbnt-err');
    } finally {
      btn.classList.remove('tbnt-busy');
    }
  }

  // ── Mount / remount ─────────────────────────────────────────────

  function mounted() {
    return toolbar && toolbar.isConnected && toolbar.querySelector('.tbnt-btn');
  }

  function mount() {
    const api = API();
    if (!api || api.settings.enabled === false || api.settings.chatButtons === false) return;
    if (mounted()) return;

    const cmp = findComposer();
    if (!cmp) return;
    composer = cmp;
    const bar = findToolbar(cmp);

    const inBtn = makeButton('zh2en', "Translate the seller's messages to English", translateIncoming);
    const outBtn = makeButton('en2zh', 'Translate what you typed into Chinese', translateOutgoing);

    if (bar) {
      toolbar = bar;
      bar.append(inBtn, outBtn);
      matchSiblingStyle(inBtn, bar);
      matchSiblingStyle(outBtn, bar);
    } else {
      // no toolbar found — float a minimal bar just above the composer
      const holder = document.createElement('div');
      holder.className = 'tbnt-bar';
      holder.append(inBtn, outBtn);
      cmp.parentElement?.insertBefore(holder, cmp);
      toolbar = holder;
    }
    thread = findThread(cmp, toolbar);
  }

  function unmount() {
    document.querySelectorAll('.tbnt-btn, .tbnt-bar').forEach(e => e.remove());
    threadObserver?.disconnect();
    threadObserver = null;
    incomingOn = false;
    toolbar = null;
  }

  // Chat panels open/close and re-render constantly — retry cheaply.
  let tick = null;
  function watch() {
    clearInterval(tick);
    tick = setInterval(() => {
      const api = API();
      if (!api) return;
      if (api.settings.enabled === false || api.settings.chatButtons === false) {
        if (toolbar) unmount();
        return;
      }
      if (!mounted()) mount();
    }, 1200);
  }

  window.addEventListener('tbnt:ready', () => { mount(); watch(); });
  window.addEventListener('tbnt:settings', () => { unmount(); mount(); });
  setTimeout(() => { mount(); watch(); }, 2500);
})();
