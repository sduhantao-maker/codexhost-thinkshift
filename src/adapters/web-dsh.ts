import { isAutoId, normalizeTiers, type TierOption } from "../core/tiers";
import {
  catalogScope, catalogSource, closedTiers, createCatalogMemory, harnessCaption, sameLabels,
  type CatalogStore, type VerifiedCatalog,
} from "./web-catalog";
import { editorSelector, isWebModelButton, nativeChildren, sessionRows, type Marker, type PickerProbe, type PickerSnapshot } from "./types";

type Marks = [Element, Marker][];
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
function knownTierId(harness: string | undefined, label: string, index: number, locale: string) {
  if (harness && harnessNames.has(harness) && harness !== "codex" && index === 0 && label === "Default") return "provider-default";
  // Copilot's catalog writes the native id verbatim as its label.
  if (harness === "copilot") return /^[A-Za-z0-9._~-]+$/.test(label) ? label : undefined;
  // The local Web catalog calls inspect → parseAntigravityModels ("agy models").
  if (harness === "antigravity") {
    return ["Low", "Medium", "High", "XHigh"].includes(label) ? label.toLowerCase() : undefined;
  }
  const id = english.get(label);
  if (harness === "codex") {
    if (locale === "zh") return chineseCodex.get(label);
    return locale === "en" && id && !["off", "auto", "ultracode"].includes(id) ? id : undefined;
  }
  if (harness === "claude-code") return id && !["none", "minimal", "ultra"].includes(id) ? id : undefined;
  if (harness === "pi") return id && !["none", "auto", "ultra", "ultracode"].includes(id) ? id : undefined;
  return undefined;
}

