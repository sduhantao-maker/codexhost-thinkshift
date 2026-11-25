import { isAutoId, normalizeTiers, type TierOption } from "../core/tiers";
import { editorSelector, nativeChildren, type Marker, type PickerProbe, type PickerSnapshot } from "./types";

type Marks = [Element, Marker][];
interface VerifiedCatalog {
  source: string;
  portal?: Element;
  models?: string;
  ambiguous: Set<string>;
  tiers: Map<string, TierOption[]>;
}

// v0.26.1 ModelSelect/locales.ts and the Claude/Pi adapters' thinking option tables.
const english = new Map([
  ["None", "none"], ["Off", "off"], ["Auto", "auto"], ["Minimal", "minimal"],
  ["Low", "low"], ["Medium", "medium"], ["High", "high"], ["Extra High", "xhigh"],
  ["Max", "max"], ["Ultra", "ultra"], ["Ultracode", "ultracode"],
]);
const chineseCodex = new Map([
  ["无", "none"], ["最低", "minimal"], ["低", "low"], ["中", "medium"],
  ["高", "high"], ["超高", "xhigh"], ["最大", "max"], ["极致", "ultra"],
]);
const harnessNames = new Map([
  ["codex", "Codex"], ["pi", "Pi"], ["claude-code", "Claude Code"], ["copilot", "GitHub Copilot"],
  ["antigravity", "Antigravity CLI"],
]);
function tierId(harness: string, label: string, index: number, zh: boolean) {
  if (harness !== "codex" && index === 0 && label === "Default") return "provider-default";
  // Copilot's catalog writes the native id verbatim as its label.
  if (harness === "copilot") return /^[A-Za-z0-9._~-]+$/.test(label) ? label : undefined;
  // The local Web catalog calls inspect → parseAntigravityModels ("agy models").
  if (harness === "antigravity") {
    return ["Low", "Medium", "High", "XHigh"].includes(label) ? label.toLowerCase() : undefined;
  }
  const id = english.get(label);
  if (harness === "codex") {
    if (zh) return chineseCodex.get(label);
    return id && !["off", "auto", "ultracode"].includes(id) ? id : undefined;
  }
  if (harness === "claude-code") return id && !["none", "minimal", "ultra"].includes(id) ? id : undefined;
  if (harness === "pi") return id && !["none", "auto", "ultra", "ultracode"].includes(id) ? id : undefined;
  return undefined;
}

function harnessId(trigger: Element, session: string) {
  // SessionHarnessIcon exposes the durable id on this exact session's tree row.
  const key = CSS.escape("session:" + session);
  const rowIcons = document.querySelectorAll('[role="treeitem"][data-row-key="' + key + '"] [data-harness-id]');
  const ids = new Set<string>();
  for (const icon of rowIcons) {
    if (icon.closest("[data-row-key]")?.getAttribute("data-row-key") === "session:" + session) {
      ids.add(icon.getAttribute("data-harness-id")!);
    }
  }
  // A bitmap HarnessSelect exposes the id directly in harnessIconSources' path.
  const sibling = trigger.parentElement?.nextElementSibling?.querySelector(':scope > button[aria-haspopup="menu"][title]');
  if (sibling) {
    const name = sibling.getAttribute("title");
    const aria = sibling.getAttribute("aria-label");
    if (aria !== "Select Harness, current " + name && aria !== "选择 Harness，当前 " + name) return;
    const src = sibling.querySelector(":scope > img")?.getAttribute("src");
    if (src) {
      const id = /^\/harness-icons\/(?:peer\/[^/?]+\/)?([a-z0-9-]+)(?:\?|$)/.exec(src)?.[1];
      if (!id) return;
      ids.add(id);
    }
    // If the selector and projection disagree during a Harness switch, wait.
    for (const id of ids) if (harnessNames.has(id) && name !== harnessNames.get(id) && name !== id) return;
  }
  return ids.size === 1 ? [...ids][0] : undefined;
}

