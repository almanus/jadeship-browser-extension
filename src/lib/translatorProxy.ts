/**
 * Service-worker side of the built-in Taobao translator.
 * Content scripts (MV3) have no cross-origin privileges, so they ask the background to fetch
 * the translation APIs for them. Only the translation providers below are reachable.
 */

import { chatBody, chatUrl, modelsUrl, normalizeBase, parseModels, pricingUrl, wantsCompletionTokens, ZHIHUI_HOST } from './customEndpoint';

const ALLOWED_HOSTS = new Set([
  ZHIHUI_HOST,
  'translate.googleapis.com',
  'api.anthropic.com',
  'api.openai.com',
  'generativelanguage.googleapis.com',
  'api.groq.com',
  'openrouter.ai',
]);

const LABELS: Record<string, string> = {
  claude: 'Claude',
  gemini: 'Gemini',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  openai: 'OpenAI',
  custom: 'Custom endpoint',
  free: 'Google MT',
};

/** The host of the custom endpoint the user set in the popup (it may be any https host). */
function customHost(): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      chrome.storage.sync.get({ customBaseUrl: '' }, (r) => {
        const base = normalizeBase(r?.customBaseUrl);
        resolve(base ? new URL(base).hostname : null);
      });
    } catch {
      resolve(null);
    }
  });
}

async function hostAllowed(host: string): Promise<boolean> {
  return ALLOWED_HOSTS.has(host) || host === (await customHost());
}

type ModelList = { ok: boolean; models: string[]; source?: 'key' | 'public'; message?: string };

/** Models your key can use (GET /v1/models); without a key, New API's public price list. */
async function listModels(baseUrl: string, apiKey: string): Promise<ModelList> {
  const base = normalizeBase(baseUrl);
  if (!base) return { ok: false, models: [], message: 'Endpoint must be an https:// URL' };
  let keyError = '';
  if (apiKey) {
    try {
      const res = await fetch(modelsUrl(base), { headers: { Authorization: `Bearer ${apiKey}` } });
      const text = await res.text();
      if (res.ok) {
        const models = parseModels(JSON.parse(text));
        if (models.length) return { ok: true, models, source: 'key' };
      } else {
        let detail = '';
        try {
          detail = JSON.parse(text).error?.message ?? '';
        } catch {
          /* not JSON */
        }
        keyError = `HTTP ${res.status}${detail ? ` — ${detail}` : ''}`;
      }
    } catch (e: any) {
      keyError = e?.message ?? 'request failed';
    }
  }
  try {
    const res = await fetch(pricingUrl(base));
    if (res.ok) {
      const models = parseModels(JSON.parse(await res.text()));
      if (models.length) {
        return { ok: true, models, source: 'public', message: keyError ? `Your key was refused (${keyError}); showing the public list` : undefined };
      }
    }
  } catch {
    /* not a New API gateway */
  }
  return { ok: false, models: [], message: keyError || (apiKey ? 'No models returned' : 'Add your API key to load models') };
}

type TestResult = { ok: boolean; message?: string; sample?: string };

