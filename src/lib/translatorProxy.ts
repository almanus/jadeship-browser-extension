/**
 * Service-worker side of the built-in Taobao translator.
 * Content scripts (MV3) have no cross-origin privileges, so they ask the background to fetch
 * the translation APIs for them. Only the translation providers below are reachable.
 */

const ALLOWED_HOSTS = new Set([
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
  free: 'Google MT',
};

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
async function testBackend(backend: string, apiKey: string, model?: string): Promise<TestResult> {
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
      testBackend(msg.backend, msg.apiKey, msg.model)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, message: err.message }));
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
      if (!ALLOWED_HOSTS.has(host)) {
        sendResponse({ ok: false, status: 0, error: `host not allowed: ${host}` });
        return false;
      }
      fetch(msg.url, msg.options || {})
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
