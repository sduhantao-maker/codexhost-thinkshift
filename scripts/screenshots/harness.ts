import { createTierSlider } from '../../src/core/slider';
import { createTriggerBadge } from '../../src/core/trigger-badge';
import { normalizeTiers } from '../../src/core/tiers';
import type { Locale } from '../../src/core/i18n';

// Synthetic catalogs for a local fixture. The Opus screenshot uses the four requested stops.
const models = {
  gpt: { label: 'GPT-6.2-Astra', ids: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] },
  gemini: { label: 'Gemini', ids: ['low', 'medium', 'high'] },
  deepseek: { label: 'DeepSeek', ids: ['off', 'low', 'high', 'max'] },
  opus: { label: 'Opus 4.6', ids: ['low', 'medium', 'high', 'max'] },
  haiku: { label: 'Haiku 4.5', ids: ['off', 'auto'] },
  pi: { label: 'Pi · Atlas', ids: ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] },
  claude: { label: 'Claude · Atlas', ids: ['off', 'auto', 'low', 'medium', 'high', 'xhigh', 'max', 'ultracode'] },
  single: { label: 'Pi · Direct', ids: ['off'] },
  empty: { label: 'Gemini · Base', ids: [] },
  team: { label: 'Claude Team', ids: ['Off', 'Minimal', 'Low', 'Medium', 'High', 'Extra High', 'Max'] },
};
type Key = keyof typeof models;
interface Scene { key: Key; id?: string; light?: boolean; chipOnly?: boolean }
const cases = new Map<string, Scene>();
for (const id of models.gpt.ids) cases.set(`gpt-${id}`, { key: 'gpt', id });
cases.set('gpt-max-light', { key: 'gpt', id: 'max', light: true });
cases.set('gpt-ultra-light', { key: 'gpt', id: 'ultra', light: true });
cases.set('gemini-3', { key: 'gemini', id: 'medium' });
cases.set('deepseek-4', { key: 'deepseek', id: 'high' });
cases.set('opus-4-6', { key: 'opus', id: 'max' });
cases.set('haiku-4-5', { key: 'haiku', id: 'auto' });
cases.set('pi-7', { key: 'pi', id: 'xhigh' });
cases.set('claude-8', { key: 'claude', id: 'ultracode' });
cases.set('team-7', { key: 'team', id: 'Max' });
cases.set('single', { key: 'single', id: 'off' });
cases.set('empty', { key: 'empty' });
for (const id of ['low', 'high', 'ultra', 'auto']) {
  cases.set(`chip-${id}`, { key: id === 'auto' ? 'claude' : 'gpt', id, chipOnly: true });
}
cases.set('chip-xhigh-light', { key: 'gpt', id: 'xhigh', light: true, chipOnly: true });
const locales: Locale[] = ['zh-CN', 'en'];
const scenes = locales.flatMap(locale => Array.from(cases.keys(), key => `${locale}/${key}`));
let dispose: (() => void) | undefined;

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}
function glyph(name: 'search' | 'check' | 'down') {
  const paths = {
    search: 'M15.5 15.5l5 5M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
    check: 'm4 12 5 5L20 6', down: 'm5 9 7 7 7-7',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(svg.namespaceURI, 'path');
  line.setAttribute('d', paths[name]); svg.append(line);
  return svg;
}

function render(scene: string) {
  if (!scenes.includes(scene)) throw new Error(`Unknown fixture: ${scene}`);
  dispose?.();
  const [lang, slug] = scene.split('/') as [Locale, string];
  const setup = cases.get(slug)!;
  const zh = lang === 'zh-CN';
  document.documentElement.lang = lang;
  document.documentElement.style.colorScheme = setup.light ? 'light' : 'dark';
  const frame = node('main'); frame.className = 'fixture';
  const menu = node('section'); menu.dataset.mtpCard = '';
  const search = node('label'); search.dataset.mtpSearch = '';
  const input = node('input'); input.type = 'search'; input.placeholder = zh ? '搜索模型' : 'Search models';
  input.setAttribute('aria-label', input.placeholder); search.append(glyph('search'), input);
  const recent = node('div', zh ? '最近使用' : 'Recently used'); recent.dataset.mtpGroup = '';
  const selectedRow = node('button'); selectedRow.dataset.mtpRow = ''; selectedRow.setAttribute('role', 'menuitemradio');
  selectedRow.setAttribute('aria-checked', 'true'); const selectedName = node('span'); selectedRow.append(selectedName, glyph('check'));
  const group = node('div', zh ? '全部主力' : 'Models'); group.dataset.mtpGroup = '';
  const rows = node('div'); const effort = node('div'); effort.className = 'effort-slot';
  menu.append(search, recent, selectedRow, group, rows, effort);
  const composer = node('section'); composer.className = 'composer';
  const prompt = node('div', zh ? '发送消息' : 'Message'); prompt.className = 'placeholder';
  const chip = node('button'); chip.className = 'model-chip'; chip.setAttribute('aria-haspopup', 'menu');
  const name = node('span'); name.className = 'model-name';
  composer.append(prompt, chip); frame.append(menu, composer); document.getElementById('app')!.replaceChildren(frame);

  let key = setup.key;
  function state(id: string | undefined) {
    return normalizeTiers(models[key].ids.map(id => ({ id, nativeLabel: id })), id);
  }
  let confirmed = state(setup.id);
  const badge = createTriggerBadge(confirmed);
  chip.append(badge.signal, name, badge.group, glyph('down'));
  const slider = createTierSlider({ locale: lang, model: confirmed, onPreview: id => badge.update(confirmed, id), onCommit(id) {
    confirmed = state(id); slider.update(confirmed); badge.update(confirmed);
  } });
  const empty = node('p', zh ? '当前模型未提供推理等级' : 'This model has no reasoning levels.');
  empty.className = 'native-empty'; effort.append(slider.el, empty);

  function showMenu(open: boolean) { menu.hidden = !open; chip.setAttribute('aria-expanded', String(open)); }
  function showRows() {
    rows.replaceChildren();
    const query = input.value.trim().toLowerCase();
    const keys = (Object.keys(models) as Key[]).filter(k => k !== key && models[k].label.toLowerCase().includes(query));
    for (const k of keys.slice(0, 5)) {
      const row = node('button', models[k].label);
      row.dataset.mtpRow = ''; row.setAttribute('role', 'menuitemradio'); row.setAttribute('aria-checked', 'false');
      row.onclick = () => { key = k; input.value = ''; select(models[key].ids[0]); };
      rows.append(row);
    }
    group.hidden = !rows.childElementCount;
  }
  function select(id?: string) {
    confirmed = state(id); slider.update(confirmed); badge.update(confirmed);
    const label = models[key].label;
    const hasTiers = Boolean(confirmed.stops.length || confirmed.autoOption);
    name.textContent = selectedName.textContent = chip.title = label;
    name.toggleAttribute('data-cx-ext-model-tier-picker-name', hasTiers);
    badge.setModelName(hasTiers ? label : undefined);
    empty.hidden = hasTiers; showRows();
  }
  input.oninput = showRows; chip.onclick = () => showMenu(Boolean(menu.hidden));
  select(setup.id); showMenu(!setup.chipOnly);
  dispose = () => { slider.destroy(); badge.destroy(); };
}

Object.assign(window, { picker: { scenes, render } });
function fromHash() { render(scenes.includes(location.hash.slice(1)) ? location.hash.slice(1) : scenes[0]!); }
window.addEventListener('hashchange', fromHash);
fromHash();
