import { createTierSlider } from "../core/slider";
import { createTriggerBadge } from "../core/trigger-badge";
import { ownSelector, type Marker, type PickerProbe, type PickerSnapshot } from "./types";

type Position = "prepend" | "append";
interface HostApi {
  signal: AbortSignal;
  track(dispose: () => void): void;
  dom: { mark(el: Element, name: string): void; unmark(el: Element, name: string): void };
}
export interface DesktopApi extends HostApi {
  dom: HostApi["dom"] & { mount(node: Element, parent: Element, position: Position): void };
  storage?: { set(values: Record<string, unknown>): Promise<unknown> };
}
export interface WebApi extends HostApi {
  dom: HostApi["dom"] & {
    mount(parent: HTMLElement, position: Position): { container: HTMLElement; dispose(): void } | undefined;
  };
}
interface Mounted { root: HTMLElement; dispose(): void }
interface HostDom {
  api: HostApi;
  mount(child: HTMLElement, parent: HTMLElement, position: Position): Mounted;
}
export function desktopDom(api: DesktopApi): HostDom {
  return { api, mount(child, parent, position) {
    child.dataset.mtpOwned = "";
    api.dom.mount(child, parent, position);
    return { root: child, dispose: () => child.remove() };
  } };
}
export function webDom(api: WebApi): HostDom {
  return { api, mount(child, parent, position) {
    const result = api.dom.mount(parent, position);
    if (!result) throw new Error("Unavailable extension mount");
    child.dataset.mtpOwned = "";
    result.container.classList.add("mtp-mount");
    result.container.append(child);
    return { root: result.container, dispose: result.dispose };
  } };
}

function attach(host: HostDom, mounted: Mounted | undefined, child: HTMLElement, parent: HTMLElement, position: Position) {
  if (mounted?.root.parentElement === parent && (mounted.root === child || child.parentElement === mounted.root)) return mounted;
  mounted?.dispose();
  return host.mount(child, parent, position);
}

function presentPicker(initial: PickerSnapshot, host: HostDom, select: (id: string) => void) {
  let current = initial;
  const chip = createTriggerBadge(initial.tiers);
  // Desktop retains every mounted root until deactivation. Reuse this root when the popover reopens.
  const slot = document.createElement("div");
  slot.className = "mtp-slot";
  let language = document.documentElement.lang;
  let bars: Mounted | undefined;
  let badge: Mounted | undefined;
  let panel: Mounted | undefined;
  let slider: ReturnType<typeof createTierSlider> | undefined;
  const marks: [Element, Marker][] = [];

  function update(next: PickerSnapshot, nativeDelivery: boolean) {
    const active = document.activeElement;
    const restoreFocus = !!active && next.marks.some(([el, name]) => name === "hidden" && el.contains(active));
    if (next.modelKey !== current.modelKey || language !== document.documentElement.lang) {
      slider?.destroy(); slider = undefined;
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
      layout = slot.firstChild !== slider.el || !panel || panel.root.parentElement !== next.sliderParent ||
        (panel.root !== slot && slot.parentElement !== panel.root);
      if (slot.firstChild !== slider.el) slot.replaceChildren(slider.el);
      panel = attach(host, panel, slot, next.sliderParent, "append");
    } else {
      panel?.dispose(); panel = undefined;
      slider?.destroy(); slider = undefined;
    }
    for (let i = marks.length - 1; i >= 0; i--) {
      const [el, name] = marks[i]!;
      if (next.marks.some(([target, key]) => target === el && key === name)) continue;
      host.api.dom.unmark(el, name); marks.splice(i, 1);
    }
    for (const [el, name] of next.marks) {
      if (marks.some(([target, key]) => target === el && key === name)) continue;
      host.api.dom.mark(el, name); marks.push([el, name]);
    }
    if (layout) slider?.layout();
    if (restoreFocus) focusSlider();
  }

  function focusSlider() {
    const target = slider?.el.querySelector<HTMLElement>('.mtp-track, .mtp-auto:not(:disabled), .mtp-static:not(:disabled)');
    if (!target?.isConnected) return false;
    target.focus({ preventScroll: true });
    return document.activeElement === target;
  }

  return {
    update, focusSlider, get current() { return current; },
    dispose() {
      panel?.dispose(); slider?.destroy(); bars?.dispose(); badge?.dispose(); chip.destroy();
      if (!host.api.signal.aborted) for (const [el, name] of marks) host.api.dom.unmark(el, name);
      marks.length = 0;
    },
  };
}

function elementOf(node: Node) { return node instanceof Element ? node : node.parentElement; }

// Child removals from a native parent matter even when native reconciliation removed only our mount.
function relevant(record: MutationRecord) {
  const target = elementOf(record.target);
  if (!target) return false;
  if (target.closest(ownSelector)) {
    return record.type === "childList" && target.matches(".mtp-mount, .mtp-slot") && record.removedNodes.length > 0;
  }
  if (record.type === "childList" && !record.removedNodes.length && record.addedNodes.length) {
    return Array.from(record.addedNodes).some(node => !(node instanceof Element && node.matches(ownSelector)));
  }
  return record.type !== "attributes" || !record.attributeName?.startsWith("data-cx-model-tier-picker-") &&
    !record.attributeName?.startsWith("data-cx-ext-model-tier-picker-");
}