function harnessId(trigger: Element, session: string) {
  // SessionHarnessIcon exposes the durable id on this exact session's tree row.
  const ids = new Set<string>();
  for (const row of sessionRows(session)) {
    for (const icon of row.querySelectorAll("[data-harness-id]")) {
      if (icon.closest("[data-row-key]") === row) ids.add(icon.getAttribute("data-harness-id")!);
    }
  }
  // A bitmap HarnessSelect exposes the id directly in harnessIconSources' path.
  const sibling = trigger.parentElement?.nextElementSibling?.querySelector(':scope > button[aria-haspopup="menu"][title]');
  if (sibling) {
    const name = sibling.getAttribute("title");
    const aria = sibling.getAttribute("aria-label");
    if (!name || !aria?.includes(name)) return null;
    const src = sibling.querySelector(":scope > img")?.getAttribute("src");
    if (src?.startsWith("/harness-icons/")) {
      const encoded = /^\/harness-icons\/(?:peer\/[^/?#]+\/)?([^/?#]+)(?:\?|$)/.exec(src)?.[1];
      if (!encoded) return null;
      try { ids.add(decodeURIComponent(encoded)); } catch { return null; }
    }
    // If the selector and projection disagree during a Harness switch, wait.
    for (const id of ids) if (harnessNames.has(id) && name !== harnessNames.get(id) && name !== id &&
      (harnessNames.has(name) || Array.from(harnessNames.values()).includes(name))) return null;
  }
  return ids.size > 1 ? null : [...ids][0];
}

// A changed Harness ID or caption already selects another catalog source. Only a directory reload
// makes the verified tiers of the current source stale.
function catalogReloaded(records: readonly MutationRecord[], trigger: Element, portal: Element | undefined) {
  // React can start and finish a reload before our rAF. Replay the busy flags backwards:
  // the portal is busy on reload *or* submit, the trigger only on submit.
  let portalBusy = portal?.getAttribute("aria-busy") === "true";
  let submitting = trigger.getAttribute("aria-busy") === "true";
  for (let i = records.length - 1; i >= 0; i--) {
    const record = records[i]!;
    if (record.type !== "attributes" || record.attributeName !== "aria-busy") continue;
    if (record.target === portal) {
      if (portalBusy && record.oldValue !== "true" && !submitting) return true;
      portalBusy = record.oldValue === "true";
    } else if (record.target === trigger) {
      submitting = record.oldValue === "true";
    }
  }
  return false;
}

function readRows(parent: Element, harness: string | undefined, locale: string, captionUltra: boolean) {
  const rows: { button: HTMLButtonElement; option: TierOption }[] = [];
  const labels = new Set<string>();
  const keys = new Set<string>(), aliases = new Set<string>();
  let current: TierOption | undefined;
  for (const button of nativeChildren(parent)) {
    if (!(button instanceof HTMLButtonElement) || !button.matches('[role="menuitemradio"]')) return;
    const nativeLabel = button.querySelector(":scope > span:first-child > span:only-child")?.textContent;
    const visibleLabel = nativeLabel?.normalize("NFC").trim().replace(/\s+/g, " ");
    if (!nativeLabel || !visibleLabel || labels.has(visibleLabel)) return;
    labels.add(visibleLabel);
    // This private key addresses a named native button. It is never sent as a provider effort.
    const shownUltra = captionUltra && (nativeLabel === "Ultra" || nativeLabel === "极致");
    const id = knownTierId(harness, nativeLabel, rows.length, locale) ?? (shownUltra ? "ultra" : "native-label:" + nativeLabel);
    if (keys.has(id)) aliases.add(id);
    keys.add(id);
    const option = { id, nativeLabel, ...((button.disabled || button.getAttribute("aria-disabled") === "true") && { disabled: true }) };
    const checked = button.getAttribute("aria-checked");
    if (checked === "true" && !current) current = option;
    else if (checked !== "false") return;
    rows.push({ button, option });
  }
  if (!rows.length) return;
  const options = rows.map(row => row.option);
  for (const option of options) if (aliases.has(option.id)) option.id = "native-label:" + option.nativeLabel;
  const automatic = options.filter(option => isAutoId(option.id));
  // A provider may offer "Auto" in addition to the host's "Default". Keep both addressable.
  if (automatic.length > 1) {
    const auto = automatic.find(option => option.id === "auto");
    for (const option of automatic) if (option !== auto) option.id = "native-label:" + option.nativeLabel;
  }
  const targets = new Map(rows.map(row => [row.option.id, row.button] as const));
  if (targets.size === rows.length) return { options, targets, current };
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

export function createWebProbe(store?: CatalogStore | null): PickerProbe {
  const catalogs = createCatalogMemory(store);
  const views = new WeakMap<Element, { source: string; portal?: Element }>();
  return (warn, records = []) => {
    const result: PickerSnapshot[] = [];
    let read = false;
    for (const card of document.querySelectorAll("[data-composer-card]")) {
      if (card.closest(editorSelector)) continue;
      const candidates = Array.from(card.querySelectorAll<HTMLButtonElement>(
        'button[aria-haspopup="menu"][aria-expanded][aria-busy][title]',
      )).filter(b => !b.closest(editorSelector) && isWebModelButton(b) &&
        b.closest("[data-composer-card]") === card);
      const trigger = candidates[0];
      const sessionNode = card.closest("[data-conversation-session]");
      const session = sessionNode?.getAttribute("data-conversation-session");
      if (candidates.length !== 1 || !trigger || !sessionNode || !session) {
        views.delete(card);
        if (candidates.length > 1) warn();
        continue;
      }
      const opened = trigger.getAttribute("aria-expanded") === "true";
      const warnIfOpen = () => { if (opened) warn(); };
      const harness = harnessId(trigger, session);
      if (harness === null) { warnIfOpen(); continue; }

      const parts = nativeChildren(trigger);
      const [icon, name] = parts;
      const tail = parts.at(-1);
      const effort = parts.length === 4 ? parts[2] : undefined;
      const model = name?.textContent;
      const activeLabel = effort?.textContent;
      if (!icon?.matches("svg") || !name?.matches("span") || !model || !tail?.matches("svg") ||
          (parts.length !== 3 && (parts.length !== 4 || !effort?.matches("span"))) ||
          trigger.title !== (activeLabel ? model + " · " + activeLabel : model)) { warnIfOpen(); continue; }
      const triggerLabel = trigger.getAttribute("aria-label")!;
      const zh = triggerLabel.startsWith("选择模型，当前 ");
      const locale = zh ? "zh" : triggerLabel.startsWith("Select model, current ") ? "en" : "other";
      const aria = zh ? "选择模型，当前 " + model : "Select model, current " + model;
      if (locale !== "other" && triggerLabel !== aria + (activeLabel ? (zh ? "，推理等级 " : ", reasoning effort ") + activeLabel : "")) {
        warnIfOpen(); continue;
      }
      const scope = catalogScope(session, document.documentElement.lang, locale);
      const caption = harnessCaption(trigger);
      const source = catalogSource(scope, harness, caption);
      if (harness && caption) catalogs.observeIdentity(source, scope, harness, caption);
      let view = views.get(card);
      // Navigation can reuse this card or replace it. The last portal belongs only to this live view.
      if (view?.source !== source) {
        view = { source };
        views.set(card, view);
      } else if (catalogReloaded(records, trigger, view.portal)) {
        catalogs.forget(source, scope, caption);
      }
      const invalidate = () => { catalogs.forget(source, scope, caption); delete view.portal; };
      let refreshing = false;
      // An unverifiable open menu falls back to native controls. It does not make the verified directory stale.
      const fail = () => { delete view.portal; if (!refreshing) warnIfOpen(); };
      const remembered = harness ? undefined : catalogs.byCaption(scope, caption);
      // If a hidden sidebar removes the provider ID, keep using the latest unambiguous catalog.
      // An update read from the menu must invalidate the old positions even when the sidebar reappears.
      let cache = remembered?.catalog ?? catalogs.read(source);
      const marks: Marks = [[icon, "icon"], [tail, "tail"]];
      if (effort) marks.push([effort, "hidden"]);
      const base = {
        trigger, chipParent: trigger, modelKey: JSON.stringify([source, model]), marks,
        busy: trigger.disabled || trigger.getAttribute("aria-busy") === "true",
      };
      if (!opened) {
        delete view.portal;
        if (!trigger.hasAttribute("aria-controls") && activeLabel) {
          const displayHarness = harness ?? remembered?.harness ?? caption;
          const codex = remembered !== null && (displayHarness === "codex" || (!harness && displayHarness === "Codex"));
          const tiers = closedTiers(catalogs.closedCatalog(source, scope, harness, caption, model), model, activeLabel, codex);
          if (tiers) result.push({ ...base, tiers, selectTier() {} });
        }
        continue;
      }
      read = true;
      const portalId = trigger.getAttribute("aria-controls");
      const portal = portalId && document.getElementById(portalId);
      if (!portal || !portalId.endsWith("-menu") || portal.parentElement !== document.body || !portal.getAttribute("aria-label") ||
          (locale !== "other" && portal.getAttribute("aria-label") !== (zh ? "模型与推理等级" : "Model and reasoning effort"))) {
        fail(); continue;
      }
      refreshing = portal.getAttribute("aria-busy") === "true" && trigger.getAttribute("aria-busy") !== "true";
      if (refreshing) {
        // ModelSelect keeps its last rows during a refresh. They can supply a disabled preview,
        // but cannot authorize a selection or populate the next conversation's badge.
        invalidate();
        cache = { ambiguous: new Set(cache.ambiguous), tiers: new Map() };
      }
      view.portal = portal;
      if (!refreshing && (harness || caption)) {
        catalogs.remember(source, { scope, catalog: cache, ...(harness && { harness }), ...(caption && { caption }) });
      }
      const panels = nativeChildren(portal);
      const thinking = panels.at(-1);
      const group = panels.length === 2 ? panels[0] : undefined;
      if (panels.length > 2 || !thinking?.matches('[role="menu"]') || !thinking.getAttribute("aria-label") ||
          (locale !== "other" && thinking.getAttribute("aria-label") !== (zh ? "思考强度" : "Thinking"))) { fail(); continue; }
      const sections = nativeChildren(thinking);
      // 0.28.1 MenuSurface prepends an empty decorative div ahead of its three semantic sections.
      if (thinking.getAttribute("data-menu-material") === "translucent" &&
          sections[0]?.matches('div[aria-hidden="true"]:empty:not([role]):not([tabindex])')) sections.shift();
      const [heading, optionsParent, modelWrap, ...extras] = sections;
      const opener = modelWrap?.querySelector(':scope > button[role="menuitem"][aria-expanded]');
      if (!heading || heading.textContent !== thinking.getAttribute("aria-label") || !(optionsParent instanceof HTMLElement) || !opener ||
          opener.firstElementChild?.textContent !== model || extras.length ||
          (opener.getAttribute("aria-expanded") === "true") !== !!group) { fail(); continue; }
      if (group && (!group.matches('[role="group"]') || opener.getAttribute("aria-controls") !== portalId.slice(0, -5) + "-models" ||
          !styleModelPanel(group, portalId, cache, marks))) { fail(); continue; }
      const emptyMessage = zh ? "当前模型未提供推理等级。" : "This model provides no reasoning effort levels.";
      const children = nativeChildren(optionsParent);
      const only = children[0];
      if (children.length === 1 && only?.matches("div:not([role])") && !only.childElementCount &&
          (locale === "other" || only.textContent === emptyMessage)) {
        if (cache.tiers.get(model)?.length) cache.tiers.clear();
        cache.tiers.set(model, []);
        continue;
      }
      // A remote Antigravity directory is independent of the local CLI's label table.
      const mappedHarness = harness === "antigravity" && session.startsWith("web-remote:") ? undefined : harness;
      const captionUltra = harness === undefined && caption === "Codex";
      const rows = readRows(optionsParent, mappedHarness, locale, captionUltra);
      if (cache.ambiguous.has(model)) { cache.tiers.delete(model); warn(); continue; }
      if (!rows || (activeLabel && rows.current?.nativeLabel !== activeLabel)) { fail(); continue; }
      const catalogOptions = rows.options.map(({ id, nativeLabel }) => ({ id, nativeLabel }));
      const previous = cache.tiers.get(model);
      if (previous && !sameLabels(previous, catalogOptions)) cache.tiers.clear();
      cache.tiers.set(model, catalogOptions);
      marks.push([thinking, "card"], [heading, "hidden"], [opener, "row"]);
      for (const button of rows.targets.values()) marks.push([button, "hidden"]);
      const harnessTitle = () => trigger.parentElement?.nextElementSibling?.querySelector(':scope > button[aria-haspopup="menu"][title]')?.getAttribute("title");
      const originalHarnessTitle = harnessTitle();
      let submitted = false;
      result.push({
        ...base, busy: refreshing || base.busy, marks, tiers: normalizeTiers(rows.options, rows.current?.id), sliderParent: optionsParent, webPortal: portal,
        ...(!group && { focusFrom: [trigger, opener] }),
        selectTier(id) {
          if (refreshing || submitted || !rows.targets.has(id) || trigger.disabled || trigger.getAttribute("aria-disabled") === "true" ||
              trigger.getAttribute("aria-label") !== triggerLabel || trigger.closest("[data-composer-card]") !== card ||
              trigger.closest("[data-conversation-session]") !== sessionNode || sessionNode.getAttribute("data-conversation-session") !== session ||
              harnessId(trigger, session) !== harness || harnessTitle() !== originalHarnessTitle || trigger.getAttribute("aria-expanded") !== "true" ||
              trigger.getAttribute("aria-controls") !== portalId || portal.parentElement !== document.body || document.getElementById(portalId) !== portal ||
              optionsParent.parentElement !== thinking || thinking.parentElement !== portal || opener.firstElementChild?.textContent !== model ||
              trigger.getAttribute("aria-busy") !== "false" || portal.getAttribute("aria-busy") !== "false") return;
          const fresh = readRows(optionsParent, mappedHarness, locale, captionUltra);
          const button = fresh?.targets.get(id);
          if (!fresh || fresh.current?.nativeLabel !== rows.current?.nativeLabel || !button ||
              fresh.options.find(option => option.id === id)?.nativeLabel !== rows.options.find(option => option.id === id)?.nativeLabel ||
              button.disabled || button.getAttribute("aria-disabled") === "true" || button.getAttribute("aria-checked") !== "false") return;
          submitted = true;
          button.click();
          return true;
        },
      });
    }
    catalogs.persist(read);
    return result;
  };
}
