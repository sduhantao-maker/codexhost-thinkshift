import { isAutoId, type TierOption } from './tiers';

export type Locale = 'zh-CN' | 'en';
export function resolveLocale(): Locale {
  const lang = document.documentElement.lang || navigator.language;
  return /^zh/i.test(lang) ? 'zh-CN' : 'en';
}

type Copy = [zhLabel: string, enLabel: string, zhDescription: string, enDescription: string];
const copy = new Map<string, Copy>([
  ['none', ['无', 'None', '不启用推理，直接作答。', 'No reasoning; answers directly.']],
  ['off', ['关', 'Off', '关闭思考，直接作答。', 'Thinking off; answers directly.']],
  ['minimal', ['最低', 'Minimal', '极少思考，响应最快。', 'Minimal thinking for the fastest replies.']],
  ['low', ['低', 'Low', '快速响应，适合轻量任务。', 'Fast replies for light tasks.']],
  ['medium', ['中', 'Medium', '速度与思考深度的平衡选择。', 'A balance of speed and depth.']],
  ['high', ['高', 'High', '多步拆解，适合复杂工程问题。', 'Breaks work into steps; suits complex engineering problems.']],
  ['xhigh', ['极高', 'XHigh', '深度推演，响应耗时略增。', 'Deeper reasoning; replies take a little longer.']],
  ['max', ['Max', 'Max', '更深思考，耗时与额度消耗更高。', 'Deeper thinking; more time and usage.']],
  ['ultra', ['Ultra', 'Ultra', '最高强度推理，耗时与额度消耗显著增加。', 'Maximum reasoning; time and usage rise sharply.']],
  ['ultracode', ['Ultracode', 'Ultracode', '面向大型编码任务的最高强度，耗时与额度消耗显著增加。', 'Maximum effort for large coding tasks; time and usage rise sharply.']],
  ['auto', ['自动', 'Auto', '由模型按任务自行决定思考深度。', 'The model decides how deeply to think.']],
  ['enabled', ['开', 'On', '开启思考。', 'Thinking on.']],
]);

function lookup(id: string) { return copy.get(isAutoId(id) ? 'auto' : id); }
export function shortLabel(option: TierOption, locale: Locale): string {
  return lookup(option.id)?.[locale === 'zh-CN' ? 0 : 1] ?? option.nativeLabel;
}

export function description(option: TierOption, index: number, count: number, locale: Locale): string {
  const zh = locale === 'zh-CN';
  const known = lookup(option.id);
  if (known) return known[zh ? 2 : 3];
  if (index === 0) return zh ? '较轻的思考，响应更快。' : 'Lighter thinking for faster replies.';
  if (index === count - 1) return zh ? '该模型的最高档位，耗时与额度消耗更高。' : 'This model’s highest effort costs more time and usage.';
  return zh ? '介于前后两档之间的思考深度。' : 'Thinking depth between the neighboring levels.';
}
