// src/core/tiers.ts
var autoIds = /* @__PURE__ */ new Set(["auto", "default", "provider-default"]);
function isAutoId(id) {
  return autoIds.has(id);
}
function isExtremeId(id) {
  return id === "ultra" || id === "ultracode";
}
var strengthWords = /* @__PURE__ */ new Map([
  ["none", "none"],
  ["off", "off"],
  ["minimal", "minimal"],
  ["low", "low"],
  ["medium", "medium"],
  ["high", "high"],
  ["xhigh", "xhigh"],
  ["extra high", "xhigh"],
  ["max", "max"],
  ["ultra", "ultra"],
  ["ultracode", "ultracode"],
  ["\u65E0", "none"],
  ["\u5173", "off"],
  ["\u6700\u4F4E", "minimal"],
  ["\u4F4E", "low"],
  ["\u4E2D", "medium"],
  ["\u9AD8", "high"],
  ["\u8D85\u9AD8", "xhigh"],
  ["\u6781\u9AD8", "xhigh"],
  ["\u6700\u5927", "max"],
  ["\u6781\u81F4", "ultra"]
]);
function strengthWord(label) {
  return strengthWords.get(label.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase());
}
var ladder = ["low", "medium", "high", "xhigh", "max", "ultra"];
function estimateLevel(label, siblings = []) {
  for (const options of siblings) {
    const stops = options.filter((option) => !isAutoId(option.id));
    const index2 = stops.findIndex((option) => option.nativeLabel === label);
    if (index2 >= 0) return stops.length === 1 ? 0.5 : index2 / (stops.length - 1);
  }
  const word = strengthWord(label);
  if (word === void 0) return;
  const index = word === "ultracode" ? ladder.length - 1 : ladder.indexOf(word);
  return Math.max(0, index) / (ladder.length - 1);
}
function normalizeTiers(options, currentId) {
  const stops = options.filter((option) => !isAutoId(option.id));
  const automatic = options.filter((option) => isAutoId(option.id));
  const autoOption = automatic.find((option) => option.id === currentId) ?? automatic[0];
  const currentIndex = stops.findIndex((option) => option.id === currentId);
  return {
    stops,
    currentIndex,
    extreme: currentIndex >= 0 && isExtremeId(stops[currentIndex].id),
    ...autoOption && { autoOption },
    ...currentId !== void 0 && { currentId }
  };
}
function signalBars(model, index = model.currentIndex) {
  if (model.triggerLabel) {
    if (model.extreme) return 4;
    if (model.estimate === void 0) return 0;
    const word = strengthWord(model.triggerLabel);
    return word === "off" || word === "none" ? 1 : 1 + Math.round(model.estimate * 3);
  }
  if (model.stops.length === 0) return model.autoOption ? 1 : 0;
  const id = model.stops[index]?.id;
  if (!id || id === "off" || id === "none") return 1;
  if (isExtremeId(id)) return 4;
  if (model.stops.length === 1) return 1;
  return 1 + Math.round(index / (model.stops.length - 1) * 3);
}

// src/adapters/types.ts
var editorSelector = '[contenteditable]:not([contenteditable="false"]), textarea, [role="textbox"]';
var ownSelector = '[data-mtp-owned], [data-cx-web-ext-mount="model-tier-picker"]';
function nativeChildren(parent) {
  return Array.from(parent.children).filter((child) => !child.matches(ownSelector));
}
function webHarnessButton(trigger) {
  return trigger.parentElement?.nextElementSibling?.querySelector(':scope > button[aria-haspopup="menu"]');
}
function isWebModelButton(button2) {
  const aria = button2.getAttribute("aria-label") ?? "";
  if (/^(?:Select model(?:$|, current )|选择模型(?:$|，当前 ))/.test(aria)) return true;
  const parts = nativeChildren(button2);
  const model = parts[1]?.textContent;
  const effort = parts.length === 4 ? parts[2]?.textContent : void 0;
  return !!model && parts[0]?.matches("svg") && parts[1]?.matches("span") && parts.at(-1)?.matches("svg") && (parts.length === 3 || parts.length === 4 && parts[2]?.matches("span")) && button2.getAttribute("title") === (effort ? model + " \xB7 " + effort : model) && aria.includes(model) && (!effort || aria.includes(effort));
}
function isSessionRow(row, session) {
  if (!row?.matches('[role="treeitem"]')) return false;
  const key = row.getAttribute("data-row-key");
  if (key === "session:" + session || key === "recent:" + session) return true;
  const group = row.closest("[data-sidebar-group]")?.getAttribute("data-sidebar-group");
  return !!group && key === "linked:" + group + ":" + session;
}
function sessionRows(session) {
  const id = CSS.escape(session);
  const candidates = document.querySelectorAll(
    `[data-row-key="session:${id}"], [data-row-key="recent:${id}"], [data-row-key^="linked:"][data-row-key$=":${id}"]`
  );
  return Array.from(candidates).filter((row) => isSessionRow(row, session));
}

// src/adapters/web-catalog.ts
var storageKey = "model-tier-picker:web-catalogs";
var storageVersion = 1;
var maxEntries = 128;
var maxStoredChars = 256 * 1024;
function emptyCatalog() {
  return { tiers: /* @__PURE__ */ new Map(), ambiguous: /* @__PURE__ */ new Set() };
}
function knows(catalog, model) {
  return catalog.tiers.has(model) || catalog.ambiguous.has(model);
}
function catalogScope(session, lang, locale) {
  return JSON.stringify([catalogHost(session), lang, locale]);
}
function catalogHost(session) {
  const prefix = "web-remote:";
  if (!session.startsWith(prefix)) return "local";
  try {
    const encoded = session.slice(prefix.length).replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="));
    const pair = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0))));
    if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "string" && pair[0] && typeof pair[1] === "string") {
      return "remote:" + pair[0];
    }
  } catch {
  }
  return "session:" + session;
}
function catalogSource(scope, harness, caption) {
  return JSON.stringify(harness ? [scope, "id", harness, caption ?? null] : [scope, "caption", caption ?? null]);
}
function browserStore() {
  try {
    return globalThis.localStorage ?? void 0;
  } catch {
    return void 0;
  }
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
var optionalString = (value) => value === void 0 || typeof value === "string";
function readCatalog(value) {
  if (!isRecord(value) || !optionalString(value.models) || !Array.isArray(value.ambiguous) || !Array.isArray(value.tiers) || !value.ambiguous.every((model) => typeof model === "string")) return;
  const tiers = /* @__PURE__ */ new Map();
  for (const pair of value.tiers) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== "string" || !Array.isArray(pair[1])) return;
    const options = [];
    for (const option of pair[1]) {
      if (!isRecord(option) || typeof option.id !== "string" || !option.id || typeof option.nativeLabel !== "string" || !option.nativeLabel) return;
      options.push({ id: option.id, nativeLabel: option.nativeLabel });
    }
    tiers.set(pair[0], options);
  }
  return { ...value.models !== void 0 && { models: value.models }, ambiguous: new Set(value.ambiguous), tiers };
}
function load(store) {
  const entries = /* @__PURE__ */ new Map();
  try {
    const raw = store?.getItem(storageKey);
    const data = raw ? JSON.parse(raw) : void 0;
    if (!isRecord(data) || data.version !== storageVersion || !Array.isArray(data.catalogs) || !Array.isArray(data.entries)) return entries;
    const catalogs = data.catalogs.map(readCatalog);
    for (const item of data.entries.slice(-maxEntries)) {
      if (!isRecord(item) || typeof item.source !== "string" || typeof item.scope !== "string" || !optionalString(item.harness) || !optionalString(item.caption) || typeof item.catalog !== "number") continue;
      const catalog = catalogs[item.catalog];
      if (!catalog) continue;
      entries.set(item.source, {
        scope: item.scope,
        catalog,
        ...item.harness !== void 0 && { harness: item.harness },
        ...item.caption !== void 0 && { caption: item.caption }
      });
    }
  } catch {
    entries.clear();
  }
  return entries;
}
function serialize(entries, skip = 0) {
  const ids = /* @__PURE__ */ new Map();
  const catalogs = [];
  const stored = [];
  let index = 0;
  for (const [source, { scope, harness, caption, catalog }] of entries) {
    if (index++ < skip) continue;
    let id = ids.get(catalog);
    if (id === void 0) {
      ids.set(catalog, id = catalogs.length);
      catalogs.push({
        ...catalog.models !== void 0 && { models: catalog.models },
        ambiguous: [...catalog.ambiguous],
        tiers: [...catalog.tiers].map(([model, options]) => [model, options.map(({ id: id2, nativeLabel }) => ({ id: id2, nativeLabel }))])
      });
    }
    stored.push({ source, scope, ...harness !== void 0 && { harness }, ...caption !== void 0 && { caption }, catalog: id });
  }
  return JSON.stringify({ version: storageVersion, catalogs, entries: stored });
}
function createCatalogMemory(store = browserStore()) {
  const entries = load(store);
  let saved = store ? serialize(entries) : "";
  let dirty = false;
  function read(source) {
    return entries.get(source)?.catalog ?? emptyCatalog();
  }
  function remember(source, entry) {
    entries.delete(source);
    entries.set(source, entry);
    if (entries.size > maxEntries) entries.delete(entries.keys().next().value);
    dirty = true;
  }
  function observeIdentity(source, scope, harness, caption) {
    const known = entries.get(source);
    if (known?.caption !== caption || known.harness !== harness) {
      remember(source, { scope, harness, caption, catalog: known?.catalog ?? emptyCatalog() });
    }
  }
  function byCaption(scope, caption, model) {
    if (!caption) return;
    const matches = [...entries.values()].filter((entry) => entry.scope === scope && entry.caption === caption);
    const ids = new Set(matches.flatMap((entry) => entry.harness ? [entry.harness] : []));
    if (ids.size > 1) return null;
    const useful = (catalog) => model === void 0 ? catalog.tiers.size > 0 || catalog.ambiguous.size > 0 : knows(catalog, model);
    return { catalog: matches.findLast((entry) => useful(entry.catalog))?.catalog, harness: [...ids][0] };
  }
  function closedCatalog(source, scope, harness, caption, model) {
    const own = harness ? entries.get(source)?.catalog : void 0;
    if (own && knows(own, model)) return own;
    const linked = byCaption(scope, caption, model);
    if (!linked?.catalog || harness && linked.harness !== harness) return own;
    return linked.catalog;
  }
  function ladders(source, scope, harness, caption) {
    const catalogs = [];
    const own = harness ? entries.get(source)?.catalog : void 0;
    if (own) catalogs.push(own);
    if (caption) {
      const matches = [...entries.values()].filter((entry) => entry.scope === scope && entry.caption === caption);
      const ids = new Set(matches.flatMap((entry) => entry.harness ? [entry.harness] : []));
      if (ids.size <= 1 && (!harness || ids.size === 0 || ids.has(harness))) {
        for (const entry of matches.reverse()) if (!catalogs.includes(entry.catalog)) catalogs.push(entry.catalog);
      }
    }
    return catalogs.flatMap((catalog) => [...catalog.tiers.values()].reverse().filter((options) => options.length));
  }
  function persist(changed = false) {
    if (!store || !(changed || dirty)) return;
    dirty = false;
    let skip = 0;
    let text = serialize(entries);
    while (text.length > maxStoredChars && skip < entries.size) text = serialize(entries, ++skip);
    if (text === saved) return;
    try {
      store.setItem(storageKey, text);
      saved = text;
    } catch {
    }
  }
  return { read, remember, byCaption, closedCatalog, ladders, observeIdentity, persist };
}
var roleAria = [
  { prefix: "Select Role or Harness, current Role ", open: " (", close: ")" },
  { prefix: "\u9009\u62E9\u89D2\u8272\u6216 Harness\uFF0C\u5F53\u524D\u89D2\u8272 ", open: "\uFF08", close: "\uFF09" }
];
function readWebHarness(trigger) {
  const button2 = webHarnessButton(trigger);
  if (!button2) return;
  const title = button2.getAttribute("title");
  const aria = button2.getAttribute("aria-label") ?? "";
  const format = roleAria.find(({ prefix }) => aria.startsWith(prefix));
  const avatar = button2.querySelector(":scope > [data-role-avatar]");
  if (!format) {
    if (avatar) return null;
    if (title === null) return;
    return title && aria.includes(title) ? { button: button2, title, caption: title } : null;
  }
  const separator = " \xB7 ";
  for (let i = title?.indexOf(separator) ?? -1; title && i !== -1; i = title.indexOf(separator, i + 1)) {
    const role = title.slice(0, i);
    const caption = title.slice(i + separator.length);
    if (!role.trim() || !caption.trim() || aria !== format.prefix + role + format.open + caption + format.close) continue;
    const name = avatar?.nextElementSibling;
    return { button: button2, title, caption, role, ...name?.matches("span") && name.textContent === role && { roleName: name } };
  }
  return null;
}
function closedTiers(catalog, model, label, codex, siblings = []) {
  const ambiguous = catalog?.ambiguous.has(model);
  const options = catalog?.tiers.get(model);
  if (options?.length === 0) return;
  const current = options?.find((option) => option.nativeLabel === label);
  if (!ambiguous && current && options) return normalizeTiers(options, current.id);
  const ultra = !ambiguous && !options && codex && (label === "Ultra" || label === "\u6781\u81F4");
  if (ultra) return { stops: [], currentIndex: -1, extreme: true, triggerLabel: "ultra", currentId: "ultra" };
  const estimate = estimateLevel(label, siblings);
  return { stops: [], currentIndex: -1, extreme: false, triggerLabel: label, ...estimate !== void 0 && { estimate } };
}

