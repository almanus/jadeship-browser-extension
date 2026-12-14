import React, { useCallback, useEffect, useState } from 'react';

import { DEFAULT_CUSTOM_BASE, normalizeBase, pickDefaultModel, ZHIHUI_HOST } from '../lib/customEndpoint';
import { kvGet, kvSet } from '../lib/tools/kv';
import { Card, Row, send } from './ui';

type TSettings = {
  enabled: boolean;
  dynamicMode: 'off' | 'manual' | 'auto';
  backend: string;
  apiKey: string;
  geminiModel: string;
  customBaseUrl: string;
  customApiKey: string;
  customModel: string;
  chatButtons: boolean;
  extraSites: boolean;
};
const DEFAULTS: TSettings = {
  enabled: true,
  dynamicMode: 'auto',
  backend: 'free',
  apiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  customBaseUrl: DEFAULT_CUSTOM_BASE,
  customApiKey: '',
  customModel: '',
  chatButtons: true,
  extraSites: true,
};

const BACKENDS: [string, string][] = [
  ['free', 'Google Translate (free, no key)'],
  ['claude', 'Claude Haiku (API key)'],
  ['gemini', 'Gemini Flash (free tier)'],
  ['groq', 'Groq (free tier)'],
  ['openrouter', 'OpenRouter (free tier)'],
  ['openai', 'OpenAI (API key)'],
  ['custom', 'Zhihui API / custom endpoint (API key)'],
];

type Models = { state: 'idle' | 'busy' | 'ok' | 'bad'; list: string[]; note: string };

const MODES: [TSettings['dynamicMode'], string, string][] = [
  ['auto', 'Auto', 'Translate titles, options and reviews as you scroll'],
  ['manual', 'Manual', 'A button on the page translates it when you press it'],
  ['off', 'UI only', 'Only translate menus and buttons (offline, instant)'],
];