function catalogChanged(records: readonly MutationRecord[], trigger: Element, cache: VerifiedCatalog,
  sessionNode: Element, session: string, harness: string) {
  // React can start and finish a reload before our rAF. Replay the busy flags backwards:
  // the portal is busy on reload *or* submit, the trigger only on submit.
  const portal = cache.portal;
  let portalBusy = portal?.getAttribute("aria-busy") === "true";
  let submitting = trigger.getAttribute("aria-busy") === "true";
  const harnessWrapper = trigger.parentElement?.nextElementSibling;
  for (let i = records.length - 1; i >= 0; i--) {
    const record = records[i]!;
    const el = record.target;
    if (record.type !== "attributes" || !(el instanceof Element)) continue;
    const attr = record.attributeName;
    if (attr === "aria-busy" && el === portal) {
      if (portalBusy && record.oldValue !== "true" && !submitting) return true;
      portalBusy = record.oldValue === "true";
    } else if (attr === "aria-busy" && el === trigger) {
      submitting = record.oldValue === "true";
    } else if (attr === "data-conversation-session" && el === sessionNode && record.oldValue !== session) {
      return true;
    } else if (attr === "data-harness-id" && el.closest("[data-row-key]")?.getAttribute("data-row-key") === "session:" + session &&
        record.oldValue !== harness) {
      return true;
    } else if (attr === "title" && harnessWrapper?.contains(el) && record.oldValue !== el.getAttribute("title")) {
      return true;
    } else if (attr === "src" && harnessWrapper?.contains(el) &&
        record.oldValue?.split("?")[0] !== el.getAttribute("src")?.split("?")[0]) {
      return true;
    }
  }
  return false;
}

function readRows(parent: Element, harness: string, zh: boolean) {
  const options: TierOption[] = [];
  const targets = new Map<string, HTMLButtonElement>();
  let current: TierOption | undefined;
  for (const el of nativeChildren(parent)) {
    if (!(el instanceof HTMLButtonElement) || !el.matches('[role="menuitemradio"]')) return;
    const nativeLabel = el.querySelector(":scope > span:first-child > span:only-child")?.textContent;
    if (!nativeLabel) return;
    const id = tierId(harness, nativeLabel, options.length, zh);
    if (!id || targets.has(id) || options.some(o => o.nativeLabel === nativeLabel)) return;
    if (isAutoId(id) && options.some(o => isAutoId(o.id))) return;
    const option = { id, nativeLabel };
    const checked = el.getAttribute("aria-checked");
    if (checked === "true" && !current) current = option;
    else if (checked !== "false") return;
    options.push(option);
    targets.set(id, el);
  }
  if (current) return { options, targets, current };
}

function styleModelPanel(group: Element, portalId: string, cache: VerifiedCatalog, marks: Marks) {
  const listId = portalId.slice(0, -5) + "-models";
  const list = document.getElementById(listId);
  if (!list || list.parentElement !== group || list.getAttribute("role") !== "menu") return false;
  const search = group.querySelector<HTMLInputElement>('input[role="searchbox"]');
  if (search && search.getAttribute("aria-controls") !== listId) return false;
  marks.push([group, "card"]);
  if (search) marks.push([search, "search"]);
  const titles: string[] = [];
  for (const row of nativeChildren(list)) {
    const model = row.querySelector(':scope > button[role="menuitemradio"][title]');
    if (!row.matches('[role="none"]') || !model) return false;
    titles.push(model.getAttribute("title")!);
    marks.push([model, "row"]);
  }
  // Search and favorite sorting do not change the directory.
  if (!search?.value) {
    const signature = JSON.stringify(titles.sort());
    if (cache.models !== undefined && cache.models !== signature) cache.tiers.clear();
    cache.models = signature;
    cache.ambiguous = new Set(titles.filter((title, i) => i > 0 && title === titles[i - 1]));
  }
  return true;
}

