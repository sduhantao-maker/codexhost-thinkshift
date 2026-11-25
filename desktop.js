"use strict";
(() => {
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

  // src/adapters/desktop-codexhost.ts
  function menuFor(control, id) {
    if (control.getAttribute("aria-controls") !== id) return;
    const menu = document.getElementById(id);
    if (menu?.parentElement === document.body && menu.matches('[role="menu"][popover="manual"]')) return menu;
  }
  function isBusy(trigger) {
    return trigger.disabled || trigger.getAttribute("aria-busy") === "true";
  }
  function select(button2, menu, trigger) {
    if (button2 && menu.isConnected && menu.contains(button2) && trigger.isConnected && !isBusy(trigger) && !button2.disabled && button2.getAttribute("aria-checked") === "false") button2.click();
  }
  function readControl(root, warn) {
    if (root.hidden || root.style.display === "none" || !root.hasAttribute("data-catalog-signature")) return;
    const invalid = () => {
      warn();
      return void 0;
    };
    const composer = root.dataset.codexhostModelControl;
    const triggers = nativeChildren(root).filter((child) => child.matches('button[aria-haspopup="menu"][aria-controls]'));
    const trigger = triggers[0];
    if (!composer || triggers.length !== 1 || !(trigger instanceof HTMLButtonElement)) return invalid();
    if (trigger.hasAttribute("data-codexhost-retry-models")) return;
    const main = menuFor(trigger, composer + "-model-menu");
    if (!main) return invalid();
    const items = nativeChildren(main);
    const openModels = items.at(-1);
    if (!openModels?.matches('button[data-open-model-menu][role="menuitem"]')) return invalid();
    const models = menuFor(openModels, composer + "-model-submenu");
    if (!models) return invalid();
    if (items.length === 1) return;
    const [name, secondary, errorMark, ...extra] = nativeChildren(trigger);
    if (!name?.matches("span[title]") || !secondary?.matches("span[data-codexhost-model-thinking]") || !errorMark?.matches("span") || extra.length) return invalid();
    const heading = items[0];
    const divider = items.at(-2);
    if (!heading.matches('div[role="presentation"]') || !divider.matches('[role="separator"]')) return invalid();
    const options = [];
    const tierButtons = /* @__PURE__ */ new Map();
    let selected;
    for (const child of items.slice(1, -2)) {
      if (!(child instanceof HTMLButtonElement) || !child.matches('[role="menuitemradio"]')) return invalid();
      const id = child.dataset.thinkingOptionId;
      const text = nativeChildren(child)[0];
      const nativeLabel = text?.textContent?.trim();
      const checked = child.getAttribute("aria-checked");
      if (!id || !text?.matches("span") || !nativeLabel || tierButtons.has(id) || checked !== "true" && checked !== "false") return invalid();
      const option = { id, nativeLabel };
      if (checked === "true") {
        if (selected) return invalid();
        selected = option;
      }
      options.push(option);
      tierButtons.set(id, child);
    }
    if (!options.length) return invalid();
    if (options.length === 1 && options[0].id === "off") return;
    const modelButtons = /* @__PURE__ */ new Map();
    let currentModel;
    for (const row of nativeChildren(models).filter((child) => child.hasAttribute("data-codexhost-model-row"))) {
      const buttons = nativeChildren(row).filter((child) => child.matches('button[data-model-id][role="menuitemradio"]'));
      const button2 = buttons[0];
      if (buttons.length !== 1 || !(button2 instanceof HTMLButtonElement)) return invalid();
      const id = button2.dataset.modelId;
      const checked = button2.getAttribute("aria-checked");
      if (!id || modelButtons.has(id) || checked !== "false" && checked !== "true") return invalid();
      if (checked === "true") {
        if (currentModel) return invalid();
        currentModel = button2;
      }
      modelButtons.set(id, button2);
    }
    if (!currentModel || nativeChildren(currentModel)[0]?.getAttribute("title") !== name.getAttribute("title")) {
      return isBusy(trigger) ? void 0 : invalid();
    }
    const marks = [[errorMark, "tail"]];
    if (selected && secondary.textContent === selected.nativeLabel) marks.push([secondary, "hidden"]);
    const open = main.matches(":popover-open");
    if (open) {
      marks.push([main, "card"], [heading, "hidden"], [divider, "hidden"], [openModels, "row"]);
      for (const button2 of tierButtons.values()) marks.push([button2, "hidden"]);
    }
    if (models.matches(":popover-open")) {
      marks.push([models, "card"]);
      for (const button2 of modelButtons.values()) marks.push([button2, "row"]);
      const search = models.querySelector(':scope > div > input[type="search"]');
      const group = models.querySelector(':scope > div > div > [role="presentation"]');
      const header = search?.parentElement;
      if (header && group?.parentElement?.parentElement === header) marks.push([header, "header"]);
      if (search && !search.hasAttribute("hidden")) marks.push([search, "search"]);
      if (group) marks.push([group, "group"]);
    }
    const harnesses = Array.from(document.querySelectorAll("[data-codexhost-agent-control]")).filter((control) => control.dataset.codexhostAgentControl === composer);
    if (harnesses.length > 1) return invalid();
    const harnessId = harnesses[0]?.querySelector(":scope > button > span[data-agent]")?.getAttribute("data-agent");
    return {
      trigger,
      chipParent: trigger,
      modelKey: JSON.stringify([harnessId ?? "", currentModel.dataset.modelId]),
      marks,
      tiers: normalizeTiers(options, selected?.id),
      busy: isBusy(trigger),
      ...open && { sliderParent: main, focusFrom: [trigger, main, openModels, ...tierButtons.values()] },
      selectTier: (id) => select(tierButtons.get(id), main, trigger),
      selectModel: (id) => select(modelButtons.get(id), models, trigger)
    };
  }
  var readDesktopHarness = (warn) => {
    const snapshots = [];
    for (const root of document.querySelectorAll("div[data-codexhost-model-control]")) {
      if (root.closest(editorSelector)) continue;
      const snapshot = readControl(root, warn);
      if (snapshot) snapshots.push(snapshot);
    }
    return snapshots;
  };

  // src/adapters/desktop-native.ts
  var composerSelector = "[data-codex-composer-root]";
  var triggerSelector = 'button[aria-haspopup="menu"][data-composer-navigation-target="reasoning"]:is([data-selected-reasoning-effort], [data-codex-intelligence-trigger="true"])';
  var excluded = editorSelector + ', [hidden], [inert], [aria-hidden="true"], [role="log"], [data-codexhost-model-control]';
  var roleNames = /* @__PURE__ */ new Set(["menu", "group", "menuitem", "menuitemradio", "menuitemcheckbox", "radio", "slider", "separator", "button"]);
  var tags = /* @__PURE__ */ new Set(["div", "span", "button", "label", "ul", "li", "svg", "path", "p"]);
  var classNames = /* @__PURE__ */ new Set(["Menu", "ModelList", "SimpleView", "Root", "Track", "Tick", "TickRail", "Container", "ExplicitOption"]);
  var labels = /* @__PURE__ */ new Set([
    "Thinking effort",
    "Reasoning effort",
    "\u601D\u8003\u5F3A\u5EA6",
    "\u63A8\u7406\u5F3A\u5EA6",
    "None",
    "Off",
    "Minimal",
    "Low",
    "Medium",
    "High",
    "XHigh",
    "Extra High",
    "Max",
    "Ultra",
    "Ultracode",
    "Auto",
    "Default",
    "\u65E0",
    "\u5173",
    "\u6700\u4F4E",
    "\u4F4E",
    "\u4E2D",
    "\u9AD8",
    "\u6781\u9AD8",
    "\u6700\u5927",
    "\u6781\u81F4",
    "\u81EA\u52A8",
    "\u9ED8\u8BA4"
  ]);
  var tierIds = /* @__PURE__ */ new Set(["none", "off", "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "ultracode", "auto", "default", "provider-default", "enabled"]);
  function skeleton(menu) {
    let budget = 96;
    function walk(el, depth, inItem) {
      budget--;
      const role = el.getAttribute("role") ?? "";
      const attrs = {};
      if (role) attrs.role = roleNames.has(role) ? role : "other";
      for (const name of ["aria-busy", "aria-checked", "aria-pressed", "aria-disabled", "aria-expanded", "data-selected", "data-locked", "data-model-selected"]) {
        const value = el.getAttribute(name);
        if (value !== null) attrs[name] = value === "true" || value === "false" ? value : "present";
      }
      for (const name of ["data-reasoning-effort", "data-selected-reasoning-effort", "data-thinking-option-id"]) {
        const value = el.getAttribute(name);
        if (value !== null) attrs[name] = tierIds.has(value) ? value : "redacted";
      }
      for (const name of ["aria-controls", "aria-labelledby", "data-model-selection-label", "data-model-id", "data-model-picker-view", "data-reasoning-slider", "data-model-picker-power-slider"]) {
        if (el.hasAttribute(name)) attrs[name] = "present";
      }
      for (const name of ["aria-valuemin", "aria-valuemax", "aria-valuenow"]) {
        const value = el.getAttribute(name);
        if (value !== null) attrs[name] = /^(0|[1-9][0-9]?)$/u.test(value) ? value : "redacted";
      }
      const ariaLabel = el.getAttribute("aria-label");
      if (ariaLabel !== null) attrs["aria-label"] = labels.has(ariaLabel) ? ariaLabel : "redacted";
      const result = { tag: tags.has(el.localName) ? el.localName : "other" };
      if (Object.keys(attrs).length) result.attrs = attrs;
      if (el.classList.length) {
        result.classes = [...new Set(Array.from(el.classList, (token) => {
          const prefix = token.split("-", 1)[0];
          return classNames.has(prefix) ? prefix : "other";
        }))];
      }
      const item = inItem || role === "menuitem" || role === "menuitemradio" || role === "menuitemcheckbox";
      if (item && el.childNodes.length === 1 && el.firstChild instanceof Text && el.firstChild.length <= 24) {
        const text = el.firstChild.data.trim();
        if (labels.has(text) || tierIds.has(text)) result.label = text;
      }
      if (depth < 7) {
        for (const child of el.children) {
          if (!budget) break;
          if (!tags.has(child.localName) || child.matches(excluded + ', [role="textbox"], [contenteditable]')) continue;
          (result.children ??= []).push(walk(child, depth + 1, item));
        }
      }
      return result;
    }
    return walk(menu, 0, false);
  }
  function debugEnabled() {
    try {
      return localStorage.getItem("model-tier-picker:debug") === "1";
    } catch {
      return false;
    }
  }
  function createNativeProbe(save) {
    let lastOpen = /* @__PURE__ */ new WeakSet();
    let warned = false;
    return (warn) => {
      const open = /* @__PURE__ */ new WeakSet();
      for (const composer of document.querySelectorAll(composerSelector)) {
        const candidates = Array.from(composer.querySelectorAll(triggerSelector)).filter((trigger2) => !trigger2.closest(excluded) && trigger2.closest(composerSelector) === composer);
        if (candidates.length !== 1) continue;
        const trigger = candidates[0];
        if (trigger.disabled || trigger.getAttribute("aria-expanded") !== "true") continue;
        const id = trigger.getAttribute("aria-controls");
        if (!id || /\s/u.test(id)) continue;
        const menu = document.getElementById(id);
        if (!menu || !menu.matches('[role="menu"]') || menu.closest(excluded) || menu.contains(trigger)) continue;
        const owner = menu.closest(composerSelector);
        if (owner && owner !== composer) continue;
        const view = menu.querySelector('[role="group"][data-model-picker-view]');
        const mode = view?.getAttribute("data-model-picker-view");
        if (mode === "simple" && view?.querySelector("[data-model-picker-power-slider] span[data-selected]")) continue;
        if (mode === "advanced" && view?.querySelector('[role="menuitemradio"][aria-checked]') && view.querySelector("[data-model-selected], [data-model-picker-view-toggle]")) continue;
        if (!menu.childElementCount || menu.getAttribute("aria-busy") === "true") continue;
        if (!warned) {
          warned = true;
          warn();
        }
        if (!debugEnabled()) continue;
        open.add(menu);
        if (lastOpen.has(menu)) continue;
        const outline = skeleton(menu);
        console.debug("[model-tier-picker] nativePickerSkeleton", outline);
        if (save) void save({ nativePickerSkeleton: outline }).catch(() => {
          console.debug("[model-tier-picker] diagnostic storage unavailable");
        });
      }
      lastOpen = open;
      return [];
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
  function desktopDom(api) {
    return { api, observe: createPickerObserver(), mount(child, parent, position) {
      child.dataset.mtpOwned = "";
      api.dom.mount(child, parent, position);
      return { root: child, dispose: () => child.remove() };
    } };
  }
  function attach(host, mounted, child, parent, position) {
    if (mounted?.root.parentElement === parent && (mounted.root === child || child.parentElement === mounted.root)) return mounted;
    mounted?.dispose();
    return host.mount(child, parent, position);
  }
  function presentPicker(initial, host, select2) {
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
        if (!slider) slider = createTierSlider({ model: next.tiers, disabled: next.busy, onCommit: select2 });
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
    function select2(trigger, id) {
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
          view = presentPicker(next, host, (id) => select2(next.trigger, id));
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

  // src/desktop/entry.ts
  define({
    activate(api) {
      const host = desktopDom(api);
      const stopHarness = startPicker("A", readDesktopHarness, host);
      const storage = api.storage;
      const stopNative = startPicker("B", createNativeProbe(storage && ((values) => storage.set(values))), host);
      return () => {
        stopNative();
        stopHarness();
      };
    }
  });
})();