// src/adapters/web-dsh.ts
var english = /* @__PURE__ */ new Map([
  ["None", "none"],
  ["Off", "off"],
  ["Auto", "auto"],
  ["Minimal", "minimal"],
  ["Low", "low"],
  ["Medium", "medium"],
  ["High", "high"],
  ["Extra High", "xhigh"],
  ["Max", "max"],
  ["Ultra", "ultra"],
  ["Ultracode", "ultracode"]
]);
var chineseCodex = /* @__PURE__ */ new Map([
  ["\u65E0", "none"],
  ["\u6700\u4F4E", "minimal"],
  ["\u4F4E", "low"],
  ["\u4E2D", "medium"],
  ["\u9AD8", "high"],
  ["\u8D85\u9AD8", "xhigh"],
  ["\u6700\u5927", "max"],
  ["\u6781\u81F4", "ultra"]
]);
var harnessNames = /* @__PURE__ */ new Map([
  ["codex", "Codex"],
  ["pi", "Pi"],
  ["claude-code", "Claude Code"],
  ["copilot", "GitHub Copilot"],
  ["antigravity", "Antigravity CLI"]
]);
function knownTierId(harness, label, index, locale) {
  if (harness && harnessNames.has(harness) && harness !== "codex" && index === 0 && label === "Default") return "provider-default";
  if (harness === "copilot") return /^[A-Za-z0-9._~-]+$/.test(label) ? label : void 0;
  if (harness === "antigravity") {
    return ["Low", "Medium", "High", "XHigh"].includes(label) ? label.toLowerCase() : void 0;
  }
  const id = english.get(label);
  if (harness === "codex") {
    if (locale === "zh") return chineseCodex.get(label);
    return locale === "en" && id && !["off", "auto", "ultracode"].includes(id) ? id : void 0;
  }
  if (harness === "claude-code") return id && !["none", "minimal", "ultra"].includes(id) ? id : void 0;
  if (harness === "pi") return id && !["none", "auto", "ultra", "ultracode"].includes(id) ? id : void 0;
  return void 0;
}
function harnessId(control, session) {
  if (control === null) return null;
  if (control?.role) {
    const matches = [...harnessNames].filter(([, name]) => name === control.caption);
    return matches.length === 1 ? matches[0][0] : void 0;
  }
  const ids = /* @__PURE__ */ new Set();
  for (const row of sessionRows(session)) {
    for (const icon of row.querySelectorAll("[data-harness-id]")) {
      if (icon.closest("[data-row-key]") === row) ids.add(icon.getAttribute("data-harness-id"));
    }
  }
  if (control) {
    const { caption: name, button: button2 } = control;
    const src = button2.querySelector(":scope > img")?.getAttribute("src");
    if (src?.startsWith("/harness-icons/")) {
      const encoded = /^\/harness-icons\/(?:peer\/[^/?#]+\/)?([^/?#]+)(?:\?|$)/.exec(src)?.[1];
      if (!encoded) return null;
      try {
        ids.add(decodeURIComponent(encoded));
      } catch {
        return null;
      }
    }
    for (const id of ids) if (harnessNames.has(id) && name !== harnessNames.get(id) && name !== id && (harnessNames.has(name) || Array.from(harnessNames.values()).includes(name))) return null;
  }
  return ids.size > 1 ? null : [...ids][0];
}
var listIndicator = '[aria-hidden="true"]:empty:not([role]):not([tabindex])';
function readRows(parent, harness, locale, captionUltra) {
  const rows = [];
  const labels = /* @__PURE__ */ new Set();
  const keys = /* @__PURE__ */ new Set(), aliases = /* @__PURE__ */ new Set();
  let current;
  for (const button2 of nativeChildren(parent)) {
    if (button2.matches(listIndicator)) continue;
    if (!(button2 instanceof HTMLButtonElement) || !button2.matches('[role="menuitemradio"]')) return;
    const nativeLabel = button2.querySelector(":scope > span:first-child > span:only-child")?.textContent;
    const visibleLabel = nativeLabel?.normalize("NFC").trim().replace(/\s+/g, " ");
    if (!nativeLabel || !visibleLabel || labels.has(visibleLabel)) return;
    labels.add(visibleLabel);
    const shownUltra = captionUltra && (nativeLabel === "Ultra" || nativeLabel === "\u6781\u81F4");
    const id = knownTierId(harness, nativeLabel, rows.length, locale) ?? (shownUltra ? "ultra" : "native-label:" + nativeLabel);
    if (keys.has(id)) aliases.add(id);
    keys.add(id);
    const option = { id, nativeLabel, ...(button2.disabled || button2.getAttribute("aria-disabled") === "true") && { disabled: true } };
    const checked = button2.getAttribute("aria-checked");
    if (checked === "true" && !current) current = option;
    else if (checked !== "false") return;
    rows.push({ button: button2, option });
  }
  if (!rows.length) return;
  const options = rows.map((row) => row.option);
  for (const option of options) if (aliases.has(option.id)) option.id = "native-label:" + option.nativeLabel;
  const automatic = options.filter((option) => isAutoId(option.id));
  if (automatic.length > 1) {
    const auto = automatic.find((option) => option.id === "auto");
    for (const option of automatic) if (option !== auto) option.id = "native-label:" + option.nativeLabel;
  }
  const targets = new Map(rows.map((row) => [row.option.id, row.button]));
  if (targets.size === rows.length) return { options, targets, current };
}
function styleModelPanel(group, portalId, cache, marks) {
  const listId = portalId.slice(0, -5) + "-models";
  const list = document.getElementById(listId);
  if (!list || list.parentElement !== group || list.getAttribute("role") !== "menu") return false;
  const search = group.querySelector('input[role="searchbox"]');
  if (search && search.getAttribute("aria-controls") !== listId) return false;
  marks.push([group, "card"]);
  if (search) marks.push([search, "search"]);
  const titles = [];
  for (const row of nativeChildren(list)) {
    if (row.matches(listIndicator)) continue;
    const model = row.querySelector(':scope > button[role="menuitemradio"][title]');
    if (!row.matches('[role="none"]') || !model) return false;
    titles.push(model.getAttribute("title"));
    marks.push([model, "row"]);
  }
  if (!search?.value) {
    const signature = JSON.stringify(titles.sort());
    if (cache.models !== void 0 && cache.models !== signature) {
      for (const known of [...cache.tiers.keys()]) if (!titles.includes(known)) cache.tiers.delete(known);
    }
    cache.models = signature;
    cache.ambiguous = new Set(titles.filter((title, i) => i > 0 && title === titles[i - 1]));
  }
  return true;
}
function createWebProbe(store) {
  const catalogs = createCatalogMemory(store);
  const views = /* @__PURE__ */ new WeakMap();
  return (warn) => {
    const result = [];
    let read = false;
    for (const card of document.querySelectorAll("[data-composer-card]")) {
      if (card.closest(editorSelector)) continue;
      const candidates = Array.from(card.querySelectorAll(
        'button[aria-haspopup="menu"][aria-expanded][aria-busy][title]'
      )).filter((b) => !b.closest(editorSelector) && isWebModelButton(b) && b.closest("[data-composer-card]") === card);
      const trigger = candidates[0];
      const sessionNode = card.closest("[data-conversation-session]");
      const session = sessionNode?.getAttribute("data-conversation-session");
      if (candidates.length !== 1 || !trigger || !sessionNode || !session) {
        views.delete(card);
        if (candidates.length > 1) warn();
        continue;
      }
      const opened = trigger.getAttribute("aria-expanded") === "true";
      const warnIfOpen = () => {
        if (opened) warn();
      };
      const resolveHarness = (control2) => {
        const live = harnessId(control2, session);
        if (live !== void 0 || control2?.role) return live;
        const known = views.get(card);
        return known?.session === session && known.caption === control2?.caption ? known.harness : void 0;
      };
      const control = readWebHarness(trigger);
      const harness = resolveHarness(control);
      if (harness === null) {
        warnIfOpen();
        continue;
      }
      const parts = nativeChildren(trigger);
      const [icon, name] = parts;
      const tail = parts.at(-1);
      const effort = parts.length === 4 ? parts[2] : void 0;
      const model = name?.textContent;
      const activeLabel = effort?.textContent;
      if (!icon?.matches("svg") || !name?.matches("span") || !model?.trim() || !tail?.matches("svg") || parts.length !== 3 && (parts.length !== 4 || !effort?.matches("span")) || trigger.title !== (activeLabel ? model + " \xB7 " + activeLabel : model)) {
        warnIfOpen();
        continue;
      }
      const triggerLabel = trigger.getAttribute("aria-label");
      const zh = triggerLabel.startsWith("\u9009\u62E9\u6A21\u578B\uFF0C\u5F53\u524D ");
      const locale = zh ? "zh" : triggerLabel.startsWith("Select model, current ") ? "en" : "other";
      const aria = zh ? "\u9009\u62E9\u6A21\u578B\uFF0C\u5F53\u524D " + model : "Select model, current " + model;
      if (locale !== "other" && triggerLabel !== aria + (activeLabel ? (zh ? "\uFF0C\u63A8\u7406\u7B49\u7EA7 " : ", reasoning effort ") + activeLabel : "")) {
        warnIfOpen();
        continue;
      }
      const scope = catalogScope(session, document.documentElement.lang, locale);
      const caption = control?.caption;
      const source = catalogSource(scope, harness, caption);
      if (harness && caption) catalogs.observeIdentity(source, scope, harness, caption);
      let view = views.get(card);
      if (view?.source !== source || view.session !== session) {
        view = { session, source, ...harness && { harness }, ...caption && { caption } };
        views.set(card, view);
      }
      let refreshing = false;
      const fail = () => {
        delete view.portal;
        if (!refreshing) warnIfOpen();
      };
      const remembered = harness ? void 0 : catalogs.byCaption(scope, caption);
      let cache = remembered?.catalog ?? catalogs.read(source);
      const marks = [[icon, "icon"], [tail, "tail"], [name, "name"]];
      if (effort) marks.push([effort, "hidden"]);
      const base = {
        // The open slider belongs to this model on this Host. Identity evidence may change while it is open.
        trigger,
        chipParent: trigger,
        modelKey: JSON.stringify([scope, model]),
        modelLabel: model,
        marks,
        ...control?.roleName && { webRoleName: control.roleName },
        busy: trigger.disabled || trigger.getAttribute("aria-busy") === "true"
      };
      if (!opened) {
        delete view.portal;
        if (!trigger.hasAttribute("aria-controls") && activeLabel) {
          const displayHarness = harness ?? remembered?.harness ?? caption;
          const codex = remembered !== null && (displayHarness === "codex" || !harness && displayHarness === "Codex");
          const tiers = closedTiers(
            catalogs.closedCatalog(source, scope, harness, caption, model),
            model,
            activeLabel,
            codex,
            catalogs.ladders(source, scope, harness, caption)
          );
          if (tiers) result.push({ ...base, tiers, selectTier() {
          } });
        }
        continue;
      }
      read = true;
      const portalId = trigger.getAttribute("aria-controls");
      const portal = portalId && document.getElementById(portalId);
      if (!portal || !portalId.endsWith("-menu") || portal.parentElement !== document.body || !portal.getAttribute("aria-label") || locale !== "other" && portal.getAttribute("aria-label") !== (zh ? "\u6A21\u578B\u4E0E\u63A8\u7406\u7B49\u7EA7" : "Model and reasoning effort")) {
        fail();
        continue;
      }
      refreshing = portal.getAttribute("aria-busy") === "true" && trigger.getAttribute("aria-busy") !== "true";
      if (refreshing) {
        delete view.portal;
        cache = { ambiguous: new Set(cache.ambiguous), tiers: /* @__PURE__ */ new Map() };
      }
      view.portal = portal;
      if (!refreshing && (harness || caption)) {
        catalogs.remember(source, { scope, catalog: cache, ...harness && { harness }, ...caption && { caption } });
      }
      const panels = nativeChildren(portal);
      const thinking = panels.at(-1);
      const group = panels.length === 2 ? panels[0] : void 0;
      if (panels.length > 2 || !thinking?.matches('[role="menu"]') || !thinking.getAttribute("aria-label") || locale !== "other" && thinking.getAttribute("aria-label") !== (zh ? "\u601D\u8003\u5F3A\u5EA6" : "Thinking")) {
        fail();
        continue;
      }
      const sections = nativeChildren(thinking);
      if (thinking.getAttribute("data-menu-material") === "translucent" && sections[0]?.matches('div[aria-hidden="true"]:empty:not([role]):not([tabindex])')) sections.shift();
      const [heading, optionsParent, modelWrap, ...extras] = sections;
      const opener = modelWrap?.querySelector(':scope > button[role="menuitem"][aria-expanded]');
      if (!heading || heading.textContent !== thinking.getAttribute("aria-label") || !(optionsParent instanceof HTMLElement) || !opener || opener.firstElementChild?.textContent !== model || extras.length || opener.getAttribute("aria-expanded") === "true" !== !!group) {
        fail();
        continue;
      }
      if (group && (!group.matches('[role="group"]') || opener.getAttribute("aria-controls") !== portalId.slice(0, -5) + "-models" || !styleModelPanel(group, portalId, cache, marks))) {
        fail();
        continue;
      }
      const emptyMessage = zh ? "\u5F53\u524D\u6A21\u578B\u672A\u63D0\u4F9B\u63A8\u7406\u7B49\u7EA7\u3002" : "This model provides no reasoning effort levels.";
      const children = nativeChildren(optionsParent).filter((child) => !child.matches(listIndicator));
      const only = children[0];
      if (children.length === 1 && only?.matches("div:not([role])") && !only.childElementCount && (locale === "other" || only.textContent === emptyMessage)) {
        cache.tiers.delete(model);
        cache.tiers.set(model, []);
        continue;
      }
      const mappedHarness = harness === "antigravity" && session.startsWith("web-remote:") ? void 0 : harness;
      const captionUltra = harness === void 0 && caption === "Codex";
      const rows = readRows(optionsParent, mappedHarness, locale, captionUltra);
      if (cache.ambiguous.has(model)) {
        cache.tiers.delete(model);
        warn();
        continue;
      }
      if (!rows || activeLabel && rows.current?.nativeLabel !== activeLabel) {
        fail();
        continue;
      }
      const catalogOptions = rows.options.map(({ id, nativeLabel }) => ({ id, nativeLabel }));
      cache.tiers.delete(model);
      cache.tiers.set(model, catalogOptions);
      marks.push([thinking, "card"], [heading, "hidden"], [opener, "row"]);
      for (const button2 of rows.targets.values()) marks.push([button2, "hidden"]);
      let submitted = false;
      result.push({
        ...base,
        busy: refreshing || base.busy,
        marks,
        tiers: normalizeTiers(rows.options, rows.current?.id),
        sliderParent: optionsParent,
        webPortal: portal,
        ...!group && { focusFrom: [trigger, opener] },
        selectTier(id) {
          const freshControl = readWebHarness(trigger);
          if (refreshing || submitted || !rows.targets.has(id) || trigger.disabled || trigger.getAttribute("aria-disabled") === "true" || trigger.getAttribute("aria-label") !== triggerLabel || trigger.closest("[data-composer-card]") !== card || trigger.closest("[data-conversation-session]") !== sessionNode || sessionNode.getAttribute("data-conversation-session") !== session || resolveHarness(freshControl) !== harness || freshControl?.title !== control?.title || freshControl?.caption !== caption || trigger.getAttribute("aria-expanded") !== "true" || trigger.getAttribute("aria-controls") !== portalId || portal.parentElement !== document.body || document.getElementById(portalId) !== portal || optionsParent.parentElement !== thinking || thinking.parentElement !== portal || opener.firstElementChild?.textContent !== model || trigger.getAttribute("aria-busy") !== "false" || portal.getAttribute("aria-busy") !== "false") return;
          const fresh = readRows(optionsParent, mappedHarness, locale, captionUltra);
          const button2 = fresh?.targets.get(id);
          if (!fresh || fresh.current?.nativeLabel !== rows.current?.nativeLabel || !button2 || fresh.options.find((option) => option.id === id)?.nativeLabel !== rows.options.find((option) => option.id === id)?.nativeLabel || button2.disabled || button2.getAttribute("aria-disabled") === "true" || button2.getAttribute("aria-checked") !== "false") return;
          submitted = true;
          button2.click();
          return true;
        }
      });
    }
    catalogs.persist(read);
    return result;
  };
}

// src/core/i18n.ts
function resolveLocale() {
  const lang = document.documentElement.lang || navigator.language;
  return /^zh/i.test(lang) ? "zh-CN" : "en";
}
var copy = /* @__PURE__ */ new Map([
  ["none", ["\u65E0", "None", "\u4E0D\u542F\u7528\u63A8\u7406\uFF0C\u76F4\u63A5\u4F5C\u7B54\u3002", "No reasoning; answers directly."]],
  ["off", ["\u5173", "Off", "\u5173\u95ED\u601D\u8003\uFF0C\u76F4\u63A5\u4F5C\u7B54\u3002", "Thinking off; answers directly."]],
  ["minimal", ["\u6700\u4F4E", "Minimal", "\u6781\u5C11\u601D\u8003\uFF0C\u54CD\u5E94\u6700\u5FEB\u3002", "Minimal thinking for the fastest replies."]],
  ["low", ["\u4F4E", "Low", "\u5FEB\u901F\u54CD\u5E94\uFF0C\u9002\u5408\u8F7B\u91CF\u4EFB\u52A1\u3002", "Fast replies for light tasks."]],
  ["medium", ["\u4E2D", "Medium", "\u901F\u5EA6\u4E0E\u601D\u8003\u6DF1\u5EA6\u7684\u5E73\u8861\u9009\u62E9\u3002", "A balance of speed and depth."]],
  ["high", ["\u9AD8", "High", "\u591A\u6B65\u62C6\u89E3\uFF0C\u9002\u5408\u590D\u6742\u5DE5\u7A0B\u95EE\u9898\u3002", "Breaks work into steps; suits complex engineering problems."]],
  ["xhigh", ["\u6781\u9AD8", "XHigh", "\u6DF1\u5EA6\u63A8\u6F14\uFF0C\u54CD\u5E94\u8017\u65F6\u7565\u589E\u3002", "Deeper reasoning; replies take a little longer."]],
  ["max", ["Max", "Max", "\u66F4\u6DF1\u601D\u8003\uFF0C\u8017\u65F6\u4E0E\u989D\u5EA6\u6D88\u8017\u66F4\u9AD8\u3002", "Deeper thinking; more time and usage."]],
  ["ultra", ["Ultra", "Ultra", "\u6700\u9AD8\u5F3A\u5EA6\u63A8\u7406\uFF0C\u8017\u65F6\u4E0E\u989D\u5EA6\u6D88\u8017\u663E\u8457\u589E\u52A0\u3002", "Maximum reasoning; time and usage rise sharply."]],
  ["ultracode", ["Ultracode", "Ultracode", "\u9762\u5411\u5927\u578B\u7F16\u7801\u4EFB\u52A1\u7684\u6700\u9AD8\u5F3A\u5EA6\uFF0C\u8017\u65F6\u4E0E\u989D\u5EA6\u6D88\u8017\u663E\u8457\u589E\u52A0\u3002", "Maximum effort for large coding tasks; time and usage rise sharply."]],
  ["auto", ["\u81EA\u52A8", "Auto", "\u7531\u6A21\u578B\u6309\u4EFB\u52A1\u81EA\u884C\u51B3\u5B9A\u601D\u8003\u6DF1\u5EA6\u3002", "The model decides how deeply to think."]],
  ["enabled", ["\u5F00", "On", "\u5F00\u542F\u601D\u8003\u3002", "Thinking on."]]
]);
function lookup(id) {
  return copy.get(isAutoId(id) ? "auto" : id);
}
function shortLabel(option, locale) {
  return lookup(option.id)?.[locale === "zh-CN" ? 0 : 1] ?? option.nativeLabel;
}
function badgeLabel(id, option, hostCaption) {
  const caption = hostCaption ?? (option && !lookup(option.id) ? option.nativeLabel : id?.toLowerCase() ?? "");
  return caption.charAt(0).toUpperCase() + caption.slice(1);
}
function description(option, locale) {
  const word = lookup(option.id) ? void 0 : strengthWord(option.nativeLabel);
  return (lookup(option.id) ?? (word === void 0 ? void 0 : copy.get(word)))?.[locale === "zh-CN" ? 2 : 3] ?? "";
}

// src/core/model-name.ts
var vendor = /^(?:claude|gpt|gemini|deepseek|grok|kimi|glm|minimax)[-_ ]+(.+)$/iu;
var claudeCloudPrefix = /^(?:[a-z0-9-]+\.)?anthropic\.(?=claude(?:[-_ ]|$))/iu;
var claudeNew = /^claude[-_ ]+(opus|sonnet|haiku|fable)(?:[-_ ]+(\d{1,3}(?:[-.]\d{1,3})*))?$/iu;
var claudeOld = /^claude[-_ ]+(\d{1,3}(?:[-.]\d{1,3})*)[-_ ]+(opus|sonnet|haiku|fable)$/iu;
var claudeBare = /^(opus|sonnet|haiku|fable)[-_ ]+(\d{1,3}(?:[-.]\d{1,3})*)$/iu;
var gptModel = /^gpt[-_ ]+(\d+(?:\.\d+)?[a-z]?)(?:[-_ ]+([a-z0-9.]+(?:[-_ ]+[a-z0-9.]+)*))?$/iu;
var glmModel = /^glm[-_ ]+(\d+(?:\.\d+)?)(?:[-_ ]+([a-z0-9.]+(?:[-_ ]+[a-z0-9.]+)*))?$/iu;
var namedVendor = /^(gemini|deepseek|grok|kimi)[-_ ]+([a-z0-9.]+(?:[-_ ]+[a-z0-9.]+)*)$/iu;
var vendorCasing = {
  gemini: "Gemini",
  deepseek: "DeepSeek",
  grok: "Grok",
  kimi: "Kimi"
};
function titleWord(word) {
  return word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : "";
}
function titleWords(text) {
  return text.split(/[-_ ]+/u).filter(Boolean).map(titleWord).join(" ");
}
function extractVariants(input) {
  let base = input;
  const suffixes = [];
  for (; ; ) {
    let match;
    if (match = /(?:\s*~fast|\s*\(\s*fast\s*\))$/iu.exec(base)) {
      suffixes.unshift("(Fast)");
      base = base.slice(0, match.index);
    } else if (match = /\s*(?:\[\s*(\d+[km])\s*\]|\(\s*(\d+[km])\s*\))$/iu.exec(base)) {
      const tag = (match[1] ?? match[2]).toUpperCase();
      suffixes.unshift(`(${tag})`);
      base = base.slice(0, match.index);
    } else if (match = /\s*(\([^()]+\))$/u.exec(base)) {
      suffixes.unshift(match[1]);
      base = base.slice(0, match.index);
    } else {
      break;
    }
  }
  return { base: base.trim(), suffixes };
}
function canonicalClaude(base) {
  const stripped = base.replace(claudeCloudPrefix, "");
  const hadCloud = stripped !== base;
  if (!hadCloud && !/^(?:claude|opus|sonnet|haiku|fable)[-_ ]/iu.test(stripped)) return;
  const cleaned = stripped.replace(/-v\d+:\d+$/iu, "").replace(/(?:@|[-_ ]+)\d{8}$/u, "");
  let match = claudeNew.exec(cleaned);
  if (match) {
    const series = titleWord(match[1]);
    return match[2] ? `${series} ${match[2].replace(/-/g, ".")}` : series;
  }
  match = claudeOld.exec(cleaned);
  if (match) return `${titleWord(match[2])} ${match[1].replace(/-/g, ".")}`;
  if (!hadCloud && (match = claudeBare.exec(cleaned))) {
    return `${titleWord(match[1])} ${match[2].replace(/-/g, ".")}`;
  }
}
function canonicalModelName(name) {
  const model = name.slice(name.lastIndexOf("/") + 1).trim() || name.trim();
  if (!model) return "";
  const { base, suffixes } = extractVariants(model);
  let canonical = canonicalClaude(base);
  if (!canonical) {
    let match = gptModel.exec(base);
    if (match) {
      const version = match[1].toLowerCase();
      canonical = match[2] ? `GPT-${version} ${titleWords(match[2])}` : `GPT-${version}`;
    } else if (match = glmModel.exec(base)) {
      canonical = match[2] ? `GLM-${match[1]} ${titleWords(match[2])}` : `GLM-${match[1]}`;
    } else if (match = namedVendor.exec(base)) {
      canonical = `${vendorCasing[match[1].toLowerCase()]} ${titleWords(match[2])}`;
    }
  }
  if (!canonical) return model;
  return suffixes.length ? `${canonical} ${suffixes.join(" ")}` : canonical;
}
function specificModelName(name) {
  const canonical = canonicalModelName(name);
  const rest = vendor.exec(canonical)?.[1];
  const core = rest?.replace(/\([^)]*\)/gu, "");
  return rest && core && /\p{L}/u.test(core) ? rest : canonical;
}

// src/core/trigger-badge.ts
function applyTierTone(el, model, id, index) {
  let tone = "unknown";
  let level = 0;
  const extreme = model.triggerLabel ? model.extreme : index >= 0 && id !== void 0 && isExtremeId(id);
  if (model.triggerLabel) {
    const word = strengthWord(model.triggerLabel);
    if (extreme) {
      tone = "tier";
      level = 1;
    } else if (model.estimate === void 0) {
      tone = "unranked";
      level = 0.5;
    } else if (word === "off" || word === "none") tone = "off";
    else {
      tone = "tier";
      level = model.estimate;
    }
  } else if (model.autoOption && id === model.autoOption.id) tone = "auto";
  else if (index >= 0) {
    if (id === "off" || id === "none") tone = "off";
    else {
      tone = "tier";
      level = model.stops.length === 1 ? 0.5 : index / (model.stops.length - 1);
    }
  }
  if (el.dataset.extreme !== String(extreme)) el.dataset.extreme = String(extreme);
  if (el.dataset.tone !== tone) el.dataset.tone = tone;
  if (el.style.getPropertyValue("--mtp-tier-level") !== String(level)) el.style.setProperty("--mtp-tier-level", String(level));
}
function createTriggerBadge(initial) {
  const signal = document.createElement("span");
  signal.className = "mtp-signal";
  signal.setAttribute("aria-hidden", "true");
  const bars = Array.from({ length: 4 }, () => document.createElement("i"));
  signal.append(...bars);
  const badge = document.createElement("span");
  badge.className = "mtp-trigger-badge";
  const name = document.createElement("span");
  name.className = "mtp-model-name";
  name.setAttribute("aria-hidden", "true");
  name.hidden = true;
  const shortName = document.createElement("span");
  shortName.className = "mtp-model-name-short";
  shortName.setAttribute("aria-hidden", "true");
  shortName.hidden = true;
  const group = document.createElement("span");
  group.className = "mtp-trigger-group";
  group.append(name, shortName, badge);
  let renderedBars = -1;
  function syncGroupHidden() {
    const empty = name.hidden && shortName.hidden && badge.hidden;
    if (group.hidden !== empty) group.hidden = empty;
  }
  function setModelName(label) {
    const full = label ? canonicalModelName(label) : "";
    const short = label ? specificModelName(label) : "";
    if (name.textContent !== full) name.textContent = full;
    if (name.hidden !== !full) name.hidden = !full;
    if (shortName.textContent !== short) shortName.textContent = short;
    if (shortName.hidden !== !short) shortName.hidden = !short;
    syncGroupHidden();
  }
  function update(model, previewId = model.currentId) {
    const index = previewId === model.currentId ? model.currentIndex : model.stops.findIndex((option) => option.id === previewId);
    applyTierTone(signal, model, previewId, index);
    applyTierTone(badge, model, model.currentId, model.currentIndex);
    const count = signalBars(model, index);
    const hideSignal = count === 0 && !model.triggerLabel;
    if (signal.hidden !== hideSignal) signal.hidden = hideSignal;
    if (count !== renderedBars) {
      bars.forEach((bar, i) => {
        bar.dataset.lit = String(i < count);
      });
      renderedBars = count;
    }
    const confirmed = model.stops[model.currentIndex] ?? (model.autoOption?.id === model.currentId ? model.autoOption : void 0);
    const caption = badgeLabel(model.currentId, confirmed, model.triggerLabel);
    const hidden = !model.triggerLabel && (!caption || model.stops.length === 0 && !model.autoOption);
    if (badge.hidden !== hidden) badge.hidden = hidden;
    const pill = badge.dataset.tone === "tier" || badge.dataset.tone === "auto";
    const label = hidden ? "" : model.triggerLabel || pill ? caption : `\xB7 ${caption}`;
    if (badge.textContent !== label) badge.textContent = label;
    syncGroupHidden();
  }
  update(initial);
  return { signal, badge, name, shortName, group, update, setModelName, destroy() {
    signal.remove();
    group.remove();
    badge.remove();
  } };
}

// src/core/drag-wave.ts
var ns = "http://www.w3.org/2000/svg";
var wavelength = 144;
var nextClip = 0;
function createDragWave(fill, signal) {
  const material = document.createElement("span");
  material.className = "mtp-drag-material";
  material.setAttribute("aria-hidden", "true");
  material.style.opacity = "var(--mtp-drag-blend, 0)";
  const spectrum = document.createElement("span");
  spectrum.className = "mtp-spectrum";
  material.append(spectrum);
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
  const defs = document.createElementNS(ns, "defs");
  const clip = document.createElementNS(ns, "clipPath");
  clip.id = "mtp-drag-" + ++nextClip;
  clip.setAttribute("clipPathUnits", "userSpaceOnUse");
  const path = document.createElementNS(ns, "path");
  clip.append(path);
  defs.append(clip);
  svg.append(defs);
  fill.append(material, svg);
  fill.style.setProperty("--mtp-drag-clip", `url(#${clip.id})`);
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let edges = [];
  let lastX;
  let inset = 0, width = 0, phase = 0, lead = 0;
  let drawnWidth = -1, drawnPhase = NaN;
  let inputTime = 0, paintTime = 0, blend = 0;
  let frame;
  let snap;
  function rest() {
    if (frame !== void 0) cancelAnimationFrame(frame);
    frame = void 0;
    snap?.disconnect();
    snap = void 0;
    delete fill.dataset.waveDrag;
    fill.style.removeProperty("--mtp-drag-blend");
    blend = 0;
    lead = 0;
  }
  function cancel() {
    lastX = void 0;
    rest();
  }
  signal.addEventListener("abort", cancel, { once: true });
  reduced?.addEventListener("change", cancel, { signal });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancel();
  }, { signal });
  function outline(phasePx) {
    if (width === drawnWidth && phasePx === drawnPhase) return;
    drawnWidth = width;
    drawnPhase = phasePx;
    const upper = [], lower = [];
    for (let i = 0; i < edges.length; i += 2) {
      const x = width * i / (edges.length - 2);
      const top = edges[i], bottom = edges[i + 1];
      const room = Math.min(3.5, top - 0.25, 27.75 - bottom);
      const dy = room * Math.sin((x - phasePx) * 2 * Math.PI / wavelength);
      const horizontal = x.toFixed(2) + " ";
      upper.push(horizontal + (top + dy).toFixed(2));
      lower.push(horizontal + (bottom + dy).toFixed(2));
    }
    path.setAttribute("d", "M" + upper.join(" ") + "L" + lower.reverse().join(" ") + "Z");
  }
  function paint(now) {
    frame = void 0;
    if (!fill.isConnected || document.hidden || reduced?.matches) {
      cancel();
      return;
    }
    const age = Math.max(0, now - inputTime);
    const dt = Math.max(0, now - paintTime);
    paintTime = now;
    const moving = lastX !== void 0 && age < 90;
    blend = moving ? Math.min(1, blend + dt / 70) : Math.max(0, blend - dt / 165);
    if (!moving && blend === 0) {
      rest();
      return;
    }
    const pause = Math.max(0, age - 65);
    outline(phase + lead * Math.exp(-pause / 85) + pause * wavelength / 2800);
    if (!fill.hasAttribute("data-wave-drag")) fill.dataset.waveDrag = "";
    const opacity = blend.toFixed(3);
    if (fill.style.getPropertyValue("--mtp-drag-blend") !== opacity) fill.style.setProperty("--mtp-drag-blend", opacity);
    frame = requestAnimationFrame(paint);
  }
  function begin(x, rail) {
    if (signal.aborted || reduced?.matches || document.hidden) return;
    if (!edges.length) {
      const raw = getComputedStyle(fill).getPropertyValue("--mtp-wave-columns").trim();
      const values = raw.split(/\s+/).map(Number);
      if (values.length < 4 || values.length % 2 || !values.every(Number.isFinite)) return;
      edges = values;
    }
    snap?.disconnect();
    snap = void 0;
    inset = Math.max(0, rail.left - fill.getBoundingClientRect().left);
    lastX = x;
    inputTime = performance.now();
  }
  function move(x) {
    if (lastX === void 0 || x === lastX) return;
    const dx = x - lastX;
    const now = performance.now();
    if (frame === void 0) {
      phase = now * wavelength / 2800;
      paintTime = now;
      frame = requestAnimationFrame(paint);
    }
    const memory = Math.sign(lead) === Math.sign(dx) ? Math.exp(-(now - inputTime) / 90) : 0;
    lead = Math.min(11, Math.max(-11, lead * memory + dx * 0.18));
    phase += dx * 0.8;
    width = inset + x;
    lastX = x;
    inputTime = now;
  }
  function end() {
    lastX = void 0;
    if (frame === void 0 || snap || typeof ResizeObserver === "undefined") return;
    snap = new ResizeObserver((entries) => {
      if (entries[0]) width = entries[0].contentRect.width;
    });
    snap.observe(fill);
  }
  return { begin, move, end, cancel };
}

