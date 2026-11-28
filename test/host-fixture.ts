import type { DesktopApi, WebApi } from "../src/adapters/runtime";

// Reclaim in host order: abort, run tracked teardowns, then restore owned marks and nodes.
function hostFixture(prefix: string) {
  const abort = new AbortController();
  const callbacks = new Set<() => void>();
  const nodes = new Set<Element>();
  const original = new Map<Element, Map<string, string | null>>();
  const unmark = (el: Element, name: string) => {
    const saved = original.get(el);
    if (!saved?.has(name)) return;
    const previous = saved.get(name);
    if (previous == null) el.removeAttribute(prefix + name);
    else el.setAttribute(prefix + name, previous);
    saved.delete(name);
    if (!saved.size) original.delete(el);
  };
  const marks = {
    mark(el: Element, name: string) {
      const saved = original.get(el) ?? new Map<string, string | null>();
      if (!saved.has(name)) saved.set(name, el.getAttribute(prefix + name));
      original.set(el, saved); el.setAttribute(prefix + name, "");
    },
    unmark(el: Element, name: string) { abort.signal.throwIfAborted(); unmark(el, name); },
  };
  return {
    nodes, marks,
    base: { signal: abort.signal, track(fn: () => void) { callbacks.add(fn); } },
    reclaim() {
      abort.abort();
      for (const fn of callbacks) fn();
      callbacks.clear();
      for (const el of nodes) el.remove();
      nodes.clear();
      for (const [el, names] of original) for (const name of names.keys()) unmark(el, name);
    },
  };
}
export function desktopHarness() {
  const f = hostFixture("data-cx-model-tier-picker-");
  const api: DesktopApi = { ...f.base, dom: { ...f.marks, mount(el, parent, position) {
    f.nodes.add(el); parent[position](el);
  } } };
  return { api, reclaim: f.reclaim };
}
export function webHarness() {
  const f = hostFixture("data-cx-ext-model-tier-picker-");
  const api: WebApi = { ...f.base, dom: { ...f.marks, mount(parent, position) {
    const container = document.createElement("div");
    container.setAttribute("data-cx-web-ext-mount", "model-tier-picker"); parent[position](container); f.nodes.add(container);
    return { container, dispose() { container.remove(); f.nodes.delete(container); } };
  } } };
  return { api, reclaim: f.reclaim };
}

export function pressSliderKeys(container: ParentNode, ...keys: string[]) {
  const track = container.querySelector<HTMLElement>('[role="slider"]')!;
  for (const key of keys) {
    track.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  }
}
