import { describe, expect, it, vi } from 'vitest';
import { estimateLevel, normalizeTiers, signalBars, strengthWord } from '../src/core/tiers';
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
    expect(signalBars(normalizeTiers(options(['auto']), 'auto'))).toBe(1);
    expect(signalBars(normalizeTiers(options(['high']), 'high'))).toBe(1);
  });
});

it('localizes known values and preserves the provider’s wording for labels with unknown semantics', () => {
  const known = options(['none', 'off', 'minimal', ...gpt, 'ultracode', 'enabled', 'auto', 'default', 'provider-default']);
  for (const option of known) {
    expect(shortLabel(option, 'en')).not.toBe(option.nativeLabel);
    expect(description(option, 'en')).not.toBe(description(option, 'zh-CN'));
  }
  const custom = { id: 'constructor', nativeLabel: 'Provider mode' };
  expect(shortLabel(custom, 'en')).toBe('Provider mode');
  expect(shortLabel({ id: 'enabled', nativeLabel: 'Enabled' }, 'zh-CN')).toBe('开');
  expect(description(custom, 'zh-CN')).toBe('');
  expect(description(custom, 'en')).toBe('');
  // A provider that labels its stops with the usual strength words gets the usual descriptions.
  expect(description({ id: 'native-label:高', nativeLabel: '高' }, 'zh-CN')).toBe(description({ id: 'high', nativeLabel: 'High' }, 'zh-CN'));
  expect(description({ id: 'native-label:Max', nativeLabel: 'Max' }, 'en')).toBe(description({ id: 'max', nativeLabel: 'Max' }, 'en'));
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

describe('closed chips before a model has been opened', () => {
  const closed = (label: string, estimate?: number) =>
    ({ stops: [], currentIndex: -1, extreme: false, triggerLabel: label, ...(estimate !== undefined && { estimate }) });
  it('reads strength words in both UI languages and ignores custom labels', () => {
    expect(['Low', ' extra  HIGH ', '超高', '极高', '极致', 'Ultracode', '关', '无'].map(strengthWord))
      .toEqual(['low', 'xhigh', 'xhigh', 'xhigh', 'ultra', 'ultracode', 'off', 'none']);
    expect(strengthWord('Studio')).toBeUndefined();
    expect(strengthWord('Auto')).toBeUndefined();
  });
  it('ranks a label by the newest sibling list that contains it, ignoring automatic choices', () => {
    const neon = [{ id: 'auto', nativeLabel: 'Auto' }, ...['Low', 'Medium', 'High', 'XHigh'].map(label => ({ id: label, nativeLabel: label }))];
    expect(estimateLevel('High', [[{ id: 'x', nativeLabel: 'Other' }], neon])).toBe(2 / 3);
    expect(estimateLevel('High', [[{ id: 'h', nativeLabel: 'High' }]])).toBe(0.5);
  });
  it('falls back to the shared ladder and leaves unknown labels unranked', () => {
    expect(['Low', 'Medium', 'High', 'XHigh', 'Max', 'Ultra', 'Ultracode', 'Off', 'Minimal'].map(label => estimateLevel(label)))
      .toEqual([0, 0.2, 0.4, 0.6, 0.8, 1, 1, 0, 0]);
    expect(estimateLevel('Studio')).toBeUndefined();
  });
  it('maps an estimate onto the signal bars', () => {
    expect(['Low', 'Medium', 'High', 'XHigh', 'Max', 'Ultra'].map(label => signalBars(closed(label, estimateLevel(label)))))
      .toEqual([1, 2, 2, 3, 3, 4]);
    expect(signalBars(closed('Off', 0))).toBe(1);
    expect(signalBars(closed('无', 0))).toBe(1);
    expect(signalBars(closed('Studio'))).toBe(0);
    expect(signalBars({ ...closed('ultra'), extreme: true })).toBe(4);
  });
});
