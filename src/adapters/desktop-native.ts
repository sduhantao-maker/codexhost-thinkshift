import type { PickerProbe } from "./types";

const composerSelector = "[data-codex-composer-root]";
const triggerSelector = 'button[aria-haspopup="menu"][data-composer-navigation-target="reasoning"]:is([data-selected-reasoning-effort], [data-codex-intelligence-trigger="true"])';
const excluded = '[hidden], [inert], [aria-hidden="true"], [contenteditable]:not([contenteditable="false"]), [role="log"], [data-codexhost-model-control]';
const roleNames = new Set(["menu", "group", "menuitem", "menuitemradio", "menuitemcheckbox", "radio", "slider", "separator", "button"]);
const tags = new Set(["div", "span", "button", "label", "ul", "li", "svg", "path", "p"]);
const classNames = new Set(["Menu", "ModelList", "SimpleView", "Root", "Track", "Tick", "TickRail", "Container", "ExplicitOption"]);
const labels = new Set([
  "Thinking effort", "Reasoning effort", "思考强度", "推理强度",
  "None", "Off", "Minimal", "Low", "Medium", "High", "XHigh", "Extra High", "Max", "Ultra", "Ultracode", "Auto", "Default",
  "无", "关", "最低", "低", "中", "高", "极高", "最大", "极致", "自动", "默认",
]);
const tierIds = new Set(["none", "off", "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "ultracode", "auto", "default", "provider-default", "enabled"]);

interface Outline {
  tag: string;
  attrs?: Record<string, string>;
  classes?: string[];
  label?: string;
  children?: Outline[];
}

// Scan only an already-associated native picker. Unknown names, free text and identifiers never leave the DOM.
function skeleton(menu: Element) {
  let budget = 96;
  function walk(el: Element, depth: number, inItem: boolean): Outline {
    budget--;
    const role = el.getAttribute("role") ?? "";
    const attrs: Record<string, string> = {};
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
    const result: Outline = { tag: tags.has(el.localName) ? el.localName : "other" };
    if (Object.keys(attrs).length) result.attrs = attrs;
    if (el.classList.length) {
      result.classes = [...new Set(Array.from(el.classList, token => {
        const prefix = token.split("-", 1)[0]!;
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
  try { return localStorage.getItem("model-tier-picker:debug") === "1"; }
  catch { return false; }
}

export function createNativeProbe(save?: (values: Record<string, unknown>) => Promise<unknown>): PickerProbe {
  let lastOpen = new WeakSet<Element>();
  let warned = false;
  return warn => {
    const open = new WeakSet<Element>();
    for (const composer of document.querySelectorAll(composerSelector)) {
      const candidates = Array.from(composer.querySelectorAll<HTMLButtonElement>(triggerSelector))
        .filter(trigger => !trigger.closest(excluded) && trigger.closest(composerSelector) === composer);
      if (candidates.length !== 1) continue;
      const trigger = candidates[0]!;
      if (trigger.disabled || trigger.getAttribute("aria-expanded") !== "true") continue;
      const id = trigger.getAttribute("aria-controls");
      if (!id || /\s/u.test(id)) continue;
      const menu = document.getElementById(id);
      if (!menu || !menu.matches('[role="menu"]') || menu.closest(excluded) || menu.contains(trigger)) continue;
      const owner = menu.closest(composerSelector);
      if (owner && owner !== composer) continue;
      // Build 158 exposes model + effort presets here, not one actionable button per effort.
      const view = menu.querySelector('[role="group"][data-model-picker-view]');
      const mode = view?.getAttribute("data-model-picker-view");
      if (mode === "simple" && view?.querySelector("[data-model-picker-power-slider] span[data-selected]")) continue;
      if (mode === "advanced" && view?.querySelector('[role="menuitemradio"][aria-checked]') &&
        view.querySelector('[data-model-selected], [data-model-picker-view-toggle]')) continue;
      if (!menu.querySelector('[role="menuitem"], [role="menuitemradio"], [role="slider"], [data-model-picker-power-slider]')) continue;
      if (!warned) { warned = true; warn(); }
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
