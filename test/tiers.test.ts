import { describe, expect, it, vi } from 'vitest';
import { normalizeTiers, signalBars } from '../src/core/tiers';
import { description, resolveLocale, shortLabel } from '../src/core/i18n';

const options = (ids: string[]) => ids.map(id => ({ id, nativeLabel: `Native ${id}` }));
const gpt = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
const claude = ['off', 'auto', 'low', 'medium', 'high', 'xhigh', 'max', 'ultracode'];
const combinations: [string, string[], string[]][] = [
  ['Astra', gpt, gpt], ['Luna', gpt.slice(0, 5), gpt.slice(0, 5)],
  ['Haiku 4.5', ['off', 'auto'], ['off']],
  ['Opus 4.5', claude.slice(0, 5), ['off', 'low', 'medium', 'high']],
  ['Opus 4.6 catalog', ['off', 'auto', 'low', 'medium', 'high', 'max'], ['off', 'low', 'medium', 'high', 'max']],
  ['Claude full', claude, ['off', 'low', 'medium', 'high', 'xhigh', 'max', 'ultracode']],
  ['Claude without off', claude.slice(1), ['low', 'medium', 'high', 'xhigh', 'max', 'ultracode']],
  ['Pi', ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'], ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']],
  ['Pi off only', ['off'], ['off']], ['Gemini 3', gpt.slice(0, 3), gpt.slice(0, 3)],
  ['Gemini 4', gpt.slice(0, 4), gpt.slice(0, 4)], ['Gemini 0', [], []],
  ['DeepSeek', ['off', 'low', 'high', 'max'], ['off', 'low', 'high', 'max']],
  ['WorkBuddy', ['high', 'enabled'], ['high', 'enabled']], ['WorkBuddy empty', [], []],
  ['provider order', ['new', 'ultra', 'low'], ['new', 'ultra', 'low']],
];

describe('native tier options', () => {
  it.each(combinations)('%s keeps all strength stops in catalog order', (_name, ids, expected) => {
    const model = normalizeTiers(options(ids), expected.at(-1));
    expect(model.stops).toEqual(options(expected));
    expect(model.currentIndex).toBe(expected.length - 1);
    expect(model.autoOption?.id).toBe(ids.includes('auto') ? 'auto' : undefined);
  });
  it.each(['auto', 'default', 'provider-default'])('preserves the native id for %s', id => {
    const model = normalizeTiers(options(['off', id]), id);
    expect(model).toMatchObject({ autoOption: options([id])[0], currentId: id, currentIndex: -1, extreme: false });
    expect(signalBars(model)).toBe(1);
  });
  it.each([undefined, 'stale', 'ultra'])('does not select a missing value (%s)', id => {
    const model = normalizeTiers(options(['low', 'max']), id);
    expect([model.currentIndex, model.extreme, signalBars(model)]).toEqual([-1, false, 1]);
  });
  it('maps stop position onto the four signal bars and keeps extreme distinct from max', () => {
    expect(gpt.map(id => signalBars(normalizeTiers(options(gpt), id)))).toEqual([1, 2, 2, 3, 3, 4]);
    expect(normalizeTiers(options(['max']), 'max').extreme).toBe(false);
    expect(signalBars(normalizeTiers(options(['off']), 'off'))).toBe(1);
    expect(signalBars(normalizeTiers(options(['ultracode', 'low']), 'ultracode'))).toBe(4);
    expect(signalBars(normalizeTiers([], 'off'))).toBe(0);
  });
});

it('localizes known labels, preserves unknown labels, and describes their position', () => {
  const known = options(['none', 'off', 'minimal', ...gpt, 'ultracode', 'enabled', 'auto', 'default', 'provider-default']);
  for (const option of known) {
    expect(shortLabel(option, 'en')).not.toBe(option.nativeLabel);
    expect(description(option, 0, 1, 'en')).not.toBe(description(option, 0, 1, 'zh-CN'));
  }
  const custom = { id: 'constructor', nativeLabel: 'Provider mode' };
  expect(shortLabel(custom, 'en')).toBe('Provider mode');
  expect(shortLabel({ id: 'enabled', nativeLabel: 'Enabled' }, 'zh-CN')).toBe('开');
  expect([0, 1, 2].map(i => description(custom, i, 3, 'zh-CN'))).toEqual([
    '较轻的思考，响应更快。', '介于前后两档之间的思考深度。', '该模型的最高档位，耗时与额度消耗更高。',
  ]);
  expect([0, 1, 2].map(i => description(custom, i, 3, 'en'))).toEqual([
    'Lighter thinking for faster replies.', 'Thinking depth between the neighboring levels.', 'This model’s highest effort costs more time and usage.',
  ]);
});

it('uses the document language first and otherwise the browser language', () => {
  vi.stubGlobal('document', { documentElement: { lang: 'zh-Hant' } });
  vi.stubGlobal('navigator', { language: 'en-US' });
  try {
    expect(resolveLocale()).toBe('zh-CN');
    document.documentElement.lang = '';
    expect(resolveLocale()).toBe('en');
  } finally { vi.unstubAllGlobals(); }
});
