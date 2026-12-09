import React, { useEffect, useState } from 'react';

import { kvGet, kvSet } from '../lib/tools/kv';
import { Card, Row, send } from './ui';

type TSettings = {
  enabled: boolean;
  dynamicMode: 'off' | 'manual' | 'auto';
  backend: string;
  apiKey: string;
  geminiModel: string;
  chatButtons: boolean;
  extraSites: boolean;
};
const DEFAULTS: TSettings = {
  enabled: true,
  dynamicMode: 'auto',
  backend: 'free',
  apiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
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
];

const MODES: [TSettings['dynamicMode'], string, string][] = [
  ['auto', 'Auto', 'Translate titles, options and reviews as you scroll'],
  ['manual', 'Manual', 'A button on the page translates it when you press it'],
  ['off', 'UI only', 'Only translate menus and buttons (offline, instant)'],
];

const TranslateTab = () => {
  const [s, setS] = useState<TSettings>(DEFAULTS);
  const [test, setTest] = useState<{ state: 'idle' | 'busy' | 'ok' | 'bad'; text: string }>({ state: 'idle', text: '' });
  const [lastError, setLastError] = useState('');

  useEffect(() => {
    kvGet(DEFAULTS as unknown as Record<string, unknown>, 'sync').then((r) => setS(r as unknown as TSettings));
    kvGet({ tbLastError: null as { message: string } | null }).then((r) => setLastError(r.tbLastError?.message ?? ''));
  }, []);

  const update = (patch: Partial<TSettings>) => {
    const next = { ...s, ...patch };
    setS(next);
    kvSet(patch, 'sync');
  };

  const runTest = async () => {
    if (s.backend !== 'free' && !s.apiKey.trim()) {
      setTest({ state: 'bad', text: 'Add an API key first' });
      return;
    }
    setTest({ state: 'busy', text: 'Testing…' });
    const res = await send<{ ok: boolean; sample?: string; message?: string }>({
      type: 'testBackend',
      backend: s.backend,
      apiKey: s.apiKey.trim(),
      model: s.geminiModel.trim(),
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
              {s.backend !== 'free' && (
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