// src/core/slider.ts
function element(tag, part) {
  const el = document.createElement(tag);
  el.className = `mtp-${part}`;
  return el;
}
function button(part) {
  const el = element("button", part);
  el.type = "button";
  return el;
}
function sameOptions(a, b) {
  return a.autoOption?.id === b.autoOption?.id && a.autoOption?.nativeLabel === b.autoOption?.nativeLabel && a.stops.length === b.stops.length && a.stops.every((option, index) => option.id === b.stops[index]?.id && option.nativeLabel === b.stops[index]?.nativeLabel);
}
function detentPosition(fraction, width, stops) {
  const interval = width / (stops - 1);
  const center = Math.round(fraction * (stops - 1)) / (stops - 1);
  const distance = (fraction - center) * width;
  const radius = Math.min(12, interval * 0.28);
  const hold = Math.min(3.5, radius * 0.38);
  if (Math.abs(distance) >= radius) return fraction;
  if (Math.abs(distance) <= hold) return center;
  const t = (Math.abs(distance) - hold) / (radius - hold);
  return center + (fraction - center) * t * t * (3 - 2 * t);
}
function createTierSlider(options) {
  const locale = options.locale ?? resolveLocale();
  const zh = locale === "zh-CN";
  const el = element("div", "slider");
  const header = element("div", "header");
  const title = element("span", "title");
  title.textContent = zh ? "\u601D\u8003\u5F3A\u5EA6" : "Thinking effort";
  const badge = element("span", "tier-badge");
  header.append(title, badge);
  const auto = button("auto");
  auto.textContent = zh ? "\u81EA\u52A8" : "Auto";
  const single = button("static");
  const track = element("div", "track");
  track.tabIndex = 0;
  track.setAttribute("role", "slider");
  track.setAttribute("aria-label", title.textContent);
  track.setAttribute("aria-valuemin", "0");
  const rail = element("div", "rail");
  const fill = element("div", "fill");
  fill.append(element("span", "spectrum"));
  const thumb = element("div", "thumb");
  thumb.setAttribute("aria-hidden", "true");
  thumb.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
  rail.append(fill, thumb);
  track.append(rail);
  const details = element("div", "description");
  const copyArea = element("div", "copy-area");
  const copySize = element("div", "copy-size");
  copySize.setAttribute("aria-hidden", "true");
  copyArea.append(copySize, details);
  const listeners = new AbortController();
  const { signal } = listeners;
  const dragWave = createDragWave(fill, signal);
  let model = options.model;
  let disabled = options.disabled ?? false;
  let previewId = model.currentId;
  let pointer;
  let railBounds;
  let keyTimer;
  let pendingCommit;
  let ignorePointerClick = false;
  function locked() {
    return disabled || pendingCommit !== void 0;
  }
  function invalidateRailBounds() {
    railBounds = void 0;
  }
  const resize = typeof ResizeObserver === "undefined" ? void 0 : new ResizeObserver(invalidateRailBounds);
  resize?.observe(rail);
  window.addEventListener("scroll", invalidateRailBounds, { capture: true, passive: true, signal });
  window.addEventListener("resize", invalidateRailBounds, { passive: true, signal });
  function buildStops() {
    const count = model.stops.length;
    el.hidden = !count && !model.autoOption;
    const parts = [header];
    if (model.autoOption) parts.push(auto);
    if (count === 1) {
      single.textContent = shortLabel(model.stops[0], locale);
      parts.push(single);
    } else if (count > 1) {
      track.setAttribute("aria-valuemax", String(count - 1));
      parts.push(track);
    }
    el.style.setProperty("--mtp-stops", String(count));
    const choices = model.autoOption ? [...model.stops, model.autoOption] : model.stops;
    const descriptions = new Set(choices.map((option) => description(option, locale)).filter(Boolean));
    copyArea.hidden = descriptions.size === 0;
    copySize.replaceChildren(...Array.from(descriptions, (text) => {
      const sample = document.createElement("span");
      sample.textContent = text;
      return sample;
    }));
    el.replaceChildren(...parts, copyArea);
  }
  function paint() {
    const index = model.stops.findIndex((option2) => option2.id === previewId);
    const selectedAuto = !!model.autoOption && model.autoOption.id === previewId;
    const option = selectedAuto ? model.autoOption : model.stops[index];
    const neutralText = zh ? "\u672A\u9009\u62E9\u6863\u4F4D" : "No tier selected";
    const label = option ? shortLabel(option, locale) : previewId || neutralText;
    const text = option ? description(option, locale) : "";
    badge.textContent = badgeLabel(previewId, option);
    badge.hidden = !previewId;
    details.textContent = text;
    details.hidden = !text;
    applyTierTone(el, model, previewId, index);
    el.dataset.neutral = String(index < 0);
    el.dataset.pending = String(pendingCommit !== void 0);
    auto.setAttribute("aria-pressed", String(selectedAuto));
    auto.disabled = locked() || !!model.autoOption?.disabled;
    single.setAttribute("aria-pressed", String(index === 0));
    single.disabled = locked() || index === 0 || !!model.stops[0]?.disabled;
    if (index < 0) track.removeAttribute("aria-valuenow");
    else track.setAttribute("aria-valuenow", String(index));
    track.setAttribute("aria-valuetext", text && text !== label ? `${label}${zh ? "\uFF1A" : ": "}${text}` : label);
    track.setAttribute("aria-disabled", String(locked()));
  }
  function positionThumb(fraction) {
    if (fraction === void 0) {
      const index = model.stops.findIndex((option) => option.id === previewId);
      fraction = Math.max(0, index) / Math.max(1, model.stops.length - 1);
    }
    el.style.setProperty("--mtp-progress", `${fraction * 100}%`);
  }
  function preview(id = model.currentId, fraction) {
    const changed = previewId !== id;
    previewId = id;
    positionThumb(fraction);
    if (!changed) return;
    paint();
    options.onPreview?.(id);
  }
  function showNativeValue() {
    const changed = previewId !== model.currentId;
    previewId = model.currentId;
    positionThumb();
    paint();
    if (changed) options.onPreview?.(previewId);
  }
  function clearKeyTimer() {
    clearTimeout(keyTimer);
    keyTimer = void 0;
  }
  function commit(id) {
    clearKeyTimer();
    if (locked() || id === void 0) return;
    const target = model.autoOption?.id === id ? model.autoOption : model.stops.find((option) => option.id === id);
    if (!target || target.disabled) {
      preview(model.currentId);
      return;
    }
    preview(id);
    if (id === model.currentId) return;
    function rollback() {
      clearTimeout(pendingCommit);
      pendingCommit = void 0;
      dragWave.cancel();
      showNativeValue();
    }
    const timeout = setTimeout(rollback, 2500);
    pendingCommit = timeout;
    paint();
    try {
      options.onCommit(id);
    } catch (error) {
      if (pendingCommit === timeout) rollback();
      throw error;
    }
  }
  function atPointer(event) {
    const bounds = railBounds ?? rail.getBoundingClientRect();
    if (pointer !== void 0) railBounds = bounds;
    const { left, width } = bounds;
    if (width <= 0) return;
    return Math.min(1, Math.max(0, (event.clientX - left) / width));
  }
  function nearestStop(fraction) {
    return model.stops[Math.round(fraction * (model.stops.length - 1))];
  }
  function followPointer(event) {
    const fraction = atPointer(event);
    if (fraction === void 0 || !railBounds) return;
    const x = fraction * railBounds.width;
    if (event.type === "pointerdown") dragWave.begin(x, railBounds);
    else dragWave.move(x);
    const stop = nearestStop(fraction);
    const display = stop?.disabled ? fraction : detentPosition(fraction, railBounds.width, model.stops.length);
    preview(stop?.id, display);
  }
  function release() {
    const id = pointer;
    pointer = void 0;
    railBounds = void 0;
    delete el.dataset.dragging;
    if (id !== void 0 && track.hasPointerCapture?.(id)) track.releasePointerCapture(id);
  }
  track.addEventListener("pointerdown", (event) => {
    if (locked() || pointer !== void 0 || event.button !== 0) return;
    event.preventDefault();
    track.focus({ preventScroll: true });
    clearKeyTimer();
    pointer = event.pointerId;
    ignorePointerClick = false;
    track.setPointerCapture?.(pointer);
    el.dataset.dragging = "true";
    followPointer(event);
  }, { signal });
  track.addEventListener("pointermove", (event) => {
    if (pointer !== event.pointerId) return;
    followPointer(event);
  }, { signal });
  track.addEventListener("pointerup", (event) => {
    if (pointer !== event.pointerId) return;
    const fraction = atPointer(event);
    const id = fraction === void 0 ? previewId : nearestStop(fraction)?.id;
    ignorePointerClick = true;
    if (fraction !== void 0 && railBounds) dragWave.move(fraction * railBounds.width);
    dragWave.end();
    release();
    commit(id);
  }, { signal });
  function cancelGesture() {
    if (pointer === void 0 && keyTimer === void 0) return;
    dragWave.cancel();
    if (pointer !== void 0) {
      ignorePointerClick = true;
      release();
    }
    clearKeyTimer();
    preview(model.currentId);
  }
  function cancelPointer(event) {
    if (pointer === event.pointerId) cancelGesture();
  }
  track.addEventListener("pointercancel", cancelPointer, { signal });
  track.addEventListener("lostpointercapture", cancelPointer, { signal });
  track.addEventListener("blur", cancelGesture, { signal });
  window.addEventListener("blur", cancelGesture, { signal });
  track.addEventListener("click", (event) => {
    if (!ignorePointerClick && pointer === void 0 && !locked()) {
      const fraction = atPointer(event);
      if (fraction !== void 0) commit(nearestStop(fraction)?.id);
    }
    ignorePointerClick = false;
  }, { signal });
  auto.addEventListener("click", () => commit(model.autoOption?.id), { signal });
  single.addEventListener("click", () => commit(model.stops[0]?.id), { signal });
  track.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      cancelGesture();
      return;
    }
    if (locked() || pointer !== void 0) return;
    let index = model.stops.findIndex((option) => option.id === previewId);
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        index--;
        break;
      case "ArrowRight":
      case "ArrowUp":
        index++;
        break;
      case "Home":
        index = 0;
        break;
      case "End":
        index = model.stops.length - 1;
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        event.stopPropagation();
        commit(previewId);
        return;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    index = Math.min(model.stops.length - 1, Math.max(index, 0));
    preview(model.stops[index].id);
    clearKeyTimer();
    keyTimer = setTimeout(() => commit(previewId), 400);
  }, { signal });
  function update(next, busy = disabled) {
    const changed = !sameOptions(model, next);
    const availabilityChanged = model.autoOption?.disabled !== next.autoOption?.disabled || model.stops.some((option, i) => option.disabled !== next.stops[i]?.disabled);
    if (signal.aborted || pendingCommit === void 0 && !changed && !availabilityChanged && model.currentId === next.currentId && busy === disabled) return;
    if (pendingCommit !== void 0 && !changed && busy && model.currentId === next.currentId) {
      disabled = true;
      return;
    }
    if (changed || pointer !== void 0 || next.currentId !== previewId) dragWave.cancel();
    clearTimeout(pendingCommit);
    pendingCommit = void 0;
    clearKeyTimer();
    if (pointer !== void 0) ignorePointerClick = true;
    release();
    model = next;
    disabled = busy;
    if (changed) buildStops();
    showNativeValue();
  }
  buildStops();
  showNativeValue();
  return {
    el,
    update,
    invalidateRailBounds,
    get previewId() {
      return previewId;
    },
    destroy() {
      listeners.abort();
      resize?.disconnect();
      clearTimeout(pendingCommit);
      pendingCommit = void 0;
      clearKeyTimer();
      release();
      el.remove();
    }
  };
}

