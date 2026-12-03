import { createTierSlider } from "../core/slider";
import { createTriggerBadge } from "../core/trigger-badge";
import { ownSelector, type Marker, type PickerProbe, type PickerSnapshot } from "./types";
import { createPickerObserver, type Surface } from "./mutations";
import { keepWebTierFocus } from "./web-tier-focus";
import { trackWebChipSize } from "./web-chip-size";

type Position = "prepend" | "append";
export interface HostApi {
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
export interface Mounted { root: HTMLElement; dispose(): void }
export type HostMount = (child: HTMLElement, parent: HTMLElement, position: Position) => Mounted;
interface HostDom {
  api: HostApi;
  observe: ReturnType<typeof createPickerObserver>;
  mount: HostMount;
}
export function desktopDom(api: DesktopApi): HostDom {
  return { api, observe: createPickerObserver(), mount(child, parent, position) {
    child.dataset.mtpOwned = "";
    api.dom.mount(child, parent, position);
    return { root: child, dispose: () => child.remove() };
  } };
}
export function webDom(api: WebApi): HostDom {
  return { api, observe: createPickerObserver(), mount(child, parent, position) {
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

function waitForInitialPlacement(portal: HTMLElement, trigger: HTMLButtonElement, api: HostApi) {
  // ModelSelect places the card 8px above its trigger, with a 12px viewport inset.
  // Check its committed geometry; dispatching its scroll listener only schedules the React update.
  function placed() {
    const anchor = trigger.getBoundingClientRect();
    const height = portal.offsetHeight;
    return !height || !anchor.height ||
      Math.abs(portal.getBoundingClientRect().top - Math.max(12, anchor.top - 8 - height)) <= 1;
  }
  if (placed()) return;
  const nodes: HTMLElement[] = [portal];
  const anchors = new Set(Array.from(portal.querySelectorAll<HTMLElement>(":scope > [data-menu-material]"),
    surface => surface.style.getPropertyValue("--dsh-menu-anchor")).filter(Boolean));
  if (anchors.size) {
    for (const el of document.body.querySelectorAll<HTMLElement>(":scope > [data-menu-backing]")) {
      if (anchors.has(el.style.getPropertyValue("--dsh-menu-anchor"))) nodes.push(el);
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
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
    // An incompatible host must never leave its menu invisible.
    timer = setTimeout(reveal, 250);
  } catch (error) { reveal(); throw error; }
  return reveal;
}

function trackWebMenuSize(portal: HTMLElement, trigger: HTMLButtonElement, api: HostApi) {
  let width = -1, height = -1;
  let frame: number | undefined;
  let disposed = false;
  function dispose(restore = false) {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    reveal?.();
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    // The host can reclaim native marks immediately after aborting the extension.
    if (restore && current()) queueMicrotask(() => { if (current()) place(false); });
  }
  function current() {
    return trigger.isConnected && portal.parentElement === document.body && trigger.getAttribute("aria-expanded") === "true" &&
      trigger.getAttribute("aria-controls") === portal.id;
  }
  function place(force: boolean) {
    const w = portal.offsetWidth, h = portal.offsetHeight;
    if (!w || !h || (!force && w === width && h === height)) return;
    width = w; height = h;
    // ModelSelect's capturing scroll listener remeasures the anchor, viewport and submenu side.
    portal.dispatchEvent(new Event("scroll"));
  }
  function refresh(force = false) {
    if (disposed) return;
    if (current()) place(force); else dispose();
  }
  const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => {
    if (disposed) return;
    if (!current()) { dispose(); return; }
    if (frame !== undefined || (portal.offsetWidth === width && portal.offsetHeight === height)) return;
    frame = requestAnimationFrame(() => { frame = undefined; refresh(); });
  });
  observer?.observe(portal, { box: "border-box" });
  const reveal = waitForInitialPlacement(portal, trigger, api);
  refresh();
  return { portal, get disposed() { return disposed; }, refresh, dispose };
}

function presentPicker(initial: PickerSnapshot, host: HostDom, web: boolean, select: (id: string) => void) {
  let current = initial;
  const chip = createTriggerBadge(initial.tiers);
  const chipSize = web ? trackWebChipSize(initial.trigger, chip, host.api, host.mount) : undefined;
  // Desktop retains every mounted root until deactivation. Reuse this root when the popover reopens.
  const slot = document.createElement("div");
  slot.className = "mtp-slot";
  let language = document.documentElement.lang;
  let bars: Mounted | undefined;
  let badge: Mounted | undefined;
  let panel: Mounted | undefined;
  let slider: ReturnType<typeof createTierSlider> | undefined;
  let menuSize: ReturnType<typeof trackWebMenuSize> | undefined;
  let releaseFocus: (() => void) | undefined;
  const marks: [Element, Marker][] = [];

  function update(next: PickerSnapshot, nativeDelivery: boolean) {
    if (next.modelKey !== current.modelKey || next.webPortal !== current.webPortal) {
      releaseFocus?.(); releaseFocus = undefined;
    }
    const active = document.activeElement;
    const restoreFocus = !!active && next.marks.some(([el, name]) => name === "hidden" && el.contains(active));
    if (next.modelKey !== current.modelKey || language !== document.documentElement.lang) {
      slider?.destroy(); slider = undefined;
    }
    language = document.documentElement.lang;
    current = next;
    bars = attach(host, bars, chip.signal, next.chipParent, "prepend");
    badge = attach(host, badge, chip.group, next.chipParent, "append");
    chip.setModelName(next.modelLabel);
    let layout = false;
    if (next.sliderParent) {
      if (!slider) slider = createTierSlider({ model: next.tiers, disabled: next.busy, onCommit: select,
        onPreview: id => chip.update(current.tiers, id) });
      else if (nativeDelivery) slider.update(next.tiers, next.busy);
      layout = slot.firstChild !== slider.el || !panel || panel.root.parentElement !== next.sliderParent ||
        (panel.root !== slot && slot.parentElement !== panel.root);
      if (slot.firstChild !== slider.el) slot.replaceChildren(slider.el);
      panel = attach(host, panel, slot, next.sliderParent, "append");
    } else {
      panel?.dispose(); panel = undefined;
      slider?.destroy(); slider = undefined;
    }
    chip.update(next.tiers, slider?.previewId);
    chipSize?.update(next.webRoleName);
    let marksChanged = false;
    for (let i = marks.length - 1; i >= 0; i--) {
      const [el, name] = marks[i]!;
      if (next.marks.some(([target, key]) => target === el && key === name)) continue;
      host.api.dom.unmark(el, name); marks.splice(i, 1);
      marksChanged = true;
    }
    for (const [el, name] of next.marks) {
      if (marks.some(([target, key]) => target === el && key === name)) continue;
      host.api.dom.mark(el, name); marks.push([el, name]);
      marksChanged = true;
    }
    if (layout) slider?.invalidateRailBounds();
    if (next.webPortal !== menuSize?.portal || (next.webPortal && menuSize?.disposed)) {
      menuSize?.dispose();
      menuSize = next.webPortal ? trackWebMenuSize(next.webPortal, next.trigger, host.api) : undefined;
    } else if (layout || marksChanged) {
      // React may just have measured freshly rebuilt native rows before our marks were restored.
      menuSize?.refresh(true);
    }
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
    holdTierFocus(portal: HTMLElement) {
      releaseFocus?.();
      releaseFocus = keepWebTierFocus(current.trigger, portal, focusSlider,
        node => host.mount(node, document.body, "append").dispose, host.api.signal);
    },
    dispose() {
      releaseFocus?.();
      menuSize?.dispose(true);
      chipSize?.dispose();
      panel?.dispose(); slider?.destroy(); bars?.dispose(); badge?.dispose(); chip.destroy();
      if (!host.api.signal.aborted) for (const [el, name] of marks) host.api.dom.unmark(el, name);
      marks.length = 0;
    },
  };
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

export function startPicker(surface: Surface, probe: PickerProbe, host: HostDom) {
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
    const view = views.get(trigger);
    const previous = view?.current;
    const next = scan().find(s => s.trigger === trigger);
    if (!previous || !next?.sliderParent || next.modelKey !== previous.modelKey || next.sliderParent !== previous.sliderParent ||
        next.busy || next.tiers.currentId === id) return;
    if (next.tiers.autoOption?.id !== id && !next.tiers.stops.some(tier => tier.id === id)) return;
    const submitted = next.selectTier(id);
    if (submitted && next.webPortal) view?.holdTierFocus(next.webPortal);
  }
  function sync(records: readonly MutationRecord[]) {
    const snapshots = scan(records);
    const live = new Set(snapshots.map(snapshot => snapshot.trigger));
    for (const [trigger, view] of views) if (!live.has(trigger)) { view.dispose(); views.delete(trigger); }
    for (const next of snapshots) {
      let view = views.get(next.trigger);
      if (!view) {
        view = presentPicker(next, host, surface === "C", id => select(next.trigger, id));
        views.set(next.trigger, view);
      }
      try { view.update(next, changedNative(next, view.current, records)); }
      catch { view.dispose(); views.delete(next.trigger); warn(); }
    }
  }
  let unsubscribe: (() => void) | undefined;
  function schedule(records: MutationRecord[], beforePaint = false) {
    for (const record of records) pending.push(record);
    if (stopped) return;
    function flush() {
      frame = undefined;
      const records = pending;
      pending = [];
      if (!stopped) sync(records);
    }
    if (beforePaint) {
      if (frame !== undefined) cancelAnimationFrame(frame);
      flush();
    } else if (frame === undefined) frame = requestAnimationFrame(flush);
  }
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
    stopped = true; unsubscribe?.();
    if (frame !== undefined) cancelAnimationFrame(frame);
    pending = []; document.removeEventListener("keydown", keyboard, true);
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