async function failure(res: Response, label: string): Promise<TestResult> {
  const body = await res.text();
  let detail = '';
  try {
    const j = JSON.parse(body);
    detail = j.error?.message || j.error?.type || j.message || '';
  } catch {
    detail = body.slice(0, 120);
  }
  return { ok: false, message: `${label}: HTTP ${res.status}${detail ? ` — ${detail}` : ''}` };
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

/** Round-trips one string so the popup can show a concrete reason (bad key, quota…). */
async function testBackend(backend: string, apiKey: string, model?: string, customBase?: string): Promise<TestResult> {
  const label = LABELS[backend] || backend;

  if (backend === 'free') {
    const res = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=en&dt=t&q=${encodeURIComponent('你好')}`
    );
    if (!res.ok) return failure(res, label);
    const d = JSON.parse(await res.text());
    return { ok: true, sample: (d[0] || []).map((s: string[]) => s[0]).join('').trim() };
  }

  const prompt = 'Translate to English. Reply with only the translation: 你好';
  let url: string;
  let options: RequestInit;
  let extract: (d: any) => string | undefined;

  if (backend === 'custom') {
    const base = normalizeBase(customBase);
    if (!base) return { ok: false, message: 'Custom endpoint must be an https:// URL' };
    if (!model?.trim()) return { ok: false, message: 'Pick a model first' };
    const post = (completion: boolean) =>
      fetch(chatUrl(base), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: chatBody(model.trim(), prompt, 64, completion),
      });
    let res = await post(false);
    if (!res.ok) {
      const body = await res.clone().text();
      if (wantsCompletionTokens(res.status, body)) res = await post(true);
    }
    if (!res.ok) return failure(res, `${label} (${model})`);
    const d = JSON.parse(await res.text());
    if (d.error) return { ok: false, message: `${label}: ${d.error.message || 'API error'}` };
    const out = d.choices?.[0]?.message?.content;
    return out ? { ok: true, sample: String(out).trim().slice(0, 40) } : { ok: false, message: `${label}: empty response` };
  }

  if (backend === 'claude') {
    url = 'https://api.anthropic.com/v1/messages';
    options = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5',
        max_tokens: 64,
        messages: [{ role: 'user', content: prompt }],
      }),
    };
    extract = (d) => d.content?.[0]?.text;
  } else if (backend === 'gemini') {
    url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model?.trim() || DEFAULT_GEMINI_MODEL)}:generateContent?key=${apiKey}`;
    options = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: 64 },
      }),
    };
    extract = (d) => d.candidates?.[0]?.content?.parts?.[0]?.text;
  } else {
    const endpoints: Record<string, [string, string]> = {
      groq: ['https://api.groq.com/openai/v1/chat/completions', 'llama-3.1-8b-instant'],
      openrouter: ['https://openrouter.ai/api/v1/chat/completions', 'meta-llama/llama-4-scout:free'],
      openai: ['https://api.openai.com/v1/chat/completions', 'gpt-4o-mini'],
    };
    const [ep, model] = endpoints[backend] || endpoints.openai;
    url = ep;
    options = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...(backend === 'openrouter'
          ? { 'HTTP-Referer': 'https://doppel.fit', 'X-Title': 'Almanus' }
          : {}),
      },
      body: JSON.stringify({ model, max_tokens: 64, messages: [{ role: 'user', content: prompt }] }),
    };
    extract = (d) => d.choices?.[0]?.message?.content;
  }

  const res = await fetch(url, options);
  if (!res.ok) return failure(res, label);
  const data = JSON.parse(await res.text());
  if (data.error) return { ok: false, message: `${label}: ${data.error.message || 'API error'}` };
  const sample = extract(data);
  return sample
    ? { ok: true, sample: sample.trim().slice(0, 40) }
    : { ok: false, message: `${label}: empty response` };
}

export function startTranslatorProxy() {
  if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return false;

    if (msg.type === 'testBackend') {
      testBackend(msg.backend, msg.apiKey, msg.model, msg.baseUrl)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, message: err.message }));
      return true;
    }

    if (msg.type === 'listModels') {
      listModels(String(msg.baseUrl ?? ''), String(msg.apiKey ?? '').trim())
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, models: [], message: err.message }));
      return true;
    }

    if (msg.type === 'fetch') {
      let host = '';
      try {
        host = new URL(msg.url).hostname;
      } catch {
        sendResponse({ ok: false, status: 0, error: 'bad url' });
        return false;
      }
      hostAllowed(host)
        .then((allowed) => {
          if (!allowed) throw new Error(`host not allowed: ${host}`);
          return fetch(msg.url, msg.options || {});
        })
        .then(async (res) =>
          sendResponse({
            ok: res.ok,
            status: res.status,
            statusText: res.statusText,
            body: await res.text(),
          })
        )
        .catch((err) => sendResponse({ ok: false, status: 0, error: err.message }));
      return true; // keep the channel open for the async reply
    }
    return false;
  });
}