function changedNative(next: PickerSnapshot, old: PickerSnapshot, records: readonly MutationRecord[]) {
  if (old.busy !== next.busy || old.tiers.currentId !== next.tiers.currentId || old.sliderParent !== next.sliderParent ||
      old.tiers.autoOption?.id !== next.tiers.autoOption?.id || old.tiers.autoOption?.nativeLabel !== next.tiers.autoOption?.nativeLabel ||
      old.tiers.stops.length !== next.tiers.stops.length ||
      old.tiers.stops.some((tier, i) => tier.id !== next.tiers.stops[i]?.id || tier.nativeLabel !== next.tiers.stops[i]?.nativeLabel)) return true;
  // A real (possibly unchanged) host delivery can reject an optimistic commit. Unrelated page mutations cannot.
  return records.some(r => (next.trigger.contains(r.target) || next.sliderParent?.contains(r.target) ||
    next.marks.some(([n, name]) => name === "hidden" && n.contains(r.target))) &&
    !(r.type === "childList" && Array.from(r.removedNodes).length && !r.addedNodes.length &&
      Array.from(r.removedNodes).every(n => n instanceof Element && n.matches(ownSelector))));
}

export function startPicker(surface: "A" | "B" | "C", probe: PickerProbe, host: HostDom) {
  const views = new Map<HTMLButtonElement, ReturnType<typeof presentPicker>>();
  let frame: number | undefined;
  let pending: MutationRecord[] = [];
  let stopped = false;
  let warned = false;
  function warn() {
    if (warned) return;
    warned = true;
    console.warn(`[model-tier-picker] adapter ${surface}: unrecognised picker`);
  }
  function scan(records?: readonly MutationRecord[]) {
    try { return probe(warn, records); } catch { warn(); return []; }
  }
  function select(trigger: HTMLButtonElement, id: string) {
    if (stopped || !trigger.isConnected) return;
    const previous = views.get(trigger)?.current;
    const next = scan().find(s => s.trigger === trigger);
    if (!previous || !next?.sliderParent || next.modelKey !== previous.modelKey || next.sliderParent !== previous.sliderParent ||
        next.busy || next.tiers.currentId === id) return;
    if (next.tiers.autoOption?.id === id || next.tiers.stops.some(tier => tier.id === id)) next.selectTier(id);
  }
  function sync(records: readonly MutationRecord[]) {
    const snapshots = scan(records);
    const live = new Set(snapshots.map(snapshot => snapshot.trigger));
    for (const [trigger, view] of views) if (!live.has(trigger)) { view.dispose(); views.delete(trigger); }
    for (const next of snapshots) {
      let view = views.get(next.trigger);
      if (!view) {
        view = presentPicker(next, host, id => select(next.trigger, id));
        views.set(next.trigger, view);
      }
      try { view.update(next, changedNative(next, view.current, records)); }
      catch { view.dispose(); views.delete(next.trigger); warn(); }
    }
  }
  const observer = new MutationObserver(records => {
    for (const r of records) if (relevant(r)) pending.push(r);
    if (stopped || !pending.length || frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      const records = pending;
      pending = [];
      if (!stopped) sync(records);
    });
  });
  function keyboard(e: KeyboardEvent) {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey ||
        !["ArrowUp", "ArrowDown", "Tab"].includes(e.key) || !(e.target instanceof Element)) return;
    for (const { current, focusSlider } of views.values()) {
      if (current.busy || !current.sliderParent || !current.focusFrom?.includes(e.target) || !focusSlider()) continue;
      e.preventDefault(); e.stopPropagation(); return;
    }
  }
  function stop() {
    if (stopped) return;
    stopped = true; observer.disconnect();
    if (frame !== undefined) cancelAnimationFrame(frame);
    pending = []; document.removeEventListener("keydown", keyboard, true);
    for (const view of views.values()) view.dispose();
    views.clear();
    host.api.signal.removeEventListener("abort", stop);
  }
  if (!host.api.signal.aborted) {
    host.api.track(stop);
    host.api.signal.addEventListener("abort", stop, { once: true });
    document.addEventListener("keydown", keyboard, true);
    sync([]);
    observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true, attributeOldValue: true,
      attributeFilter: ["aria-checked", "aria-expanded", "aria-controls", "aria-busy", "aria-disabled", "aria-label", "aria-haspopup",
        "hidden", "disabled", "role", "title", "id", "style", "lang", "popover", "data-state", "data-agent", "data-harness-id",
        "data-conversation-session", "data-row-key", "src", "data-model-picker-power-slider", "data-selected-reasoning-effort",
        "data-catalog-signature", "data-thinking-option-id", "data-model-id", "data-codexhost-model-control",
        "data-codexhost-model-thinking", "data-composer-navigation-target", "data-codex-intelligence-trigger", "data-composer-card"],
    });
  }
  return stop;
}