export function createWebProbe(): PickerProbe {
  const catalogs = new WeakMap<Element, VerifiedCatalog>();
  return (warn, records = []) => {
    const result: PickerSnapshot[] = [];
    for (const card of document.querySelectorAll("[data-composer-card]")) {
      if (card.closest(editorSelector)) continue;
      const candidates = Array.from(card.querySelectorAll<HTMLButtonElement>(
        'button[aria-haspopup="menu"][aria-expanded][aria-busy][title]',
      )).filter(b => !b.closest(editorSelector) && /^(?:Select model, current |选择模型，当前 )/.test(b.getAttribute("aria-label") ?? "") &&
        b.closest("[data-composer-card]") === card);
      const trigger = candidates[0];
      const sessionNode = card.closest("[data-conversation-session]");
      const session = sessionNode?.getAttribute("data-conversation-session");
      if (candidates.length !== 1 || !trigger || !sessionNode || !session) {
        catalogs.delete(card);
        if (candidates.length > 1) warn();
        continue;
      }
      const opened = trigger.getAttribute("aria-expanded") === "true";
      const fail = () => { catalogs.delete(card); if (opened) warn(); };
      const harness = harnessId(trigger, session);
      if (!harness || !harnessNames.has(harness) || (harness === "antigravity" && session.startsWith("web-remote:"))) {
        fail(); continue;
      }

      const parts = nativeChildren(trigger);
      const [icon, name] = parts;
      const tail = parts.at(-1);
      const effort = parts.length === 4 ? parts[2] : undefined;
      const model = name?.textContent;
      const activeLabel = effort?.textContent;
      if (!icon?.matches("svg") || !name?.matches("span") || !model || !tail?.matches("svg") ||
          (parts.length !== 3 && (parts.length !== 4 || !effort?.matches("span"))) ||
          trigger.title !== (activeLabel ? model + " · " + activeLabel : model)) { fail(); continue; }
      const zh = trigger.getAttribute("aria-label")!.startsWith("选择模型，当前 ");
      const aria = zh ? "选择模型，当前 " + model : "Select model, current " + model;
      if (trigger.getAttribute("aria-label") !== aria + (activeLabel ? (zh ? "，推理等级 " : ", reasoning effort ") + activeLabel : "")) {
        fail(); continue;
      }
      const source = JSON.stringify([session, harness, zh]);
      let cache = catalogs.get(card);
      if (!cache || cache.source !== source || catalogChanged(records, trigger, cache, sessionNode, session, harness)) {
        cache = { source, tiers: new Map(), ambiguous: new Set() };
        catalogs.set(card, cache);
      }
      const marks: Marks = [[icon, "icon"], [tail, "tail"]];
      if (effort) marks.push([effort, "hidden"]);
      const base = {
        trigger, chipParent: trigger, modelKey: JSON.stringify([source, model]), marks,
        busy: trigger.disabled || trigger.getAttribute("aria-busy") === "true",
      };
      if (!opened) {
        delete cache.portal;
        const options = cache.tiers.get(model);
        const current = options?.find(o => o.nativeLabel === activeLabel);
        if (!trigger.hasAttribute("aria-controls") && options && current && !cache.ambiguous.has(model)) {
          result.push({ ...base, tiers: normalizeTiers(options, current.id), selectTier() {} });
        }
        continue;
      }
      const portalId = trigger.getAttribute("aria-controls");
      const portal = portalId && document.getElementById(portalId);
      if (!portal || !portalId.endsWith("-menu") || portal.parentElement !== document.body ||
          portal.getAttribute("aria-label") !== (zh ? "模型与推理等级" : "Model and reasoning effort")) {
        fail(); continue;
      }
      if (portal.getAttribute("aria-busy") === "true" && trigger.getAttribute("aria-busy") !== "true") {
        catalogs.delete(card); continue;
      }
      cache.portal = portal;
      const panels = nativeChildren(portal);
      const thinking = panels.at(-1);
      const group = panels.length === 2 ? panels[0] : undefined;
      if (panels.length > 2 || !thinking?.matches('[role="menu"]') ||
          thinking.getAttribute("aria-label") !== (zh ? "思考强度" : "Thinking")) { fail(); continue; }
      const [heading, optionsParent, modelWrap, ...extras] = nativeChildren(thinking);
      const opener = modelWrap?.querySelector(':scope > button[role="menuitem"][aria-expanded]');
      if (!heading || !(optionsParent instanceof HTMLElement) || !opener ||
          opener.firstElementChild?.textContent !== model || extras.length ||
          (opener.getAttribute("aria-expanded") === "true") !== !!group) { fail(); continue; }
      if (group && (!group.matches('[role="group"]') || opener.getAttribute("aria-controls") !== portalId.slice(0, -5) + "-models" ||
          !styleModelPanel(group, portalId, cache, marks))) { fail(); continue; }
      const emptyMessage = zh ? "当前模型未提供推理等级。" : "This model provides no reasoning effort levels.";
      if (optionsParent.firstElementChild?.textContent === emptyMessage) {
        if (cache.tiers.has(model)) cache.tiers.clear();
        continue;
      }
      const rows = readRows(optionsParent, harness, zh);
      if (cache.ambiguous.has(model)) { cache.tiers.delete(model); warn(); continue; }
      if (!rows || rows.current.nativeLabel !== activeLabel) { fail(); continue; }
      const previous = cache.tiers.get(model);
      if (previous && JSON.stringify(previous) !== JSON.stringify(rows.options)) cache.tiers.clear();
      cache.tiers.set(model, rows.options);
      marks.push([thinking, "card"], [heading, "hidden"], [opener, "row"]);
      for (const button of rows.targets.values()) marks.push([button, "hidden"]);
      result.push({
        ...base, marks, tiers: normalizeTiers(rows.options, rows.current.id), sliderParent: optionsParent,
        ...(!group && { focusFrom: [trigger, opener] }),
        selectTier(id) {
          const button = rows.targets.get(id);
          if (button && optionsParent.contains(button) && portal.isConnected &&
              trigger.getAttribute("aria-controls") === portal.id && trigger.getAttribute("aria-busy") === "false" &&
              portal.getAttribute("aria-busy") === "false" && !trigger.disabled && !button.disabled &&
              button.getAttribute("aria-checked") === "false") button.click();
        },
      });
    }
    return result;
  };
}