// src/adapters/mutations.ts
var aControl = "[data-codexhost-model-control], [data-codexhost-agent-control]";
var bTrigger = 'button[data-composer-navigation-target="reasoning"]';
var cCard = "[data-composer-card]";
var modelPortal = '[id$="-menu"]';
var discovery = {
  A: aControl + ', [id$="-model-menu"], [id$="-model-submenu"]',
  B: bTrigger,
  C: cCard + ", " + modelPortal + ', [data-harness-id], [data-row-key^="session:"], [data-row-key^="recent:"], [data-row-key^="linked:"]'
};
var cToggle = 'button[aria-haspopup="menu"]';
var modelLabel = /^(?:Select model(?:$|, current )|选择模型(?:$|，当前 ))/;
var harnessLabel = /^(?:Select Harness(?:$|, current )|选择 Harness(?:$|，当前 )|Select Role or Harness, current Role |选择角色或 Harness，当前角色 )/;
var cardAttrs = ["aria-haspopup", "aria-label"];
var identityAttrs = ["data-harness-id", "data-row-key", "data-conversation-session", "data-sidebar-group", "role"];
var triggerAttrs = ["aria-expanded", "aria-controls"];
var anchorAttrs = {
  A: ["data-codexhost-model-control", "data-codexhost-agent-control", "id", "lang"],
  B: ["data-composer-navigation-target", "data-codex-composer-root"],
  C: ["data-composer-card", "data-conversation-session", "data-harness-id", "data-row-key", "data-sidebar-group", "id", "lang"]
};
var pickerAttrs = [
  ...triggerAttrs,
  "aria-checked",
  "aria-busy",
  "aria-disabled",
  "aria-label",
  "aria-haspopup",
  "hidden",
  "disabled",
  "role",
  "title",
  "id",
  "style",
  "popover",
  "data-state",
  "data-agent",
  "src",
  "data-catalog-signature",
  "data-thinking-option-id",
  "data-model-id",
  "data-codexhost-model-thinking",
  "data-codexhost-retry-models"
];
var scopeAttrs = { picker: pickerAttrs, trigger: triggerAttrs, identity: identityAttrs, card: cardAttrs };
function collect(surface) {
  const roots = /* @__PURE__ */ new Map();
  function add(el, kind) {
    if (el && !el.closest(editorSelector)) roots.set(el, kind);
  }
  if (surface === "A") {
    for (const control of document.querySelectorAll(aControl)) {
      if (control.closest(editorSelector)) continue;
      add(control, "picker");
      const id = control.getAttribute("data-codexhost-model-control");
      if (id) for (const suffix of ["-model-menu", "-model-submenu"]) {
        const menu = document.getElementById(id + suffix);
        if (menu?.parentElement === document.body) add(menu, "picker");
      }
    }
  } else if (surface === "B") {
    for (const el of document.querySelectorAll("[data-codex-composer-root] " + bTrigger)) add(el, "trigger");
  } else {
    for (const card of document.querySelectorAll(cCard)) {
      if (card.closest(editorSelector)) continue;
      add(card, "card");
      for (const trigger of card.querySelectorAll(cToggle)) {
        if (trigger.closest(editorSelector)) continue;
        const label = trigger.getAttribute("aria-label") ?? "";
        if (harnessLabel.test(label)) {
          add(trigger, "picker");
          continue;
        }
        if (!isWebModelButton(trigger)) continue;
        add(trigger, "picker");
        add(webHarnessButton(trigger) ?? null, "picker");
        const portal = document.getElementById(trigger.getAttribute("aria-controls") ?? "");
        if (portal?.parentElement === document.body) add(portal, "picker");
      }
      const session = card.closest("[data-conversation-session]");
      add(session, "identity");
      const id = session?.getAttribute("data-conversation-session");
      if (!id) continue;
      for (const row of sessionRows(id)) {
        add(row, "identity");
        if (row.getAttribute("data-row-key").startsWith("linked:")) add(row.closest("[data-sidebar-group]"), "identity");
        for (const icon of row.querySelectorAll("[data-harness-id]")) add(icon, "identity");
      }
    }
  }
  return roots;
}
function containsAnchor(nodes, selector) {
  for (const node of nodes) {
    if (!(node instanceof Element) || node.matches(editorSelector) || node.matches(ownSelector)) continue;
    if (node.matches(selector) || node.firstElementChild && node.querySelector(selector)) return true;
  }
  return false;
}
function mayChangeRoots(s, roots, r, el) {
  if (r.type === "childList") {
    const selector = s === "C" && el.closest(cCard) ? discovery.C + ", " + cToggle : discovery[s];
    return containsAnchor(r.addedNodes, selector) || containsAnchor(r.removedNodes, selector);
  }
  const attr = r.attributeName;
  if (!attr) return false;
  if (s === "A") return attr === "data-codexhost-model-control" || attr === "data-codexhost-agent-control" || attr === "id" && (/-model-(sub)?menu$/.test(el.id) || /-model-(sub)?menu$/.test(r.oldValue ?? ""));
  if (s === "B") return attr === "data-composer-navigation-target" || attr === "data-codex-composer-root";
  if ((attr === "aria-controls" || cardAttrs.includes(attr)) && el.matches("button") && el.closest(cCard)) {
    const label = el.getAttribute("aria-label") ?? "";
    const old = attr === "aria-label" ? r.oldValue ?? "" : "";
    return roots.has(el) || isWebModelButton(el) || harnessLabel.test(label) || modelLabel.test(old) || harnessLabel.test(old);
  }
  if (attr === "data-harness-id" || attr === "data-row-key") {
    const row = el.closest("[data-row-key]");
    if (roots.has(el) || row && roots.has(row)) return true;
    if (attr !== "data-row-key") return false;
    for (const [node, scope] of roots) if (scope === "identity" && node.hasAttribute("data-conversation-session") && isSessionRow(el, node.getAttribute("data-conversation-session"))) return true;
    return false;
  }
  if (attr === "data-sidebar-group") return roots.has(el) || !!el.querySelector('[data-row-key^="linked:"]');
  return attr === "data-composer-card" || attr === "data-conversation-session" && (roots.has(el) || !!el.querySelector(cCard)) || attr === "id" && (el.id.endsWith("-menu") || r.oldValue?.endsWith("-menu"));
}
function inScope(roots, r, target) {
  const kind = roots.get(target);
  if (r.type === "attributes") {
    if (kind === "card") return false;
    if (kind === "identity") return identityAttrs.includes(r.attributeName);
    if (kind === "trigger") return triggerAttrs.includes(r.attributeName);
  }
  for (let el = target; el; el = el.parentElement) {
    if (roots.get(el) !== "picker") continue;
    const own = target.closest(ownSelector);
    if (own) return r.type === "childList" && target.matches(".mtp-mount, .mtp-slot") && !!r.removedNodes.length;
    if (r.type === "childList") {
      for (const node of r.removedNodes) if (!(node instanceof Element) || !node.matches(editorSelector)) return true;
      for (const node of r.addedNodes) if (!(node instanceof Element) || !node.matches(ownSelector + ", " + editorSelector)) return true;
      return false;
    }
    return r.type === "characterData" || pickerAttrs.includes(r.attributeName);
  }
  return false;
}
function createPickerObserver() {
  const subscriptions = /* @__PURE__ */ new Set();
  const observer = new MutationObserver(dispatch);
  function dispatch(records) {
    let rebind = false;
    for (const sub of subscriptions) {
      const selected = [];
      let refresh = false;
      for (const r of records) {
        const el = r.target instanceof Element ? r.target : r.target.parentElement;
        if (!el || el.closest(editorSelector)) continue;
        if (inScope(sub.roots, r, el) || sub.surface !== "B" && r.target === document.documentElement && r.attributeName === "lang") selected.push(r);
        if (!refresh && !el.closest(ownSelector) && mayChangeRoots(sub.surface, sub.roots, r, el)) refresh = true;
      }
      const ready = sub.surface === "C" && selected.some((r) => r.attributeName === "aria-busy" && r.oldValue === "true" && r.target instanceof Element && r.target.parentElement === document.body && r.target.matches(modelPortal) && r.target.getAttribute("aria-busy") === "false");
      if (refresh) {
        const next = collect(sub.surface);
        if (next.size !== sub.roots.size || [...next].some(([el, kind]) => sub.roots.get(el) !== kind)) {
          const opening = sub.surface === "C" && [...next].some(([el, kind]) => kind === "picker" && el.parentElement === document.body && el.matches(modelPortal) && !sub.roots.has(el));
          sub.roots = next;
          rebind = true;
          sub.deliver(selected, opening || ready);
          continue;
        }
      }
      if (selected.length) sub.deliver(selected, ready);
    }
    if (rebind) bind();
  }
  function bind() {
    observer.disconnect();
    if (!subscriptions.size) return;
    const attrs = /* @__PURE__ */ new Set();
    for (const { surface } of subscriptions) {
      for (const name of anchorAttrs[surface]) attrs.add(name);
    }
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [...attrs],
      attributeOldValue: true
    });
    for (const { roots } of subscriptions) for (const [el, kind] of roots) {
      const picker = kind === "picker";
      observer.observe(el, {
        childList: picker,
        subtree: picker || kind === "card",
        characterData: picker,
        attributes: true,
        attributeFilter: scopeAttrs[kind],
        attributeOldValue: true
      });
    }
  }
  return (surface, deliver) => {
    dispatch(observer.takeRecords());
    const sub = { surface, deliver, roots: collect(surface) };
    subscriptions.add(sub);
    bind();
    return () => {
      subscriptions.delete(sub);
      dispatch(observer.takeRecords());
      bind();
    };
  };
}

