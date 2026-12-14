// Taobao Native Translator — content script engine.
//
// Static pass:  dictionary/pattern translation of stable UI text.
// Dynamic pass: batched API translation of product content (titles, SKUs, reviews).
//
// Text nodes are processed in GROUPS: Taobao splits titles across several nodes
// (keyword highlighting), so consecutive CJK nodes under one container are
// joined and translated as a unit. Fragments never get per-node dictionary hits.
//
// Scheduling: each subtree is walked ONCE (at startup, or when the observer sees
// it added). Dynamic groups are then handed to an IntersectionObserver and
// translated when they scroll into view. Nothing re-walks the whole document.

(() => {
  const DICT = window.__TB_DICT;
  const PATTERNS = window.__TB_PATTERNS;
  const CJK = /[一-鿿]/;
  const IS_TOP = window.top === window;

  const DEFAULTS = {
    enabled: true,
    dynamicMode: 'auto',   // 'off' | 'manual' | 'auto'
    backend: 'free',       // 'free' | 'claude' | 'gemini' | 'groq' | 'openrouter' | 'openai' | 'custom'
    apiKey: '',
    // Custom OpenAI-compatible endpoint (default: Zhihui API). Own key so switching engines keeps both.
    customBaseUrl: 'https://cc.zhihuiapi.top',
    customApiKey: '',
    customModel: '',
    geminiModel: 'gemini-3.5-flash-lite', // Gemini model id; editable in the popup so retired models can be swapped
    chatButtons: true,
    extraSites: true,      // also translate 1688.com / weidian.com (Almanus)
  };
  const EXTRA_SITE = /(^|\.)(1688|weidian)\.com$/.test(location.hostname);
  let settings = { ...DEFAULTS };

  const originals = new WeakMap();   // node/element -> original text or {attr: value}
  const staticDone = new WeakSet();  // text nodes already seen by the static pass
  const dynSeen = new WeakSet();     // text nodes already queued/translated dynamically
  const memCache = new Map();        // cacheKey -> translation
  const ATTRS = ['placeholder', 'title', 'aria-label', 'value'];
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'CODE', 'PRE']);

  // ── Dictionary lookup ───────────────────────────────────────────

  function translateString(trimmed) {
    const exact = DICT.get(trimmed);
    if (exact) return exact;
    for (const p of PATTERNS) {
      const m = trimmed.match(p.re);
      if (m) {
        const out = p.fn(m);
        if (out !== null && out !== undefined) return out;
      }
    }
    return null;
  }

  // ── Node helpers ────────────────────────────────────────────────

  function containerOf(node) {
    const p = node.parentElement;
    if (!p) return null;
    return p.closest('a,h1,h2,h3,h4,li,td,th,button,label,p') || p;
  }

  function setNodeText(node, text) {
    if (!originals.has(node)) originals.set(node, node.nodeValue);
    node.nodeValue = text;
  }

  function makeWalker(root) {
    return document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(n) {
        if (n.nodeType === Node.ELEMENT_NODE) {
          if (SKIP_TAGS.has(n.tagName) || n.isContentEditable ||
              n.id === 'tbnt-fab' || n.classList?.contains('tbnt-btn')) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
  }

  // Group consecutive CJK text nodes that share a container.
  function collectGroups(root, filterFn) {
    const groups = [];
    let cur = null;
    const walker = makeWalker(root);
    let n;
    while ((n = walker.nextNode())) {
      const t = n.nodeValue.trim();
      if (!t || !CJK.test(t) || (filterFn && !filterFn(n))) { cur = null; continue; }
      const key = containerOf(n);
      if (!key) { cur = null; continue; }
      if (cur && cur.key === key) cur.nodes.push(n);
      else { cur = { key, nodes: [n] }; groups.push(cur); }
    }
    return groups;
  }

  // ── Static pass ─────────────────────────────────────────────────

  function translateGroupStatic(nodes) {
    if (nodes.length === 1) {
      const node = nodes[0];
      const raw = node.nodeValue;
      const trimmed = raw.trim();
      const t = translateString(trimmed);
      if (t !== null && t !== trimmed) setNodeText(node, raw.replace(trimmed, t));
      return;
    }
    const joined = nodes.map(n => n.nodeValue.trim()).join('');
    const t = translateString(joined);
    if (t !== null && t !== joined) {
      setNodeText(nodes[0], t);
      for (const n of nodes.slice(1)) setNodeText(n, '');
    }
  }

  function translateAttrs(el) {
    for (const attr of ATTRS) {
      if (attr === 'value' && !(el.tagName === 'INPUT' && /^(submit|button)$/i.test(el.type))) continue;
      const v = el.getAttribute && el.getAttribute(attr);
      if (!v || !CJK.test(v)) continue;
      const t = translateString(v.trim());
      if (t !== null) {
        const store = originals.get(el) || {};
        if (!(attr in store)) { store[attr] = v; originals.set(el, store); }
        el.setAttribute(attr, t);
      }
    }
  }

  function staticPass(root) {
    if (!root || root.nodeType !== Node.ELEMENT_NODE) return;
    if (SKIP_TAGS.has(root.tagName) || root.id === 'tbnt-fab') return;
    translateAttrs(root);
    if (root.querySelectorAll) {
      for (const el of root.querySelectorAll('[placeholder],[title],[aria-label],input[type=submit],input[type=button]')) {
        translateAttrs(el);
      }
    }
    const groups = collectGroups(root, n => {
      if (staticDone.has(n)) return false;
      staticDone.add(n);
      return true;
    });
    for (const g of groups) translateGroupStatic(g.nodes);
  }

  function restoreAll() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = walker.nextNode())) {
      const orig = originals.get(n);
      if (orig === undefined) continue;
      if (n.nodeType === Node.TEXT_NODE) n.nodeValue = orig;
      else for (const [attr, v] of Object.entries(orig)) n.setAttribute(attr, v);
      originals.delete(n);
    }
  }

  // ── Backends (direction-aware) ──────────────────────────────────

  function bgFetch(url, options) {
    return chrome.runtime.sendMessage({ type: 'fetch', url, options });
  }

  async function loadCache() {
    const data = await chrome.storage.local.get('tbDynCache');
    for (const [k, v] of Object.entries(data.tbDynCache || {})) memCache.set(k, v);
  }

  let cacheSaveTimer = null;
  function saveCacheSoon() {
    clearTimeout(cacheSaveTimer);
    cacheSaveTimer = setTimeout(() => {
      const entries = [...memCache.entries()].slice(-2000);
      chrome.storage.local.set({ tbDynCache: Object.fromEntries(entries) });
    }, 1500);
  }

  const cacheKey = (text, dir) => (dir === 'en2zh' ? 'en2zh:' + text : text);

  // Set once an LLM backend has failed, so we stop retrying it on every batch.
  let fellBackToFree = false;

  async function translateBatchFree(texts, dir) {
    const [sl, tl] = dir === 'en2zh' ? ['en', 'zh-CN'] : ['zh-CN', 'en'];
    const mk = q => `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=` + encodeURIComponent(q);
    const res = await bgFetch(mk(texts.join('\n')));
    if (!res || !res.ok) throw new Error(describeFailure('Google MT', res));
    const data = JSON.parse(res.body);
    const full = (data[0] || []).map(seg => seg[0]).join('');
    const parts = full.split('\n');
    if (parts.length === texts.length) return parts.map(s => s.trim());
    const out = [];
    for (const t of texts) {
      const r = await bgFetch(mk(t));
      if (!r || !r.ok) throw new Error(describeFailure('Google MT', r));
      const d = JSON.parse(r.body);
      out.push((d[0] || []).map(seg => seg[0]).join('').trim());
    }
    return out;
  }

  // Turns a failed bgFetch response into something a human can act on:
  // the provider, the HTTP status, and the API's own error message.
  function describeFailure(provider, res) {
    if (!res) return `${provider}: no response from the extension's background worker`;
    if (res.error) return `${provider}: ${res.error}`;
    let detail = '';
    try {
      const j = JSON.parse(res.body || '{}');
      detail = j.error?.message || j.error?.type || j.message || '';
    } catch { /* body wasn't JSON — fall back to a snippet below */ }
    if (!detail && res.body) detail = String(res.body).slice(0, 120);
    const status = res.status ? `HTTP ${res.status}${res.statusText ? ' ' + res.statusText : ''}` : 'request failed';
    return `${provider}: ${status}${detail ? ' — ' + detail : ''}`;
  }

  const PROVIDER_LABEL = {
    claude: 'Claude', gemini: 'Gemini', groq: 'Groq',
    openrouter: 'OpenRouter', openai: 'OpenAI', custom: 'Custom endpoint', free: 'Google MT',
  };

  // Same rules as src/lib/customEndpoint.ts normalizeBase().
  function customBase() {
    const raw = String(settings.customBaseUrl || '').trim() || 'https://cc.zhihuiapi.top';
    try {
      const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
      if (u.protocol !== 'https:') return null;
      const path = u.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|models)$/, '').replace(/\/v1$/, '');
      return u.origin + path;
    } catch {
      return null;
    }
  }

  function recordError(message) {
    settings.lastErrorText = message;
    try {
      chrome.storage.local.set({ tbLastError: { message, at: Date.now(), url: location.hostname } });
    } catch { /* storage may be unavailable in a torn-down frame */ }
  }

  async function translateBatchLLM(texts, dir) {
    const provider = PROVIDER_LABEL[settings.backend] || settings.backend;
    if (settings.backend === 'custom') return translateBatchCustom(texts, dir, provider);
    if (!settings.apiKey) {
      throw new Error(`${provider}: no API key set — add one in the extension popup, or switch the translator to "Google MT (free, no key)"`);
    }
    const prompt = dir === 'en2zh'
      ? `Translate these messages into natural, polite Simplified Chinese as a customer would write to a seller on Taobao. Keep product names, model numbers and measurements as-is. Return ONLY a JSON array of ${texts.length} strings in the same order, no other text.\n\n${JSON.stringify(texts)}`
      : `Translate these Chinese e-commerce strings (Taobao/Xianyu product titles, options, seller chat messages) to natural, concise English. Keep brand names, model numbers and measurements as-is. Return ONLY a JSON array of ${texts.length} strings in the same order, no other text.\n\n${JSON.stringify(texts)}`;

    let url, options, extract;
    const b = settings.backend;
    if (b === 'claude') {
      url = 'https://api.anthropic.com/v1/messages';
      options = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': settings.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({ model: 'claude-haiku-4-5', max_tokens: 4000, messages: [{ role: 'user', content: prompt }] }),
      };
      extract = d => d.content?.[0]?.text;
    } else if (b === 'gemini') {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent((settings.geminiModel || '').trim() || 'gemini-3.5-flash-lite')}:generateContent?key=${settings.apiKey}`;
      options = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 4000, temperature: 0.2 } }),
      };
      extract = d => d.candidates?.[0]?.content?.parts?.[0]?.text;
    } else if (b === 'groq') {
      url = 'https://api.groq.com/openai/v1/chat/completions';
      options = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${settings.apiKey}` },
        body: JSON.stringify({ model: 'llama-3.1-8b-instant', max_tokens: 4000, messages: [{ role: 'user', content: prompt }] }),
      };
      extract = d => d.choices?.[0]?.message?.content;
    } else if (b === 'openrouter') {
      url = 'https://openrouter.ai/api/v1/chat/completions';
      options = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${settings.apiKey}`,
          'HTTP-Referer': 'https://www.taobao.com',
          'X-Title': 'Taobao Native Translator',
        },
        body: JSON.stringify({ model: 'meta-llama/llama-4-scout:free', max_tokens: 4000, messages: [{ role: 'user', content: prompt }] }),
      };
      extract = d => d.choices?.[0]?.message?.content;
    } else {
      url = 'https://api.openai.com/v1/chat/completions';
      options = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${settings.apiKey}` },
        body: JSON.stringify({ model: 'gpt-4o-mini', max_tokens: 4000, messages: [{ role: 'user', content: prompt }] }),
      };
      extract = d => d.choices?.[0]?.message?.content;
    }

    const res = await bgFetch(url, options);
    if (!res || !res.ok) throw new Error(describeFailure(provider, res));
    const data = JSON.parse(res.body);
    if (data.error) throw new Error(`${provider}: ${data.error.message || 'API error'}`);
    const text = extract(data);
    if (!text) throw new Error(`${provider}: empty response`);
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error(`${provider}: response was not a JSON array`);
    const arr = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(arr) || arr.length !== texts.length) {
      throw new Error(`${provider}: returned ${arr.length} translations for ${texts.length} strings`);
    }
    return arr.map(String);
  }

  function llmPrompt(texts, dir) {
    return dir === 'en2zh'
      ? `Translate these messages into natural, polite Simplified Chinese as a customer would write to a seller on Taobao. Keep product names, model numbers and measurements as-is. Return ONLY a JSON array of ${texts.length} strings in the same order, no other text.\n\n${JSON.stringify(texts)}`
      : `Translate these Chinese e-commerce strings (Taobao/Xianyu product titles, options, seller chat messages) to natural, concise English. Keep brand names, model numbers and measurements as-is. Return ONLY a JSON array of ${texts.length} strings in the same order, no other text.\n\n${JSON.stringify(texts)}`;
  }

  function parseJsonArray(text, n, provider) {
    if (!text) throw new Error(`${provider}: empty response`);
    const jsonMatch = String(text).match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error(`${provider}: response was not a JSON array`);
    const arr = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(arr) || arr.length !== n) {
      throw new Error(`${provider}: returned ${arr.length} translations for ${n} strings`);
    }
    return arr.map(String);
  }

  // Custom OpenAI-compatible endpoint (Zhihui API by default).
  async function translateBatchCustom(texts, dir, provider) {
    const base = customBase();
    if (!base) throw new Error(`${provider}: the endpoint must be an https:// URL`);
    if (!settings.customApiKey) throw new Error(`${provider}: no API key set — add one in the extension popup`);
    if (!settings.customModel) throw new Error(`${provider}: no model picked — choose one in the extension popup`);
    const label = `${provider} (${settings.customModel})`;
    const post = (completionTokens) => bgFetch(`${base}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${settings.customApiKey}` },
      body: JSON.stringify({
        model: settings.customModel,
        messages: [{ role: 'user', content: llmPrompt(texts, dir) }],
        ...(completionTokens ? { max_completion_tokens: 4000 } : { max_tokens: 4000 }),
      }),
    });
    let res = await post(false);
    // Some OpenAI-style models only take max_completion_tokens.
    if (res && res.status === 400 && /max_completion_tokens|max_tokens.*(not supported|unsupported)/i.test(res.body || '')) {
      res = await post(true);
    }
    if (!res || !res.ok) throw new Error(describeFailure(label, res));
    const data = JSON.parse(res.body);
    if (data.error) throw new Error(`${label}: ${data.error.message || 'API error'}`);
    return parseJsonArray(data.choices?.[0]?.message?.content, texts.length, label);
  }

  // Public: translate arbitrary strings. Uses + fills the cache.
  async function translateTexts(texts, dir = 'zh2en') {
    const out = new Array(texts.length);
    const missIdx = [];
    texts.forEach((t, i) => {
      const hit = memCache.get(cacheKey(t, dir));
      if (hit !== undefined) out[i] = hit;
      else missIdx.push(i);
    });
    if (!missIdx.length) return out;

    const useFree = () => settings.backend === 'free' || fellBackToFree;
    const batchSize = useFree() ? 10 : 40;
    for (let i = 0; i < missIdx.length; i += batchSize) {
      const slice = missIdx.slice(i, i + batchSize);
      const src = slice.map(j => texts[j]);
      let res;
      if (useFree()) {
        res = await translateBatchFree(src, dir);
      } else {
        try {
          res = await translateBatchLLM(src, dir);
        } catch (e) {
          // A misconfigured LLM backend shouldn't mean no translation at all —
          // say exactly what went wrong, then carry on with the keyless one.
          recordError(e.message);
          fellBackToFree = true;
          console.warn(`[Taobao Translator] ${e.message}\n[Taobao Translator] falling back to Google MT (free) for the rest of this page.`);
          res = await translateBatchFree(src, dir);
        }
      }
      slice.forEach((j, k) => {
        out[j] = res[k];
        if (res[k]) memCache.set(cacheKey(texts[j], dir), res[k]);
      });
    }
    saveCacheSoon();
    return out;
  }

  // ── Dynamic pass ────────────────────────────────────────────────

  function groupText(g) {
    return g.nodes.map(n => n.nodeValue.trim()).join('');
  }

  function applyDynamic(group, en) {
    if (!en) return;
    const live = group.nodes.filter(n => n.isConnected);
    if (!live.length) return;
    setNodeText(live[0], en);
    for (const n of live.slice(1)) setNodeText(n, '');
    live[0].parentElement?.classList.add('tbnt-translated');
  }

  function collectDynamicGroups(root) {
    const raw = collectGroups(root, n => {
      if (dynSeen.has(n)) return false;
      return n.nodeValue.trim().length <= 500;
    });
    const out = [];
    for (const g of raw) {
      const text = groupText(g);
      if (text.length >= 2 && text.length <= 500 && CJK.test(text)) out.push({ ...g, text });
    }
    return out;
  }

  let queue = [];
  let flushTimer = null;
  let flushing = false;

  function enqueue(groups) {
    if (!groups.length) return;
    for (const g of groups) g.nodes.forEach(n => dynSeen.add(n));
    queue.push(...groups);
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, 250);
  }

  async function flush() {
    if (flushing || !queue.length) return;
    if (!settings.enabled || settings.dynamicMode === 'off') { queue = []; return; }
    flushing = true;
    setFabState('busy');
    try {
      while (queue.length) {
        const batch = queue.splice(0, 40).filter(g => g.nodes.some(n => n.isConnected));
        if (!batch.length) continue;
        let results;
        try {
          results = await translateTexts(batch.map(g => g.text), 'zh2en');
        } catch (e) {
          console.warn('[Taobao Translator]', e.message);
          batch.forEach(g => g.nodes.forEach(n => dynSeen.delete(n)));
          setFabState('error');
          return;
        }
        batch.forEach((g, i) => applyDynamic(g, results[i]));
      }
      setFabState('done');
    } finally {
      flushing = false;
    }
  }

  // Auto mode: translate groups as their container scrolls into view.
  const groupsByEl = new Map();
  let io = null;
  function ensureIO() {
    if (io) return io;
    io = new IntersectionObserver(entries => {
      const ready = [];
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        const gs = groupsByEl.get(e.target);
        groupsByEl.delete(e.target);
        if (gs) ready.push(...gs);
      }
      enqueue(ready);
    }, { rootMargin: '400px 0px' });
    return io;
  }

  function registerDynamic(root) {
    if (settings.dynamicMode !== 'auto') return;
    const groups = collectDynamicGroups(root);
    if (!groups.length) return;
    const obs = ensureIO();
    for (const g of groups) {
      const el = g.key;
      if (!el || !el.isConnected) continue;
      const list = groupsByEl.get(el);
      if (list) list.push(g);
      else { groupsByEl.set(el, [g]); obs.observe(el); }
    }
  }

  // Manual mode / chat: translate everything under a root right now.
  function translateGroupsIn(root) {
    enqueue(collectDynamicGroups(root || document.body));
    return new Promise(r => setTimeout(r, 0));
  }

  // ── Mutation observer ───────────────────────────────────────────

  let pendingRoots = [];
  let mutTimer = null;
  const observer = new MutationObserver(muts => {
    if (!settings.enabled) return;
    for (const m of muts) {
      if (m.type === 'characterData') {
        if (m.target.parentElement) pendingRoots.push(m.target.parentElement);
      } else {
        for (const node of m.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) pendingRoots.push(node);
          else if (node.nodeType === Node.TEXT_NODE && node.parentElement) pendingRoots.push(node.parentElement);
        }
      }
    }
    if (!pendingRoots.length) return;
    clearTimeout(mutTimer);
    mutTimer = setTimeout(() => {
      const roots = pendingRoots;
      pendingRoots = [];
      // Drop roots contained by another root in the same batch.
      const top = roots.filter((r, i) => r.isConnected && !roots.some((o, j) => j !== i && o !== r && o.contains?.(r)));
      const run = () => {
        for (const r of top) {
          if (!r.isConnected) continue;
          staticPass(r);
          registerDynamic(r);
        }
      };
      if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 800 });
      else run();
    }, 250);
  });

  // ── Floating button (manual mode, top frame only) ───────────────

  let fab = null;
  function ensureFab() {
    const want = IS_TOP && settings.enabled && settings.dynamicMode === 'manual';
    if (want) {
      if (!fab) {
        fab = document.createElement('div');
        fab.id = 'tbnt-fab';
        fab.title = 'Translate product content on this page';
        fab.textContent = '译 → EN';
        fab.addEventListener('click', () => translateGroupsIn(document.body));
        document.documentElement.appendChild(fab);
      }
      fab.style.display = '';
    } else if (fab) {
      fab.style.display = 'none';
    }
  }

  function setFabState(state) {
    if (!fab) return;
    fab.classList.remove('tbnt-busy', 'tbnt-error');
    if (state === 'busy') { fab.classList.add('tbnt-busy'); fab.textContent = '…'; }
    else if (state === 'error') { fab.classList.add('tbnt-error'); fab.textContent = '⚠ retry'; }
    else fab.textContent = state === 'done' ? '✓ EN' : '译 → EN';
  }

  // ── Init ────────────────────────────────────────────────────────

  let started = false;
  function start() {
    if (started || !document.body) return;
    started = true;
    staticPass(document.body);
    registerDynamic(document.body);
    if (IS_TOP && document.title && CJK.test(document.title)) {
      const t = translateString(document.title.trim());
      if (t) document.title = t;
    }
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    ensureFab();
    window.dispatchEvent(new CustomEvent('tbnt:ready'));
  }

  chrome.storage.sync.get(DEFAULTS, async loaded => {
    settings = { ...DEFAULTS, ...loaded };
    if (EXTRA_SITE && !settings.extraSites) return;
    if (!settings.enabled) return;
    await loadCache();
    start();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    const wasEnabled = settings.enabled;
    for (const [k, { newValue }] of Object.entries(changes)) settings[k] = newValue;
    // Backend or key changed — give the LLM another chance.
    if (changes.backend || changes.apiKey || changes.geminiModel || changes.customBaseUrl || changes.customApiKey || changes.customModel) {
      fellBackToFree = false;
      chrome.storage.local.remove('tbLastError');
    }
    if (wasEnabled && !settings.enabled) {
      observer.disconnect();
      io?.disconnect();
      restoreAll();
      ensureFab();
    } else if (!wasEnabled && settings.enabled) {
      loadCache().then(start);
    } else if (settings.enabled) {
      ensureFab();
      if (settings.dynamicMode === 'auto') registerDynamic(document.body);
    }
    if (changes.clearCacheNonce) {
      memCache.clear();
      chrome.storage.local.remove('tbDynCache');
    }
    window.dispatchEvent(new CustomEvent('tbnt:settings'));
  });

  // Shared API for chat.js (same isolated world).
  window.__TBNT = {
    get settings() { return settings; },
    get ready() { return started; },
    translateTexts,
    translateGroupsIn,
    staticPass,
    CJK,
  };
})();
