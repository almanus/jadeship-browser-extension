/**
 * Custom OpenAI-compatible translation endpoint. Default: Zhihui API (cc.zhihuiapi.top),
 * a "New API" gateway. Its models all accept POST /v1/chat/completions with a Bearer key.
 * Models come from GET /v1/models (with your key: the ones your key can use) or, without a
 * key, from New API's public GET /api/pricing.
 */
export const DEFAULT_CUSTOM_BASE = 'https://cc.zhihuiapi.top';
export const ZHIHUI_HOST = 'cc.zhihuiapi.top';

/** "https://x.com/v1/chat/completions/" → "https://x.com". Null if it isn't an https URL. */
export function normalizeBase(input: string | undefined | null): string | null {
  const raw = (input ?? '').trim() || DEFAULT_CUSTOM_BASE;
  let u: URL;
  try {
    u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  const path = u.pathname
    .replace(/\/+$/, '')
    .replace(/\/(chat\/completions|models)$/, '')
    .replace(/\/v1$/, '');
  return `${u.origin}${path}`;
}

export const chatUrl = (base: string) => `${base}/v1/chat/completions`;
export const modelsUrl = (base: string) => `${base}/v1/models`;
export const pricingUrl = (base: string) => `${base}/api/pricing`;

/** Model ids from either /v1/models ({data:[{id}]}) or New API /api/pricing ({data:[{model_name}]}). */
export function parseModels(json: unknown): string[] {
  const list = (json as any)?.data;
  if (!Array.isArray(list)) return [];
  const ids = list
    .map((m: any) => (typeof m === 'string' ? m : m?.id ?? m?.model_name))
    .filter(
      (x: unknown): x is string => typeof x === 'string' && x.trim() !== ''
    )
    .map((x: string) => x.trim());
  return Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b));
}

/** Fast, cheap models suit translation; skip "thinking" variants. */
const PREFERRED = [
  'claude-haiku-4-5',
  'claude-haiku-5-5',
  'qwen3.8-flash',
  'deepseek-flash',
  'qwen-flash',
  'gpt-4o-mini',
];
export function pickDefaultModel(models: string[]): string {
  const usable = models.filter(
    (m) =>
      !/thinking|embed|whisper|tts|dall-e|image|audio|moderation|realtime/i.test(
        m
      )
  );
  return (
    PREFERRED.find((p) => usable.includes(p)) ??
    usable.find((m) => /haiku|flash|mini|lite/i.test(m)) ??
    usable[0] ??
    models[0] ??
    ''
  );
}

/** Chat request body; some OpenAI-style models want max_completion_tokens instead of max_tokens. */
export function chatBody(
  model: string,
  prompt: string,
  maxTokens: number,
  useCompletionTokens = false
) {
  return JSON.stringify({
    model,
    messages: [{ role: 'user', content: prompt }],
    ...(useCompletionTokens
      ? { max_completion_tokens: maxTokens }
      : { max_tokens: maxTokens }),
  });
}

export const wantsCompletionTokens = (status: number, body: string) =>
  status === 400 &&
  /max_completion_tokens|max_tokens.*(not supported|unsupported)/i.test(body);
