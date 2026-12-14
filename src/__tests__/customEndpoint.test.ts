import {
  chatUrl,
  normalizeBase,
  parseModels,
  pickDefaultModel,
  wantsCompletionTokens,
} from '../lib/customEndpoint';

describe('custom translation endpoint', () => {
  it('normalises whatever URL is pasted', () => {
    expect(normalizeBase('')).toBe('https://cc.zhihuiapi.top');
    expect(normalizeBase('https://cc.zhihuiapi.top/')).toBe(
      'https://cc.zhihuiapi.top'
    );
    expect(normalizeBase('https://cc.zhihuiapi.top/v1')).toBe(
      'https://cc.zhihuiapi.top'
    );
    expect(normalizeBase('https://cc.zhihuiapi.top/v1/chat/completions')).toBe(
      'https://cc.zhihuiapi.top'
    );
    expect(normalizeBase('cc.zhihuiapi.top')).toBe('https://cc.zhihuiapi.top');
    expect(normalizeBase('https://api.example.com/openai/v1/')).toBe(
      'https://api.example.com/openai'
    );
    expect(normalizeBase('http://insecure.example.com')).toBeNull();
    expect(chatUrl('https://cc.zhihuiapi.top')).toBe(
      'https://cc.zhihuiapi.top/v1/chat/completions'
    );
  });

  it('reads both /v1/models and New API /api/pricing', () => {
    expect(
      parseModels({
        object: 'list',
        data: [{ id: 'b' }, { id: 'a' }, { id: 'a' }],
      })
    ).toEqual(['a', 'b']);
    expect(
      parseModels({
        success: true,
        data: [{ model_name: 'claude-haiku-4-5' }, { model_name: 'gpt-6-sol' }],
      })
    ).toEqual(['claude-haiku-4-5', 'gpt-6-sol']);
    expect(parseModels({ error: { message: 'Invalid token' } })).toEqual([]);
  });

  it('defaults to a fast model, never a thinking one', () => {
    expect(
      pickDefaultModel([
        'claude-opus-5-5',
        'claude-haiku-4-5-20251001-thinking',
        'claude-haiku-4-5',
      ])
    ).toBe('claude-haiku-4-5');
    expect(pickDefaultModel(['claude-opus-5-5', 'qwen3.7-flash'])).toBe(
      'qwen3.7-flash'
    );
    expect(pickDefaultModel(['big-model-thinking', 'big-model'])).toBe(
      'big-model'
    );
  });

  it('spots the max_completion_tokens error', () => {
    expect(
      wantsCompletionTokens(
        400,
        "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead."
      )
    ).toBe(true);
    expect(wantsCompletionTokens(401, 'max_completion_tokens')).toBe(false);
  });
});