// src/adapters/web-tier-focus.ts
function keepWebTierFocus(trigger, portal, focusSlider, mount, signal) {
  const open = () => trigger.isConnected && portal.isConnected && trigger.getAttribute("aria-expanded") === "true" && trigger.getAttribute("aria-controls") === portal.id;
  if (signal.aborted || !open() || document.activeElement !== trigger) return;
  const pending = document.createElement("span");
  pending.tabIndex = -1;
  pending.className = "mtp-pending-focus";
  pending.setAttribute("role", "group");
  pending.setAttribute("aria-label", /^zh/i.test(document.documentElement.lang) ? "\u6B63\u5728\u5E94\u7528\u6863\u4F4D" : "Applying tier");
  const remove = mount(pending);
  const handoff = (event) => {
    if (event.relatedTarget === pending) event.stopPropagation();
  };
  trigger.addEventListener("focusout", handoff);
  try {
    pending.focus({ preventScroll: true });
  } finally {
    trigger.removeEventListener("focusout", handoff);
  }
  if (document.activeElement !== pending || !open()) {
    remove();
    return;
  }
  const listeners = new AbortController();
  let frame;
  function stop() {
    if (listeners.signal.aborted) return;
    listeners.abort();
    observer.disconnect();
    signal.removeEventListener("abort", stop);
    if (frame !== void 0) cancelAnimationFrame(frame);
    remove();
  }
  function settle() {
    if (!open()) {
      stop();
      return;
    }
    if (frame !== void 0 || trigger.getAttribute("aria-busy") === "true") return;
    frame = requestAnimationFrame(() => {
      frame = void 0;
      if (!open() || document.activeElement !== pending) {
        stop();
        return;
      }
      if (trigger.getAttribute("aria-busy") === "true") return;
      if (!focusSlider()) trigger.focus({ preventScroll: true });
      stop();
    });
  }
  const observer = new MutationObserver(settle);
  observer.observe(trigger, { attributes: true, attributeFilter: ["aria-busy", "aria-expanded", "aria-controls"] });
  pending.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" && event.key !== "Tab") return;
    if (event.key === "Escape") event.preventDefault();
    if (open()) trigger.click();
    trigger.focus({ preventScroll: true });
    stop();
  }, { signal: listeners.signal });
  pending.addEventListener("blur", (event) => {
    const destination = event.relatedTarget;
    if (destination instanceof Node && destination !== trigger && !portal.contains(destination) && open()) trigger.click();
    stop();
  }, { signal: listeners.signal });
  document.addEventListener("pointerdown", (event) => {
    if (event.target instanceof Node && !portal.contains(event.target) && !trigger.contains(event.target)) stop();
  }, { capture: true, signal: listeners.signal });
  window.addEventListener("blur", stop, { signal: listeners.signal });
  signal.addEventListener("abort", stop, { once: true });
  settle();
  return stop;
}

