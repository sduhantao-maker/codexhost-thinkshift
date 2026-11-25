// src/core/tiers.ts
var autoIds = /* @__PURE__ */ new Set(["auto", "default", "provider-default"]);
function isAutoId(id) {
  return autoIds.has(id);
}
function isExtremeId(id) {
  return id === "ultra" || id === "ultracode";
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
function signalBars(model) {
  if (model.stops.length === 0) return 0;
  if (model.extreme) return 4;
  if (model.currentIndex < 0 || model.stops.length === 1) return 1;
  return 1 + Math.round(model.currentIndex / (model.stops.length - 1) * 3);
}

// src/adapters/types.ts
var editorSelector = '[contenteditable]:not([contenteditable="false"]), textarea, [role="textbox"]';
var ownSelector = '[data-mtp-owned], [data-cx-web-ext-mount="model-tier-picker"]';
function nativeChildren(parent) {
  return Array.from(parent.children).filter((child) => !child.matches(ownSelector));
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
function tierId(harness, label, index, zh) {
  if (harness !== "codex" && index === 0 && label === "Default") return "provider-default";
  if (harness === "copilot") return /^[A-Za-z0-9._~-]+$/.test(label) ? label : void 0;
  if (harness === "antigravity") {
    return ["Low", "Medium", "High", "XHigh"].includes(label) ? label.toLowerCase() : void 0;
  }
  const id = english.get(label);
  if (harness === "codex") {
    if (zh) return chineseCodex.get(label);
    return id && !["off", "auto", "ultracode"].includes(id) ? id : void 0;
  }
  if (harness === "claude-code") return id && !["none", "minimal", "ultra"].includes(id) ? id : void 0;
  if (harness === "pi") return id && !["none", "auto", "ultra", "ultracode"].includes(id) ? id : void 0;
  return void 0;
}
function harnessId(trigger, session) {
  const key = CSS.escape("session:" + session);
  const rowIcons = document.querySelectorAll('[role="treeitem"][data-row-key="' + key + '"] [data-harness-id]');
  const ids = /* @__PURE__ */ new Set();
  for (const icon of rowIcons) {
    if (icon.closest("[data-row-key]")?.getAttribute("data-row-key") === "session:" + session) {
      ids.add(icon.getAttribute("data-harness-id"));
    }
  }
  const sibling = trigger.parentElement?.nextElementSibling?.querySelector(':scope > button[aria-haspopup="menu"][title]');
  if (sibling) {
    const name = sibling.getAttribute("title");
    const aria = sibling.getAttribute("aria-label");
    if (aria !== "Select Harness, current " + name && aria !== "\u9009\u62E9 Harness\uFF0C\u5F53\u524D " + name) return;
    const src = sibling.querySelector(":scope > img")?.getAttribute("src");
    if (src) {
      const id = /^\/harness-icons\/(?:peer\/[^/?]+\/)?([a-z0-9-]+)(?:\?|$)/.exec(src)?.[1];
      if (!id) return;
      ids.add(id);
    }
    for (const id of ids) if (harnessNames.has(id) && name !== harnessNames.get(id) && name !== id) return;
  }
  return ids.size === 1 ? [...ids][0] : void 0;
}
function catalogChanged(records, trigger, cache, sessionNode, session, harness) {
  const portal = cache.portal;
  let portalBusy = portal?.getAttribute("aria-busy") === "true";
  let submitting = trigger.getAttribute("aria-busy") === "true";
  const harnessWrapper = trigger.parentElement?.nextElementSibling;
  for (let i = records.length - 1; i >= 0; i--) {
    const record = records[i];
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
    } else if (attr === "data-harness-id" && el.closest("[data-row-key]")?.getAttribute("data-row-key") === "session:" + session && record.oldValue !== harness) {
      return true;
    } else if (attr === "title" && harnessWrapper?.contains(el) && record.oldValue !== el.getAttribute("title")) {
      return true;
    } else if (attr === "src" && harnessWrapper?.contains(el) && record.oldValue?.split("?")[0] !== el.getAttribute("src")?.split("?")[0]) {
      return true;
    }
  }
  return false;
}
function readRows(parent, harness, zh) {
  const options = [];
  const targets = /* @__PURE__ */ new Map();
  let current;
  for (const el of nativeChildren(parent)) {
    if (!(el instanceof HTMLButtonElement) || !el.matches('[role="menuitemradio"]')) return;
    const nativeLabel = el.querySelector(":scope > span:first-child > span:only-child")?.textContent;
    if (!nativeLabel) return;
    const id = tierId(harness, nativeLabel, options.length, zh);
    if (!id || targets.has(id) || options.some((o) => o.nativeLabel === nativeLabel)) return;
    if (isAutoId(id) && options.some((o) => isAutoId(o.id))) return;
    const option = { id, nativeLabel };
    const checked = el.getAttribute("aria-checked");
    if (checked === "true" && !current) current = option;
    else if (checked !== "false") return;
    options.push(option);
    targets.set(id, el);
  }
  if (current) return { options, targets, current };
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
    const model = row.querySelector(':scope > button[role="menuitemradio"][title]');
    if (!row.matches('[role="none"]') || !model) return false;
    titles.push(model.getAttribute("title"));
    marks.push([model, "row"]);
  }
  if (!search?.value) {
    const signature = JSON.stringify(titles.sort());
    if (cache.models !== void 0 && cache.models !== signature) cache.tiers.clear();
    cache.models = signature;
    cache.ambiguous = new Set(titles.filter((title, i) => i > 0 && title === titles[i - 1]));
  }
  return true;
}
function createWebProbe() {
  const catalogs = /* @__PURE__ */ new WeakMap();
  return (warn, records = []) => {
    const result = [];
    for (const card of document.querySelectorAll("[data-composer-card]")) {
      if (card.closest(editorSelector)) continue;
      const candidates = Array.from(card.querySelectorAll(
        'button[aria-haspopup="menu"][aria-expanded][aria-busy][title]'
      )).filter((b) => !b.closest(editorSelector) && /^(?:Select model, current |选择模型，当前 )/.test(b.getAttribute("aria-label") ?? "") && b.closest("[data-composer-card]") === card);
      const trigger = candidates[0];
      const sessionNode = card.closest("[data-conversation-session]");
      const session = sessionNode?.getAttribute("data-conversation-session");
      if (candidates.length !== 1 || !trigger || !sessionNode || !session) {
        catalogs.delete(card);
        if (candidates.length > 1) warn();
        continue;
      }
      const opened = trigger.getAttribute("aria-expanded") === "true";
      const fail = () => {
        catalogs.delete(card);
        if (opened) warn();
      };
      const harness = harnessId(trigger, session);
      if (!harness || !harnessNames.has(harness) || harness === "antigravity" && session.startsWith("web-remote:")) {
        fail();
        continue;
      }
      const parts = nativeChildren(trigger);
      const [icon, name] = parts;
      const tail = parts.at(-1);
      const effort = parts.length === 4 ? parts[2] : void 0;
      const model = name?.textContent;
      const activeLabel = effort?.textContent;
      if (!icon?.matches("svg") || !name?.matches("span") || !model || !tail?.matches("svg") || parts.length !== 3 && (parts.length !== 4 || !effort?.matches("span")) || trigger.title !== (activeLabel ? model + " \xB7 " + activeLabel : model)) {
        fail();
        continue;
      }
      const zh = trigger.getAttribute("aria-label").startsWith("\u9009\u62E9\u6A21\u578B\uFF0C\u5F53\u524D ");
      const aria = zh ? "\u9009\u62E9\u6A21\u578B\uFF0C\u5F53\u524D " + model : "Select model, current " + model;
      if (trigger.getAttribute("aria-label") !== aria + (activeLabel ? (zh ? "\uFF0C\u63A8\u7406\u7B49\u7EA7 " : ", reasoning effort ") + activeLabel : "")) {
        fail();
        continue;
      }
      const source = JSON.stringify([session, harness, zh]);
      let cache = catalogs.get(card);
      if (!cache || cache.source !== source || catalogChanged(records, trigger, cache, sessionNode, session, harness)) {
        cache = { source, tiers: /* @__PURE__ */ new Map(), ambiguous: /* @__PURE__ */ new Set() };
        catalogs.set(card, cache);
      }
      const marks = [[icon, "icon"], [tail, "tail"]];
      if (effort) marks.push([effort, "hidden"]);
      const base = {
        trigger,
        chipParent: trigger,
        modelKey: JSON.stringify([source, model]),
        marks,
        busy: trigger.disabled || trigger.getAttribute("aria-busy") === "true"
      };
      if (!opened) {
        delete cache.portal;
        const options = cache.tiers.get(model);
        const current = options?.find((o) => o.nativeLabel === activeLabel);
        if (!trigger.hasAttribute("aria-controls") && options && current && !cache.ambiguous.has(model)) {
          result.push({ ...base, tiers: normalizeTiers(options, current.id), selectTier() {
          } });
        }
        continue;
      }
      const portalId = trigger.getAttribute("aria-controls");
      const portal = portalId && document.getElementById(portalId);
      if (!portal || !portalId.endsWith("-menu") || portal.parentElement !== document.body || portal.getAttribute("aria-label") !== (zh ? "\u6A21\u578B\u4E0E\u63A8\u7406\u7B49\u7EA7" : "Model and reasoning effort")) {
        fail();
        continue;
      }
      if (portal.getAttribute("aria-busy") === "true" && trigger.getAttribute("aria-busy") !== "true") {
        catalogs.delete(card);
        continue;
      }
      cache.portal = portal;
      const panels = nativeChildren(portal);
      const thinking = panels.at(-1);
      const group = panels.length === 2 ? panels[0] : void 0;
      if (panels.length > 2 || !thinking?.matches('[role="menu"]') || thinking.getAttribute("aria-label") !== (zh ? "\u601D\u8003\u5F3A\u5EA6" : "Thinking")) {
        fail();
        continue;
      }
      const [heading, optionsParent, modelWrap, ...extras] = nativeChildren(thinking);
      const opener = modelWrap?.querySelector(':scope > button[role="menuitem"][aria-expanded]');
      if (!heading || !(optionsParent instanceof HTMLElement) || !opener || opener.firstElementChild?.textContent !== model || extras.length || opener.getAttribute("aria-expanded") === "true" !== !!group) {
        fail();
        continue;
      }
      if (group && (!group.matches('[role="group"]') || opener.getAttribute("aria-controls") !== portalId.slice(0, -5) + "-models" || !styleModelPanel(group, portalId, cache, marks))) {
        fail();
        continue;
      }
      const emptyMessage = zh ? "\u5F53\u524D\u6A21\u578B\u672A\u63D0\u4F9B\u63A8\u7406\u7B49\u7EA7\u3002" : "This model provides no reasoning effort levels.";
      if (optionsParent.firstElementChild?.textContent === emptyMessage) {
        if (cache.tiers.has(model)) cache.tiers.clear();
        continue;
      }
      const rows = readRows(optionsParent, harness, zh);
      if (cache.ambiguous.has(model)) {
        cache.tiers.delete(model);
        warn();
        continue;
      }
      if (!rows || rows.current.nativeLabel !== activeLabel) {
        fail();
        continue;
      }
      const previous = cache.tiers.get(model);
      if (previous && JSON.stringify(previous) !== JSON.stringify(rows.options)) cache.tiers.clear();
      cache.tiers.set(model, rows.options);
      marks.push([thinking, "card"], [heading, "hidden"], [opener, "row"]);
      for (const button2 of rows.targets.values()) marks.push([button2, "hidden"]);
      result.push({
        ...base,
        marks,
        tiers: normalizeTiers(rows.options, rows.current.id),
        sliderParent: optionsParent,
        ...!group && { focusFrom: [trigger, opener] },
        selectTier(id) {
          const button2 = rows.targets.get(id);
          if (button2 && optionsParent.contains(button2) && portal.isConnected && trigger.getAttribute("aria-controls") === portal.id && trigger.getAttribute("aria-busy") === "false" && portal.getAttribute("aria-busy") === "false" && !trigger.disabled && !button2.disabled && button2.getAttribute("aria-checked") === "false") button2.click();
        }
      });
    }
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
function description(option, index, count, locale) {
  const zh = locale === "zh-CN";
  const known = lookup(option.id);
  if (known) return known[zh ? 2 : 3];
  if (index === 0) return zh ? "\u8F83\u8F7B\u7684\u601D\u8003\uFF0C\u54CD\u5E94\u66F4\u5FEB\u3002" : "Lighter thinking for faster replies.";
  if (index === count - 1) return zh ? "\u8BE5\u6A21\u578B\u7684\u6700\u9AD8\u6863\u4F4D\uFF0C\u8017\u65F6\u4E0E\u989D\u5EA6\u6D88\u8017\u66F4\u9AD8\u3002" : "This model\u2019s highest effort costs more time and usage.";
  return zh ? "\u4ECB\u4E8E\u524D\u540E\u4E24\u6863\u4E4B\u95F4\u7684\u601D\u8003\u6DF1\u5EA6\u3002" : "Thinking depth between the neighboring levels.";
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
  const thumb = element("div", "thumb");
  thumb.append(document.createElement("span"));
  rail.append(fill, thumb);
  track.append(rail);
  const ticks = element("div", "ticks");
  const details = element("div", "description");
  const listeners = new AbortController();
  const { signal } = listeners;
  let model = options.model;
  let disabled = options.disabled ?? false;
  let previewId = model.currentId;
  let pointer;
  let keyTimer;
  let pendingCommit;
  let ignorePointerClick = false;
  function locked() {
    return disabled || pendingCommit !== void 0;
  }
  function measureTicks() {
    if (!ticks.isConnected || ticks.clientWidth === 0) return;
    const range = document.createRange();
    let lastRight = -Infinity;
    let staggered = false;
    for (const tick of ticks.children) {
      range.selectNodeContents(tick);
      const text = range.getBoundingClientRect();
      if (text.left < lastRight) {
        staggered = true;
        break;
      }
      lastRight = text.right;
    }
    if (ticks.dataset.staggered !== String(staggered)) ticks.dataset.staggered = String(staggered);
  }
  const resize = typeof ResizeObserver === "undefined" ? void 0 : new ResizeObserver(measureTicks);
  resize?.observe(ticks);
  document.fonts?.addEventListener("loadingdone", measureTicks, { signal });
  function buildStops() {
    const count = model.stops.length;
    el.hidden = !count && !model.autoOption;
    const parts = [header];
    if (model.autoOption) parts.push(auto);
    if (count === 1) {
      single.textContent = shortLabel(model.stops[0], locale);
      parts.push(single);
    } else if (count > 1) {
      ticks.replaceChildren(...model.stops.map((option, index) => {
        const tick = button("tick");
        tick.dataset.index = String(index);
        tick.style.setProperty("--mtp-tick", String(index));
        tick.dataset.extreme = String(isExtremeId(option.id));
        tick.tabIndex = -1;
        tick.textContent = tick.title = shortLabel(option, locale);
        return tick;
      }));
      ticks.setAttribute("aria-hidden", "true");
      track.setAttribute("aria-valuemax", String(count - 1));
      parts.push(track, ticks);
    }
    el.style.setProperty("--mtp-stops", String(count));
    el.replaceChildren(...parts, details);
  }
  function paint() {
    const count = model.stops.length;
    const index = model.stops.findIndex((option2) => option2.id === previewId);
    const selectedAuto = !!model.autoOption && model.autoOption.id === previewId;
    const option = selectedAuto ? model.autoOption : model.stops[index];
    const neutralText = zh ? "\u672A\u9009\u62E9\u6863\u4F4D" : "No tier selected";
    const label = option ? shortLabel(option, locale) : previewId || neutralText;
    const text = option ? description(option, index, count, locale) : "";
    badge.textContent = previewId?.toLowerCase() ?? "";
    badge.hidden = !previewId;
    details.textContent = text;
    details.hidden = !text;
    el.dataset.extreme = String(index >= 0 && isExtremeId(option.id));
    el.dataset.neutral = String(index < 0);
    el.style.setProperty("--mtp-progress", `${count > 1 ? Math.max(index, 0) / (count - 1) * 100 : 0}%`);
    auto.setAttribute("aria-pressed", String(selectedAuto));
    auto.disabled = locked();
    single.setAttribute("aria-pressed", String(index === 0));
    single.disabled = locked() || !model.autoOption;
    if (index < 0) track.removeAttribute("aria-valuenow");
    else track.setAttribute("aria-valuenow", String(index));
    track.setAttribute("aria-valuetext", text ? `${label}${zh ? "\uFF1A" : ": "}${text}` : label);
    track.setAttribute("aria-disabled", String(locked()));
    for (const tick of ticks.querySelectorAll("button")) {
      tick.dataset.current = String(Number(tick.dataset.index) === index);
      tick.disabled = locked();
    }
    measureTicks();
  }
  function preview(id = model.currentId) {
    if (previewId === id) return;
    previewId = id;
    paint();
    if (id !== void 0) options.onPreview?.(id);
  }
  function clearKeyTimer() {
    clearTimeout(keyTimer);
    keyTimer = void 0;
  }
  function commit(id) {
    clearKeyTimer();
    if (locked() || id === void 0) return;
    preview(id);
    if (id === model.currentId) return;
    const timeout = setTimeout(() => update(model), 2500);
    pendingCommit = timeout;
    paint();
    try {
      options.onCommit(id);
    } catch (error) {
      if (pendingCommit === timeout) update(model);
      throw error;
    }
  }
  function atPointer(event) {
    const { left, width } = rail.getBoundingClientRect();
    if (width <= 0) return;
    const fraction = Math.min(1, Math.max(0, (event.clientX - left) / width));
    return model.stops[Math.round(fraction * (model.stops.length - 1))]?.id;
  }
  function release() {
    const id = pointer;
    pointer = void 0;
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
    const id = atPointer(event);
    if (id !== void 0) preview(id);
  }, { signal });
  track.addEventListener("pointermove", (event) => {
    if (pointer !== event.pointerId) return;
    const id = atPointer(event);
    if (id !== void 0) preview(id);
  }, { signal });
  track.addEventListener("pointerup", (event) => {
    if (pointer !== event.pointerId) return;
    const id = atPointer(event) ?? previewId;
    ignorePointerClick = true;
    release();
    commit(id);
  }, { signal });
  function cancelPointer(event) {
    if (pointer !== event.pointerId) return;
    ignorePointerClick = true;
    release();
    preview(model.currentId);
  }
  track.addEventListener("pointercancel", cancelPointer, { signal });
  track.addEventListener("lostpointercapture", cancelPointer, { signal });
  track.addEventListener("click", (event) => {
    if (!ignorePointerClick && pointer === void 0) commit(atPointer(event));
    ignorePointerClick = false;
  }, { signal });
  ticks.addEventListener("click", (event) => {
    const tick = event.target instanceof Element && event.target.closest("button");
    if (tick) commit(model.stops[Number(tick.dataset.index)]?.id);
  }, { signal });
  auto.addEventListener("click", () => commit(model.autoOption?.id), { signal });
  single.addEventListener("click", () => commit(model.stops[0]?.id), { signal });
  track.addEventListener("keydown", (event) => {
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
      case "Escape":
        clearKeyTimer();
        preview(model.currentId);
        return;
      // The native menu handles dismissal.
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
    if (signal.aborted || pendingCommit === void 0 && !changed && model.currentId === next.currentId && busy === disabled) return;
    clearTimeout(pendingCommit);
    pendingCommit = void 0;
    clearKeyTimer();
    if (pointer !== void 0) ignorePointerClick = true;
    release();
    model = next;
    disabled = busy;
    previewId = next.currentId;
    if (changed) buildStops();
    paint();
  }
  buildStops();
  paint();
  return {
    el,
    update,
    layout: measureTicks,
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

// src/core/trigger-badge.ts
function createTriggerBadge(initial) {
  const signal = document.createElement("span");
  signal.className = "mtp-signal";
  signal.setAttribute("aria-hidden", "true");
  const bars = Array.from({ length: 4 }, () => document.createElement("i"));
  signal.append(...bars);
  const badge = document.createElement("span");
  badge.className = "mtp-trigger-badge";
  let renderedBars = -1;
  function update(model) {
    const count = signalBars(model);
    if (count !== renderedBars) {
      signal.hidden = count === 0;
      bars.forEach((bar, i) => {
        bar.dataset.lit = String(i < count);
      });
      renderedBars = count;
    }
    const extreme = String(model.extreme);
    if (badge.dataset.extreme !== extreme) {
      signal.dataset.extreme = badge.dataset.extreme = extreme;
    }
    const id = model.currentId?.toLowerCase() ?? "";
    const hidden = !id || model.stops.length === 0 && !model.autoOption;
    if (badge.hidden !== hidden) badge.hidden = hidden;
    const label = hidden ? "" : model.extreme ? id : `\xB7 ${id}`;
    if (badge.textContent !== label) badge.textContent = label;
  }
  update(initial);
  return { signal, badge, update, destroy() {
    signal.remove();
    badge.remove();
  } };
}

// src/adapters/mutations.ts
var aControl = "[data-codexhost-model-control], [data-codexhost-agent-control]";
var bTrigger = 'button[data-composer-navigation-target="reasoning"]';
var cCard = "[data-composer-card]";
var modelPortal = '[id$="-menu"]';
var discovery = {
  A: aControl + ', [id$="-model-menu"], [id$="-model-submenu"]',
  B: bTrigger,
  C: cCard + ", " + modelPortal + ', [data-harness-id], [data-row-key^="session:"]'
};
var cToggle = 'button[aria-haspopup="menu"]';
var modelLabel = /^(?:Select model(?:$|, current )|选择模型(?:$|，当前 ))/;
var harnessLabel = /^(?:Select Harness(?:$|, current )|选择 Harness(?:$|，当前 ))/;
var cardAttrs = ["aria-haspopup", "aria-label"];
var identityAttrs = ["data-harness-id", "data-row-key", "data-conversation-session", "role"];
var triggerAttrs = ["aria-expanded", "aria-controls"];
var anchorAttrs = {
  A: ["data-codexhost-model-control", "data-codexhost-agent-control", "id", "lang"],
  B: ["data-composer-navigation-target", "data-codex-composer-root"],
  C: ["data-composer-card", "data-conversation-session", "data-harness-id", "data-row-key", "id", "lang"]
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
        if (!modelLabel.test(label)) continue;
        add(trigger, "picker");
        const portal = document.getElementById(trigger.getAttribute("aria-controls") ?? "");
        if (portal?.parentElement === document.body) add(portal, "picker");
      }
      const session = card.closest("[data-conversation-session]");
      add(session, "identity");
      const id = session?.getAttribute("data-conversation-session");
      if (!id) continue;
      for (const row of document.querySelectorAll('[data-row-key="' + CSS.escape("session:" + id) + '"]')) {
        add(row, "identity");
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
    return modelLabel.test(label) || harnessLabel.test(label) || modelLabel.test(old) || harnessLabel.test(old);
  }
  if (attr === "data-harness-id" || attr === "data-row-key") {
    const row = el.closest("[data-row-key]");
    if (roots.has(el) || row && roots.has(row)) return true;
    if (attr !== "data-row-key") return false;
    const key = el.getAttribute(attr);
    for (const [node, scope] of roots) if (scope === "identity" && node.hasAttribute("data-conversation-session") && key === "session:" + node.getAttribute("data-conversation-session")) return true;
    return false;
  }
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
      if (refresh) {
        const next = collect(sub.surface);
        if (next.size !== sub.roots.size || [...next].some(([el, kind]) => sub.roots.get(el) !== kind)) {
          sub.roots = next;
          rebind = true;
          sub.deliver(selected);
          continue;
        }
      }
      if (selected.length) sub.deliver(selected);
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
function presentPicker(initial, host, select) {
  let current = initial;
  const chip = createTriggerBadge(initial.tiers);
  const slot = document.createElement("div");
  slot.className = "mtp-slot";
  let language = document.documentElement.lang;
  let bars;
  let badge;
  let panel;
  let slider;
  const marks = [];
  function update(next, nativeDelivery) {
    const active = document.activeElement;
    const restoreFocus = !!active && next.marks.some(([el, name]) => name === "hidden" && el.contains(active));
    if (next.modelKey !== current.modelKey || language !== document.documentElement.lang) {
      slider?.destroy();
      slider = void 0;
    }
    language = document.documentElement.lang;
    current = next;
    bars = attach(host, bars, chip.signal, next.chipParent, "prepend");
    badge = attach(host, badge, chip.badge, next.chipParent, "append");
    chip.update(next.tiers);
    let layout = false;
    if (next.sliderParent) {
      if (!slider) slider = createTierSlider({ model: next.tiers, disabled: next.busy, onCommit: select });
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
    for (let i = marks.length - 1; i >= 0; i--) {
      const [el, name] = marks[i];
      if (next.marks.some(([target, key]) => target === el && key === name)) continue;
      host.api.dom.unmark(el, name);
      marks.splice(i, 1);
    }
    for (const [el, name] of next.marks) {
      if (marks.some(([target, key]) => target === el && key === name)) continue;
      host.api.dom.mark(el, name);
      marks.push([el, name]);
    }
    if (layout) slider?.layout();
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
    dispose() {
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
    const previous = views.get(trigger)?.current;
    const next = scan().find((s) => s.trigger === trigger);
    if (!previous || !next?.sliderParent || next.modelKey !== previous.modelKey || next.sliderParent !== previous.sliderParent || next.busy || next.tiers.currentId === id) return;
    if (next.tiers.autoOption?.id === id || next.tiers.stops.some((tier) => tier.id === id)) next.selectTier(id);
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
        view = presentPicker(next, host, (id) => select(next.trigger, id));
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
  function schedule(records) {
    for (const record of records) pending.push(record);
    if (stopped || frame !== void 0) return;
    frame = requestAnimationFrame(() => {
      frame = void 0;
      const records2 = pending;
      pending = [];
      if (!stopped) sync(records2);
    });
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
