import { isAutoId, normalizeTiers, type TierOption } from "../core/tiers";
import {
  catalogScope, catalogSource, closedTiers, createCatalogMemory, readWebHarness,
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

function harnessId(control: ReturnType<typeof readWebHarness>, session: string) {
  if (control === null) return null;
  if (control?.role) {
    const matches = [...harnessNames].filter(([, name]) => name === control.caption);
    return matches.length === 1 ? matches[0]![0] : undefined;
  }
  // SessionHarnessIcon exposes the durable id on this exact session's tree row.
  const ids = new Set<string>();
  for (const row of sessionRows(session)) {
    for (const icon of row.querySelectorAll("[data-harness-id]")) {
      if (icon.closest("[data-row-key]") === row) ids.add(icon.getAttribute("data-harness-id")!);
    }
  }
  // A bitmap HarnessSelect exposes the id directly in harnessIconSources' path.
  if (control) {
    const { caption: name, button } = control;
    const src = button.querySelector(":scope > img")?.getAttribute("src");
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

// 0.51 SlidingListHighlight starts the thinking options and the model list with an empty indicator.
const listIndicator = '[aria-hidden="true"]:empty:not([role]):not([tabindex])';

function readRows(parent: Element, harness: string | undefined, locale: string, captionUltra: boolean) {
  const rows: { button: HTMLButtonElement; option: TierOption }[] = [];
  const labels = new Set<string>();
  const keys = new Set<string>(), aliases = new Set<string>();
  let current: TierOption | undefined;
  for (const button of nativeChildren(parent)) {
    if (button.matches(listIndicator)) continue;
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
    if (row.matches(listIndicator)) continue;
    const model = row.querySelector(':scope > button[role="menuitemradio"][title]');
    if (!row.matches('[role="none"]') || !model) return false;
    titles.push(model.getAttribute("title")!);
    marks.push([model, "row"]);
  }
  // Search and favorite sorting do not change the directory. A changed directory drops only the models it no longer lists.
  if (!search?.value) {
    const signature = JSON.stringify(titles.sort());
    if (cache.models !== undefined && cache.models !== signature) {
      for (const known of [...cache.tiers.keys()]) if (!titles.includes(known)) cache.tiers.delete(known);
    }
    cache.models = signature;
    cache.ambiguous = new Set(titles.filter((title, i) => i > 0 && title === titles[i - 1]));
  }
  return true;
}

export function createWebProbe(store?: CatalogStore | null): PickerProbe {
  const catalogs = createCatalogMemory(store);
  // One live view per composer card: its confirmed identity and the portal it last verified.
  const views = new WeakMap<Element, { session: string; source: string; harness?: string; caption?: string; portal?: Element }>();
  return warn => {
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
      // ModelSelect swaps the Harness icon for a spinner while any selection is pending, and a new
      // conversation has no sidebar row yet. Meanwhile keep the ID this composer already confirmed for
      // the same session and Harness name, so a tier change cannot flip the picker's identity.
      const resolveHarness = (control: ReturnType<typeof readWebHarness>) => {
        const live = harnessId(control, session);
        if (live !== undefined || control?.role) return live;
        const known = views.get(card);
        return known?.session === session && known.caption === control?.caption ? known.harness : undefined;
      };
      const control = readWebHarness(trigger);
      const harness = resolveHarness(control);
      if (harness === null) { warnIfOpen(); continue; }

      const parts = nativeChildren(trigger);
      const [icon, name] = parts;
      const tail = parts.at(-1);
      const effort = parts.length === 4 ? parts[2] : undefined;
      const model = name?.textContent;
      const activeLabel = effort?.textContent;
      if (!icon?.matches("svg") || !name?.matches("span") || !model?.trim() || !tail?.matches("svg") ||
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
      const caption = control?.caption;
      const source = catalogSource(scope, harness, caption);
      if (harness && caption) catalogs.observeIdentity(source, scope, harness, caption);
      let view = views.get(card);
      // Navigation can reuse this card or replace it. The last portal belongs only to this live view.
      if (view?.source !== source || view.session !== session) {
        view = { session, source, ...(harness && { harness }), ...(caption && { caption }) };
        views.set(card, view);
      }
      let refreshing = false;
      // An unverifiable open menu falls back to native controls. It does not make the verified directory stale.
      const fail = () => { delete view.portal; if (!refreshing) warnIfOpen(); };
      const remembered = harness ? undefined : catalogs.byCaption(scope, caption);
      // If a hidden sidebar removes the provider ID, keep using the latest unambiguous catalog.
      // An update read from the menu must invalidate the old positions even when the sidebar reappears.
      let cache = remembered?.catalog ?? catalogs.read(source);
      const marks: Marks = [[icon, "icon"], [tail, "tail"], [name, "name"]];
      if (effort) marks.push([effort, "hidden"]);
      const base = {
        // The open slider belongs to this model on this Host. Identity evidence may change while it is open.
        trigger, chipParent: trigger, modelKey: JSON.stringify([scope, model]), modelLabel: model, marks,
        ...(control?.roleName && { webRoleName: control.roleName }),
        busy: trigger.disabled || trigger.getAttribute("aria-busy") === "true",
      };
      if (!opened) {
        delete view.portal;
        if (!trigger.hasAttribute("aria-controls") && activeLabel) {
          const displayHarness = harness ?? remembered?.harness ?? caption;
          const codex = remembered !== null && (displayHarness === "codex" || (!harness && displayHarness === "Codex"));
          const tiers = closedTiers(catalogs.closedCatalog(source, scope, harness, caption, model), model, activeLabel, codex,
            catalogs.ladders(source, scope, harness, caption));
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
        // but cannot authorize a selection or change what this provider is known to offer.
        delete view.portal;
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
      const children = nativeChildren(optionsParent).filter(child => !child.matches(listIndicator));
      const only = children[0];
      if (children.length === 1 && only?.matches("div:not([role])") && !only.childElementCount &&
          (locale === "other" || only.textContent === emptyMessage)) {
        cache.tiers.delete(model);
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
      // The newest verified list sits last; closed chips of unopened models rank against it first.
      cache.tiers.delete(model);
      cache.tiers.set(model, catalogOptions);
      marks.push([thinking, "card"], [heading, "hidden"], [opener, "row"]);
      for (const button of rows.targets.values()) marks.push([button, "hidden"]);
      let submitted = false;
      result.push({
        ...base, busy: refreshing || base.busy, marks, tiers: normalizeTiers(rows.options, rows.current?.id), sliderParent: optionsParent, webPortal: portal,
        ...(!group && { focusFrom: [trigger, opener] }),
        selectTier(id) {
          const freshControl = readWebHarness(trigger);
          if (refreshing || submitted || !rows.targets.has(id) || trigger.disabled || trigger.getAttribute("aria-disabled") === "true" ||
              trigger.getAttribute("aria-label") !== triggerLabel || trigger.closest("[data-composer-card]") !== card ||
              trigger.closest("[data-conversation-session]") !== sessionNode || sessionNode.getAttribute("data-conversation-session") !== session ||
              resolveHarness(freshControl) !== harness || freshControl?.title !== control?.title || freshControl?.caption !== caption ||
              trigger.getAttribute("aria-expanded") !== "true" ||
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