// src/adapters/web-chip-layout.ts
var MIN_PHONE_NAME_WIDTH = 48;
var MAX_PHONE_NAME_WIDTH = 100;
var ROLE_TITLE_SUFFIXES = [
  "\u5DE5\u7A0B\u5E08",
  "\u8BBE\u8BA1\u5E08",
  "\u8D1F\u8D23\u4EBA",
  "\u5F00\u53D1\u8005",
  "\u4E13\u5BB6",
  "\u52A9\u624B",
  "\u987E\u95EE",
  "\u7ECF\u7406",
  "\u4E3B\u7BA1"
];
var HAN_CHAR = /\p{Script=Han}/u;
var WORD_CHAR = /[\p{L}\p{N}]/u;
function graphemes(text) {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return Array.from(new Intl.Segmenter(void 0, { granularity: "grapheme" }).segment(text), (part) => part.segment);
  }
  return Array.from(text);
}
function rowWidth(padding, gap, ...parts) {
  let width = padding;
  let count = 0;
  for (const part of parts) {
    if (part <= 0) continue;
    width += part;
    count++;
  }
  return width + Math.max(0, count - 1) * gap;
}
function roleMinWidth(role) {
  if (!role) return 0;
  if (role.canTruncate && role.minTruncated < role.short) return role.minTruncated;
  if (role.hasShort) return role.short;
  return role.noAvatar;
}
function shortenRoleName(raw) {
  const name = raw.trim();
  if (!name) return "";
  for (const suffix of ROLE_TITLE_SUFFIXES) {
    if (!name.endsWith(suffix)) continue;
    const stem = name.slice(0, -suffix.length).trim();
    return graphemes(stem).length >= 2 ? stem : name;
  }
  if (name.endsWith("\u5458") || name.endsWith("\u5E08")) {
    const stem = name.slice(0, -1).trim();
    if (graphemes(stem).length >= 2) return stem;
  }
  return name;
}
function minRoleTruncatedText(raw) {
  const text = raw.trim();
  if (!text) return "";
  const parts = graphemes(text);
  let score = 0;
  let end = 0;
  for (let i = 0; i < parts.length; i++) {
    const ch = parts[i];
    if (HAN_CHAR.test(ch)) score += 3;
    else if (WORD_CHAR.test(ch)) score += 2;
    end = i + 1;
    if (score >= 6) break;
  }
  if (end >= parts.length) return text;
  const prefix = parts.slice(0, end).join("").trimEnd();
  return prefix.length < text.length ? prefix + "\u2026" : text;
}
function choosePhoneToolbarLayout(budget, model, role) {
  const { padding, gap, signal, chevron, name, tier } = model;
  const maxModel = budget - roleMinWidth(role);
  const fullColumn = Math.max(Math.min(MAX_PHONE_NAME_WIDTH, name), tier);
  const minColumn = Math.max(Math.min(MIN_PHONE_NAME_WIDTH, name), tier);
  let level;
  let coreWidth;
  let required;
  let showSignal;
  let canChevron = false;
  const fullWithSignal = name > 0 ? rowWidth(padding, gap, signal, fullColumn) : Infinity;
  const fullNoSignal = name > 0 && tier > 0 ? rowWidth(padding, gap, fullColumn) : Infinity;
  const minNoSignal = name > 0 && tier > 0 ? rowWidth(padding, gap, minColumn) : Infinity;
  const tierNoSignal = tier > 0 ? rowWidth(padding, gap, tier) : Infinity;
  if (name > 0 && maxModel >= fullWithSignal) {
    level = "stack-no-chevron";
    coreWidth = fullWithSignal;
    required = fullWithSignal;
    showSignal = signal > 0;
    canChevron = true;
  } else if (name > 0 && tier > 0 && maxModel >= fullNoSignal) {
    level = "stack-no-signal";
    coreWidth = fullNoSignal;
    required = fullNoSignal;
    showSignal = false;
  } else if (name > 0 && tier > 0 && maxModel >= minNoSignal) {
    level = "stack-no-signal";
    coreWidth = maxModel;
    required = minNoSignal;
    showSignal = false;
  } else if (tier > 0 && maxModel >= tierNoSignal) {
    level = "tier";
    coreWidth = tierNoSignal;
    required = tierNoSignal;
    showSignal = false;
  } else {
    level = "signal";
    coreWidth = Math.max(0, signal);
    required = coreWidth;
    showSignal = signal > 0;
  }
  let roleLevel = "none";
  let roleWidth = 0;
  if (role) {
    const roleAvail = budget - coreWidth;
    if (roleAvail >= role.full) {
      roleLevel = "full";
      roleWidth = role.full;
    } else if (roleAvail >= role.noAvatar) {
      roleLevel = "no-avatar";
      roleWidth = role.noAvatar;
    } else if (role.hasShort && roleAvail >= role.short) {
      roleLevel = "short";
      roleWidth = role.short;
    } else if (role.canTruncate && role.minTruncated < role.short) {
      roleLevel = "short-ellipsis";
      roleWidth = Math.max(role.minTruncated, Math.min(role.short, roleAvail));
    } else if (role.hasShort) {
      roleLevel = "short";
      roleWidth = role.short;
    } else {
      roleLevel = "no-avatar";
      roleWidth = role.noAvatar;
    }
  }
  const modelAvailable = budget - roleWidth;
  const chevronExtra = chevron > 0 ? chevron + (coreWidth > padding ? gap : 0) : 0;
  const showChevron = canChevron && chevron > 0 && modelAvailable - coreWidth >= chevronExtra;
  if (showChevron) {
    level = "stack";
    required = coreWidth + chevronExtra;
  }
  return {
    model: { level, required, available: modelAvailable, showSignal, showChevron },
    role: { level: roleLevel, width: roleWidth }
  };
}