const TranslateTab = () => {
  const [s, setS] = useState<TSettings>(DEFAULTS);
  const [test, setTest] = useState<{ state: 'idle' | 'busy' | 'ok' | 'bad'; text: string }>({ state: 'idle', text: '' });
  const [lastError, setLastError] = useState('');
  const [models, setModels] = useState<Models>({ state: 'idle', list: [], note: '' });

  useEffect(() => {
    kvGet(DEFAULTS as unknown as Record<string, unknown>, 'sync').then((r) => setS(r as unknown as TSettings));
    kvGet({ tbLastError: null as { message: string } | null }).then((r) => setLastError(r.tbLastError?.message ?? ''));
  }, []);

  const update = (patch: Partial<TSettings>) => {
    const next = { ...s, ...patch };
    setS(next);
    kvSet(patch, 'sync');
  };

  const isCustom = s.backend === 'custom';

  /** Fills the model picker from the endpoint (your key's models, else its public list). */
  const loadModels = useCallback(async (cur: TSettings, askPermission = false) => {
    const base = normalizeBase(cur.customBaseUrl);
    if (!base) {
      setModels({ state: 'bad', list: [], note: 'The endpoint must be an https:// URL' });
      return;
    }
    const host = new URL(base).hostname;
    if (askPermission && host !== ZHIHUI_HOST && chrome.permissions?.request) {
      // Other hosts need permission to be reached from shopping pages; must run in the click.
      await chrome.permissions.request({ origins: [`https://${host}/*`] }).catch(() => false);
    }
    setModels((m) => ({ ...m, state: 'busy', note: 'Loading models…' }));
    const res = await send<{ ok: boolean; models: string[]; source?: string; message?: string }>({
      type: 'listModels',
      baseUrl: base,
      apiKey: cur.customApiKey.trim(),
    });
    if (!res?.ok || !res.models.length) {
      setModels({ state: 'bad', list: [], note: res?.message || 'Could not load models' });
      return;
    }
    const note =
      res.message ??
      (res.source === 'key' ? `${res.models.length} models available to your key` : `${res.models.length} models (public list; add your key to see yours)`);
    setModels({ state: 'ok', list: res.models, note });
    if (!cur.customModel || !res.models.includes(cur.customModel)) {
      const pick = pickDefaultModel(res.models);
      setS((prev) => ({ ...prev, customModel: pick }));
      kvSet({ customModel: pick }, 'sync');
    }
  }, []);

  useEffect(() => {
    if (isCustom && models.state === 'idle') loadModels(s);
  }, [isCustom, s, models.state, loadModels]);

  const runTest = async () => {
    if (isCustom && !s.customApiKey.trim()) {
      setTest({ state: 'bad', text: 'Add your API key first' });
      return;
    }
    if (!isCustom && s.backend !== 'free' && !s.apiKey.trim()) {
      setTest({ state: 'bad', text: 'Add an API key first' });
      return;
    }
    setTest({ state: 'busy', text: 'Testing…' });
    const res = await send<{ ok: boolean; sample?: string; message?: string }>({
      type: 'testBackend',
      backend: s.backend,
      apiKey: isCustom ? s.customApiKey.trim() : s.apiKey.trim(),
      model: isCustom ? s.customModel : s.geminiModel.trim(),
      baseUrl: s.customBaseUrl,
    });
    if (res?.ok) {
      setTest({ state: 'ok', text: `Works — 你好 → ${res.sample}` });
      setLastError('');
      chrome.storage.local.remove('tbLastError');
    } else {
      setTest({ state: 'bad', text: res?.message || 'Failed' });
    }
  };

  return (
    <>
      <div className="alm-promo">
        <h3>
          Taobao, <span className="alm-serif">in English.</span>
        </h3>
        <p>Built-in translator for Taobao, Tmall, Xianyu, 1688 and Weidian — 2,000+ UI strings translated instantly, product text on demand.</p>
        <button className={`alm-btn ${s.enabled ? '' : 'primary'}`} style={s.enabled ? { background: 'rgba(0,0,0,.28)', color: '#fff', border: 'none' } : {}} onClick={() => update({ enabled: !s.enabled })}>
          {s.enabled ? '✓ Translator is on' : 'Turn translator on'}
        </button>
      </div>

      {s.enabled && (
        <>
          <Card title="Product text">
            {MODES.map(([id, name, sub]) => (
              <div
                key={id}
                className="alm-row"
                onClick={() => update({ dynamicMode: id })}
                role="radio"
                aria-checked={s.dynamicMode === id}
              >
                <div className="alm-row-text">
                  <div className="alm-row-title">{name}</div>
                  <div className="alm-row-sub">{sub}</div>
                </div>
                <div className={`alm-toggle${s.dynamicMode === id ? ' on' : ''}`} style={{ borderRadius: 999 }} />
              </div>
            ))}
          </Card>

          {s.dynamicMode !== 'off' && (
            <Card title="Translation engine">
              <select className="alm-select" value={s.backend} onChange={(e) => update({ backend: e.target.value })}>
                {BACKENDS.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              {isCustom && (
                <>
                  <input
                    className="alm-input"
                    style={{ marginTop: 8 }}
                    type="url"
                    placeholder={DEFAULT_CUSTOM_BASE}
                    value={s.customBaseUrl}
                    onChange={(e) => setS({ ...s, customBaseUrl: e.target.value })}
                    onBlur={() => {
                      const base = normalizeBase(s.customBaseUrl) ?? s.customBaseUrl.trim();
                      update({ customBaseUrl: base });
                      loadModels({ ...s, customBaseUrl: base });
                    }}
                  />
                  <input
                    className="alm-input"
                    style={{ marginTop: 8 }}
                    type="password"
                    placeholder="API key (sk-…)"
                    value={s.customApiKey}
                    onChange={(e) => setS({ ...s, customApiKey: e.target.value })}
                    onBlur={() => {
                      update({ customApiKey: s.customApiKey.trim() });
                      loadModels({ ...s, customApiKey: s.customApiKey.trim() });
                    }}
                  />
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    <select
                      className="alm-select"
                      style={{ flex: 1, minWidth: 0 }}
                      value={s.customModel}
                      disabled={!models.list.length && !s.customModel}
                      onChange={(e) => update({ customModel: e.target.value })}
                    >
                      {!models.list.length && <option value={s.customModel}>{s.customModel || 'No models loaded'}</option>}
                      {models.list.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <button className="alm-btn sm" disabled={models.state === 'busy'} onClick={() => loadModels(s, true)} title="Fetch the model list again">
                      {models.state === 'busy' ? '…' : '↻'}
                    </button>
                  </div>
                  {models.note && (
                    <div className="alm-note" style={{ color: models.state === 'bad' ? 'var(--bad)' : undefined }}>
                      {models.note}
                    </div>
                  )}
                  <div className="alm-note">Any OpenAI-compatible API works. Fast models (Haiku, Flash, mini) translate quickest and cheapest.</div>
                </>
              )}
              {s.backend !== 'free' && !isCustom && (
                <input
                  className="alm-input"
                  style={{ marginTop: 8 }}
                  type="password"
                  placeholder="API key"
                  value={s.apiKey}
                  onChange={(e) => setS({ ...s, apiKey: e.target.value })}
                  onBlur={() => update({ apiKey: s.apiKey.trim() })}
                />
              )}
              {s.backend === 'gemini' && (
                <>
                  <input
                    className="alm-input"
                    style={{ marginTop: 8 }}
                    type="text"
                    placeholder="Model (gemini-3.5-flash-lite)"
                    value={s.geminiModel}
                    onChange={(e) => setS({ ...s, geminiModel: e.target.value })}
                    onBlur={() => update({ geminiModel: s.geminiModel.trim() || DEFAULTS.geminiModel })}
                  />
                  <div className="alm-note">Model name used for Gemini. Change it if Google retires this one.</div>
                </>
              )}
              <div className="alm-row-btns" style={{ marginTop: 10 }}>
                <button className="alm-btn sm" onClick={runTest}>
                  Test engine
                </button>
                <button
                  className="alm-btn sm"
                  onClick={() => {
                    chrome.storage.local.remove('tbDynCache');
                    kvSet({ clearCacheNonce: Math.random().toString(36).slice(2) }, 'sync');
                    setTest({ state: 'ok', text: 'Cache cleared' });
                  }}
                >
                  Clear cache
                </button>
              </div>
              {test.state !== 'idle' && (
                <div className="alm-note" style={{ color: test.state === 'ok' ? 'var(--ok)' : test.state === 'bad' ? 'var(--bad)' : undefined }}>
                  {test.text}
                </div>
              )}
              {!test.text && lastError && <div className="alm-note" style={{ color: 'var(--bad)' }}>Last failure: {lastError}</div>}
              <div className="alm-note">Keys are stored in your browser only. Free Google Translate needs no key.</div>
            </Card>
          )}

          <Card title="Extras">
            <Row title="Seller chat translation" sub="Adds translate buttons to the Wangwang chat" checked={s.chatButtons} onChange={() => update({ chatButtons: !s.chatButtons })} />
            <Row title="Also translate 1688 & Weidian" sub="Reload those pages after changing" checked={s.extraSites} onChange={() => update({ extraSites: !s.extraSites })} />
          </Card>
        </>
      )}
    </>
  );
};

export default TranslateTab;