// src/adapters/web-chip-size.ts
var SYMMETRIC_ROLE_PADDING = 12;
var DEFAULT_SIGNAL_WIDTH = 15;
function horizontalPadding(style) {
  return (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
}
function horizontalBorder(style) {
  return (parseFloat(style.borderLeftWidth) || 0) + (parseFloat(style.borderRightWidth) || 0);
}
function horizontalMargin(style) {
  return (parseFloat(style.marginLeft) || 0) + (parseFloat(style.marginRight) || 0);
}
function roundTenths(px) {
  return Math.round(px * 10) / 10;
}
function setDataset(el, key, value) {
  if (value === void 0) {
    if (key in el.dataset) delete el.dataset[key];
  } else if (el.dataset[key] !== value) {
    el.dataset[key] = value;
  }
}
function collectFlowChildren(parent, out, includeHidden) {
  for (const child of parent.children) {
    const style = getComputedStyle(child);
    if (style.display === "contents") {
      collectFlowChildren(child, out, includeHidden);
      continue;
    }
    if (style.position === "absolute" || style.position === "fixed") continue;
    if (!includeHidden && style.display === "none") continue;
    out.push(child);
  }
}
function outOfFlow(el, stop) {
  for (let node = el; node && node !== stop; node = node.parentElement) {
    const { position } = getComputedStyle(node);
    if (position === "absolute" || position === "fixed") return true;
  }
  return false;
}
function availableTriggerWidth(trigger, scrollport) {
  const scrollStyle = getComputedStyle(scrollport);
  if (scrollStyle.display === "none" || scrollStyle.display === "contents") return void 0;
  let available = scrollport.clientWidth - horizontalPadding(scrollStyle);
  const watched = /* @__PURE__ */ new Set([scrollport]);
  let branch = trigger;
  for (let parent = trigger.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (style.display === "contents") {
      if (parent === scrollport) break;
      continue;
    }
    const isFlex = style.display === "flex" || style.display === "inline-flex";
    if (isFlex) {
      watched.add(parent);
      const all = [];
      collectFlowChildren(parent, all, true);
      const visible = [];
      for (const item of all) {
        if (item !== branch && !item.contains(branch)) watched.add(item);
        if (getComputedStyle(item).display !== "none") visible.push(item);
      }
      const gap = parseFloat(style.columnGap) || 0;
      let others = Math.max(0, visible.length - 1) * gap;
      for (const item of visible) {
        if (item === branch || item.contains(branch)) continue;
        others += item.getBoundingClientRect().width + horizontalMargin(getComputedStyle(item));
      }
      available -= others;
    }
    available -= horizontalMargin(getComputedStyle(branch));
    if (parent === scrollport) break;
    available -= horizontalPadding(style) + horizontalBorder(style);
    branch = parent;
  }
  return { available, watched };
}
function trackWebChipSize(trigger, chip, api, mount) {
  if (typeof ResizeObserver === "undefined") return;
  let textContext;
  let frame;
  let roleName;
  let roleButton;
  let roleAvatar;
  let roleExpandedPadding;
  let roleAvatarWidth = 0;
  let signalWidth = DEFAULT_SIGNAL_WIDTH;
  let chevronWidth = 0;
  let roleLevel = "none";
  let roleHiddenAvatar = false;
  let roleHiddenName = false;
  let roleMount;
  let roleShortEl;
  const observed = /* @__PURE__ */ new Set();
  function textMeasurer() {
    if (textContext === void 0) {
      try {
        textContext = document.createElement("canvas").getContext("2d");
      } catch {
        textContext = null;
      }
    }
    return textContext;
  }
  function measureTextString(text, el) {
    const context = textMeasurer();
    if (!text || !context) return 0;
    const style = getComputedStyle(el);
    context.font = style.font || `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    return context.measureText(text).width;
  }
  function measureText(el) {
    return measureTextString(el.textContent ?? "", el);
  }
  function syncObserved(targets) {
    for (const node of observed) {
      if (!targets.has(node)) {
        observer.unobserve(node);
        observed.delete(node);
      }
    }
    for (const node of targets) {
      if (!observed.has(node)) {
        observer.observe(node);
        observed.add(node);
      }
    }
  }
  function clearPhoneLayout() {
    const { group } = chip;
    setDataset(group, "mtpPhoneLayout", void 0);
    setDataset(group, "mtpPhoneAvailable", void 0);
    setDataset(group, "mtpPhoneRequired", void 0);
    setDataset(group, "mtpPhoneRole", void 0);
  }
  function setRoleMark(el, name, active, current) {
    if (!el || active === current) return current;
    if (!api.signal.aborted) {
      if (active) api.dom.mark(el, name);
      else api.dom.unmark(el, name);
    }
    return active;
  }
  function applyRole(level, shortText, textMaxWidth) {
    const hideAvatar = level !== "none" && level !== "full";
    const useShortEl = level === "short" || level === "short-ellipsis";
    roleHiddenAvatar = setRoleMark(roleAvatar, "role-hidden", hideAvatar, roleHiddenAvatar);
    roleHiddenName = setRoleMark(roleName, "role-hidden", useShortEl, roleHiddenName);
    if (useShortEl && roleButton && mount) {
      if (!roleShortEl) {
        roleShortEl = document.createElement("span");
        roleShortEl.className = "mtp-role-name";
        roleShortEl.setAttribute("aria-hidden", "true");
      }
      if (!roleMount || roleMount.root.parentElement !== roleButton || roleShortEl.parentElement !== roleMount.root) {
        roleMount?.dispose();
        roleMount = mount(roleShortEl, roleButton, "append");
      }
      if (roleShortEl.textContent !== shortText) roleShortEl.textContent = shortText;
      if (roleShortEl.hidden) roleShortEl.hidden = false;
      const nextMax = textMaxWidth !== void 0 ? `${roundTenths(Math.max(0, textMaxWidth))}px` : "";
      if (roleShortEl.style.maxWidth !== nextMax) roleShortEl.style.maxWidth = nextMax;
    } else {
      if (roleShortEl) {
        roleShortEl.hidden = true;
        roleShortEl.style.maxWidth = "";
      }
      roleMount?.dispose();
      roleMount = void 0;
    }
    roleLevel = level;
  }
  function resetRole() {
    applyRole(roleName ? "full" : "none", "");
  }
  function refresh() {
    frame = void 0;
    const row = trigger.closest("[data-composer-toolbar]");
    const scrollport = trigger.closest("[data-toolbar-scroll]");
    if (!trigger.closest("[data-phone]")) {
      clearPhoneLayout();
      resetRole();
      const targets = /* @__PURE__ */ new Set();
      if (row) targets.add(row);
      if (scrollport) targets.add(scrollport);
      syncObserved(targets);
      return;
    }
    if (!textMeasurer()) {
      clearPhoneLayout();
      resetRole();
      return;
    }
    if (!scrollport) return;
    const measured = availableTriggerWidth(trigger, scrollport);
    if (!measured) return;
    if (row) measured.watched.add(row);
    if (roleButton) measured.watched.add(roleButton);
    syncObserved(measured.watched);
    const { group, shortName, badge, signal } = chip;
    const triggerStyle = getComputedStyle(trigger);
    const currentLayout = group.dataset.mtpPhoneLayout;
    if (!signal.hidden && currentLayout !== "stack-no-signal" && currentLayout !== "tier") {
      const liveSignal = signal.getBoundingClientRect().width;
      if (liveSignal > 0) signalWidth = liveSignal;
    }
    const chevron = trigger.querySelector(":scope > [data-cx-ext-model-tier-picker-tail]");
    const liveChevron = chevron?.getBoundingClientRect().width ?? 0;
    if (liveChevron > 0) {
      chevronWidth = liveChevron;
    } else if (!chevron) {
      chevronWidth = 0;
    } else if (!chevronWidth) {
      const fallback = parseFloat(chevron.getAttribute("width") ?? "") || parseFloat(getComputedStyle(chevron).width) || 0;
      if (fallback > 0) chevronWidth = fallback;
    }
    const name = shortName.hidden ? 0 : measureText(shortName);
    const badgeStyle = getComputedStyle(badge);
    const tier = badge.hidden ? 0 : measureText(badge) + horizontalPadding(badgeStyle) + horizontalBorder(badgeStyle);
    const widths = {
      padding: horizontalPadding(triggerStyle) + horizontalBorder(triggerStyle),
      gap: parseFloat(triggerStyle.columnGap) || 0,
      signal: signal.hidden ? 0 : signalWidth,
      chevron: chevron ? chevronWidth : 0,
      name,
      tier
    };
    let budget = measured.available;
    let roleWidths;
    let roleBorder = 0;
    let shortText = "";
    if (roleName && roleButton && outOfFlow(roleButton, row)) resetRole();
    else if (roleName && roleButton) {
      const roleStyle = getComputedStyle(roleButton);
      roleBorder = horizontalBorder(roleStyle);
      const currentRoleWidth = roleButton.getBoundingClientRect().width;
      if (roleLevel === "full" || roleLevel === "none") {
        roleExpandedPadding = horizontalPadding(roleStyle);
        const liveAvatar = roleAvatar?.getBoundingClientRect().width ?? 0;
        if (liveAvatar > 0) roleAvatarWidth = liveAvatar;
      }
      if (!roleAvatarWidth && roleAvatar) roleAvatarWidth = parseFloat(getComputedStyle(roleAvatar).width) || 0;
      const roleGap = parseFloat(roleStyle.columnGap) || 0;
      const roleMax = parseFloat(roleStyle.maxWidth);
      const cap = (px) => Number.isFinite(roleMax) ? Math.min(roleMax, px) : px;
      const fullText = (roleName.textContent ?? "").replace(/[ \t\n\r\f]+/g, " ").replace(/^ | $/g, "");
      shortText = shortenRoleName(fullText);
      const minText = minRoleTruncatedText(shortText);
      const fullTextW = measureTextString(fullText, roleName);
      const shortTextW = shortText === fullText ? fullTextW : measureTextString(shortText, roleName);
      const minTextW = minText === shortText ? shortTextW : Math.ceil(measureTextString(minText, roleName));
      const fullWidth = cap((roleExpandedPadding ?? horizontalPadding(roleStyle)) + roleBorder + roleAvatarWidth + (roleAvatarWidth > 0 ? roleGap : 0) + fullTextW);
      const noAvatarWidth = cap(SYMMETRIC_ROLE_PADDING + roleBorder + fullTextW);
      const shortWidth = cap(SYMMETRIC_ROLE_PADDING + roleBorder + shortTextW);
      const minTruncatedWidth = Math.min(shortWidth, SYMMETRIC_ROLE_PADDING + roleBorder + minTextW);
      roleWidths = {
        full: fullWidth,
        noAvatar: noAvatarWidth,
        short: shortWidth,
        minTruncated: minTruncatedWidth,
        hasShort: shortText !== fullText,
        canTruncate: minText !== shortText
      };
      budget = measured.available + currentRoleWidth;
    }
    const decision = choosePhoneToolbarLayout(budget, widths, roleWidths);
    if (roleWidths) {
      const textMax = decision.role.level === "short-ellipsis" ? Math.max(0, decision.role.width - SYMMETRIC_ROLE_PADDING - roleBorder) : void 0;
      applyRole(decision.role.level, shortText, textMax);
    }
    setDataset(group, "mtpPhoneLayout", decision.model.level);
    setDataset(group, "mtpPhoneAvailable", String(roundTenths(Math.max(0, decision.model.available))));
    setDataset(group, "mtpPhoneRequired", String(roundTenths(decision.model.required)));
    setDataset(group, "mtpPhoneRole", roleWidths ? decision.role.level : void 0);
  }
  function schedule() {
    if (frame === void 0) frame = requestAnimationFrame(refresh);
  }
  const observer = new ResizeObserver(schedule);
  const initialTargets = /* @__PURE__ */ new Set();
  const initialRow = trigger.closest("[data-composer-toolbar]");
  const initialScroll = trigger.closest("[data-toolbar-scroll]");
  if (initialRow) initialTargets.add(initialRow);
  if (initialScroll) initialTargets.add(initialScroll);
  syncObserved(initialTargets);
  document.fonts?.addEventListener?.("loadingdone", schedule);
  return {
    update(nextRoleName) {
      const nextButton = nextRoleName?.parentElement instanceof HTMLElement ? nextRoleName.parentElement : null;
      const nextAvatar = nextButton?.querySelector(":scope > [data-role-avatar]") ?? null;
      if (roleName !== nextRoleName || roleButton !== nextButton || roleAvatar !== nextAvatar) {
        applyRole("none", "");
        roleExpandedPadding = void 0;
        roleAvatarWidth = 0;
        roleName = nextRoleName;
        roleButton = nextButton;
        roleAvatar = nextAvatar;
      } else if (roleMount && roleMount.root.parentElement !== roleButton) {
        roleMount.dispose();
        roleMount = void 0;
      }
      schedule();
    },
    dispose() {
      observer.disconnect();
      observed.clear();
      document.fonts?.removeEventListener?.("loadingdone", schedule);
      if (frame !== void 0) cancelAnimationFrame(frame);
      clearPhoneLayout();
      applyRole("none", "");
      roleShortEl?.remove();
    }
  };
}

// src/adapters/runtime.ts
function webDom(api) {
  return { api, observe: createPickerObserver(), mount(child, parent, position) {
    const result = api.dom.mount(parent, position);
    if (!result) throw new Error("Unavailable extension mount");
    child.dataset.mtpOwned = "";
    result.container.classList.add("mtp-mount");
    result.container.append(child);
    return { root: result.container, dispose: result.dispose };
  } };
}
function attach(host, mounted, child, parent, position) {
  if (mounted?.root.parentElement === parent && (mounted.root === child || child.parentElement === mounted.root)) return mounted;
  mounted?.dispose();
  return host.mount(child, parent, position);
}
function waitForInitialPlacement(portal, trigger, api) {
  function placed() {
    const anchor = trigger.getBoundingClientRect();
    const height = portal.offsetHeight;
    return !height || !anchor.height || Math.abs(portal.getBoundingClientRect().top - Math.max(12, anchor.top - 8 - height)) <= 1;
  }
  if (placed()) return;
  const nodes = [portal];
  const anchors = new Set(Array.from(
    portal.querySelectorAll(":scope > [data-menu-material]"),
    (surface) => surface.style.getPropertyValue("--dsh-menu-anchor")
  ).filter(Boolean));
  if (anchors.size) {
    for (const el of document.body.querySelectorAll(":scope > [data-menu-backing]")) {
      if (anchors.has(el.style.getPropertyValue("--dsh-menu-anchor"))) nodes.push(el);
    }
  }
  let timer;
  const observer = new MutationObserver(() => {
    if (!portal.isConnected || placed()) reveal();
  });
  function reveal() {
    observer.disconnect();
    clearTimeout(timer);
    for (const node of nodes.splice(0)) if (!api.signal.aborted) api.dom.unmark(node, "placing");
  }
  try {
    for (const node of nodes) api.dom.mark(node, "placing");
    observer.observe(portal, { attributes: true, attributeFilter: ["style"] });
    timer = setTimeout(reveal, 250);
  } catch (error) {
    reveal();
    throw error;
  }
  return reveal;
}
function trackWebMenuSize(portal, trigger, api) {
  let width = -1, height = -1;
  let frame;
  let disposed = false;
  function dispose(restore = false) {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    reveal?.();
    if (frame !== void 0) cancelAnimationFrame(frame);
    frame = void 0;
    if (restore && current()) queueMicrotask(() => {
      if (current()) place(false);
    });
  }
  function current() {
    return trigger.isConnected && portal.parentElement === document.body && trigger.getAttribute("aria-expanded") === "true" && trigger.getAttribute("aria-controls") === portal.id;
  }
  function place(force) {
    const w = portal.offsetWidth, h = portal.offsetHeight;
    if (!w || !h || !force && w === width && h === height) return;
    width = w;
    height = h;
    portal.dispatchEvent(new Event("scroll"));
  }
  function refresh(force = false) {
    if (disposed) return;
    if (current()) place(force);
    else dispose();
  }
  const observer = typeof ResizeObserver === "undefined" ? void 0 : new ResizeObserver(() => {
    if (disposed) return;
    if (!current()) {
      dispose();
      return;
    }
    if (frame !== void 0 || portal.offsetWidth === width && portal.offsetHeight === height) return;
    frame = requestAnimationFrame(() => {
      frame = void 0;
      refresh();
    });
  });
  observer?.observe(portal, { box: "border-box" });
  const reveal = waitForInitialPlacement(portal, trigger, api);
  refresh();
  return { portal, get disposed() {
    return disposed;
  }, refresh, dispose };
}
function presentPicker(initial, host, web, select) {
  let current = initial;
  const chip = createTriggerBadge(initial.tiers);
  const chipSize = web ? trackWebChipSize(initial.trigger, chip, host.api, host.mount) : void 0;
  const slot = document.createElement("div");
  slot.className = "mtp-slot";
  let language = document.documentElement.lang;
  let bars;
  let badge;
  let panel;
  let slider;
  let menuSize;
  let releaseFocus;
  const marks = [];
  function update(next, nativeDelivery) {
    if (next.modelKey !== current.modelKey || next.webPortal !== current.webPortal) {
      releaseFocus?.();
      releaseFocus = void 0;
    }
    const active = document.activeElement;
    const restoreFocus = !!active && next.marks.some(([el, name]) => name === "hidden" && el.contains(active));
    if (next.modelKey !== current.modelKey || language !== document.documentElement.lang) {
      slider?.destroy();
      slider = void 0;
    }
    language = document.documentElement.lang;
    current = next;
    bars = attach(host, bars, chip.signal, next.chipParent, "prepend");
    badge = attach(host, badge, chip.group, next.chipParent, "append");
    chip.setModelName(next.modelLabel);
    let layout = false;
    if (next.sliderParent) {
      if (!slider) slider = createTierSlider({
        model: next.tiers,
        disabled: next.busy,
        onCommit: select,
        onPreview: (id) => chip.update(current.tiers, id)
      });
      else if (nativeDelivery) slider.update(next.tiers, next.busy);
      layout = slot.firstChild !== slider.el || !panel || panel.root.parentElement !== next.sliderParent || panel.root !== slot && slot.parentElement !== panel.root;
      if (slot.firstChild !== slider.el) slot.replaceChildren(slider.el);
      panel = attach(host, panel, slot, next.sliderParent, "append");
    } else {
      panel?.dispose();
      panel = void 0;
      slider?.destroy();
      slider = void 0;
    }
    chip.update(next.tiers, slider?.previewId);
    chipSize?.update(next.webRoleName);
    let marksChanged = false;
    for (let i = marks.length - 1; i >= 0; i--) {
      const [el, name] = marks[i];
      if (next.marks.some(([target, key]) => target === el && key === name)) continue;
      host.api.dom.unmark(el, name);
      marks.splice(i, 1);
      marksChanged = true;
    }
    for (const [el, name] of next.marks) {
      if (marks.some(([target, key]) => target === el && key === name)) continue;
      host.api.dom.mark(el, name);
      marks.push([el, name]);
      marksChanged = true;
    }
    if (layout) slider?.invalidateRailBounds();
    if (next.webPortal !== menuSize?.portal || next.webPortal && menuSize?.disposed) {
      menuSize?.dispose();
      menuSize = next.webPortal ? trackWebMenuSize(next.webPortal, next.trigger, host.api) : void 0;
    } else if (layout || marksChanged) {
      menuSize?.refresh(true);
    }
    if (restoreFocus) focusSlider();
  }
  function focusSlider() {
    const target = slider?.el.querySelector(".mtp-track, .mtp-auto:not(:disabled), .mtp-static:not(:disabled)");
    if (!target?.isConnected) return false;
    target.focus({ preventScroll: true });
    return document.activeElement === target;
  }
  return {
    update,
    focusSlider,
    get current() {
      return current;
    },
    holdTierFocus(portal) {
      releaseFocus?.();
      releaseFocus = keepWebTierFocus(
        current.trigger,
        portal,
        focusSlider,
        (node) => host.mount(node, document.body, "append").dispose,
        host.api.signal
      );
    },
    dispose() {
      releaseFocus?.();
      menuSize?.dispose(true);
      chipSize?.dispose();
      panel?.dispose();
      slider?.destroy();
      bars?.dispose();
      badge?.dispose();
      chip.destroy();
      if (!host.api.signal.aborted) for (const [el, name] of marks) host.api.dom.unmark(el, name);
      marks.length = 0;
    }
  };
}
function changedNative(next, old, records) {
  if (old.busy !== next.busy || old.tiers.currentId !== next.tiers.currentId || old.sliderParent !== next.sliderParent || old.tiers.autoOption?.id !== next.tiers.autoOption?.id || old.tiers.autoOption?.nativeLabel !== next.tiers.autoOption?.nativeLabel || old.tiers.stops.length !== next.tiers.stops.length || old.tiers.stops.some((tier, i) => tier.id !== next.tiers.stops[i]?.id || tier.nativeLabel !== next.tiers.stops[i]?.nativeLabel)) return true;
  return records.some((r) => (next.trigger.contains(r.target) || next.sliderParent?.contains(r.target) || next.marks.some(([n, name]) => name === "hidden" && n.contains(r.target))) && !(r.type === "childList" && Array.from(r.removedNodes).length && !r.addedNodes.length && Array.from(r.removedNodes).every((n) => n instanceof Element && n.matches(ownSelector))));
}
function startPicker(surface, probe, host) {
  const views = /* @__PURE__ */ new Map();
  let frame;
  let pending = [];
  let stopped = false;
  let warned = false;
  function warn() {
    if (warned) return;
    warned = true;
    console.warn(`[model-tier-picker] adapter ${surface}: unrecognised picker`);
  }
  function scan(records) {
    try {
      return probe(warn, records);
    } catch {
      warn();
      return [];
    }
  }
  function select(trigger, id) {
    if (stopped || !trigger.isConnected) return;
    const view = views.get(trigger);
    const previous = view?.current;
    const next = scan().find((s) => s.trigger === trigger);
    if (!previous || !next?.sliderParent || next.modelKey !== previous.modelKey || next.sliderParent !== previous.sliderParent || next.busy || next.tiers.currentId === id) return;
    if (next.tiers.autoOption?.id !== id && !next.tiers.stops.some((tier) => tier.id === id)) return;
    const submitted = next.selectTier(id);
    if (submitted && next.webPortal) view?.holdTierFocus(next.webPortal);
  }
  function sync(records) {
    const snapshots = scan(records);
    const live = new Set(snapshots.map((snapshot) => snapshot.trigger));
    for (const [trigger, view] of views) if (!live.has(trigger)) {
      view.dispose();
      views.delete(trigger);
    }
    for (const next of snapshots) {
      let view = views.get(next.trigger);
      if (!view) {
        view = presentPicker(next, host, surface === "C", (id) => select(next.trigger, id));
        views.set(next.trigger, view);
      }
      try {
        view.update(next, changedNative(next, view.current, records));
      } catch {
        view.dispose();
        views.delete(next.trigger);
        warn();
      }
    }
  }
  let unsubscribe;
  function schedule(records, beforePaint = false) {
    for (const record of records) pending.push(record);
    if (stopped) return;
    function flush() {
      frame = void 0;
      const records2 = pending;
      pending = [];
      if (!stopped) sync(records2);
    }
    if (beforePaint) {
      if (frame !== void 0) cancelAnimationFrame(frame);
      flush();
    } else if (frame === void 0) frame = requestAnimationFrame(flush);
  }
  function keyboard(e) {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || !["ArrowUp", "ArrowDown", "Tab"].includes(e.key) || !(e.target instanceof Element)) return;
    for (const { current, focusSlider } of views.values()) {
      if (current.busy || !current.sliderParent || !current.focusFrom?.includes(e.target) || !focusSlider()) continue;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    unsubscribe?.();
    if (frame !== void 0) cancelAnimationFrame(frame);
    pending = [];
    document.removeEventListener("keydown", keyboard, true);
    for (const view of views.values()) view.dispose();
    views.clear();
    host.api.signal.removeEventListener("abort", stop);
  }
  if (!host.api.signal.aborted) {
    host.api.track(stop);
    host.api.signal.addEventListener("abort", stop, { once: true });
    if (surface !== "B") document.addEventListener("keydown", keyboard, true);
    sync([]);
    unsubscribe = host.observe(surface, schedule);
  }
  return stop;
}

// src/web/entry.ts
function activate(api) {
  return startPicker("C", createWebProbe(), webDom(api));
}
export {
  activate
};
