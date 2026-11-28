import { badgeLabel, description, resolveLocale, shortLabel, type Locale } from "./i18n";
import type { TierModel } from "./tiers";
import { applyTierTone } from "./trigger-badge";
import { createDragWave } from "./drag-wave";

interface SliderOptions {
  model: TierModel;
  disabled?: boolean;
  locale?: Locale;
  onPreview?(id: string | undefined): void;
  onCommit(id: string): void;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, part: string) {
  const el = document.createElement(tag);
  el.className = `mtp-${part}`;
  return el;
}

function button(part: string) {
  const el = element("button", part);
  el.type = "button";
  return el;
}

function sameOptions(a: TierModel, b: TierModel) {
  return a.autoOption?.id === b.autoOption?.id &&
    a.autoOption?.nativeLabel === b.autoOption?.nativeLabel &&
    a.stops.length === b.stops.length &&
    a.stops.every((option, index) => option.id === b.stops[index]?.id &&
      option.nativeLabel === b.stops[index]?.nativeLabel);
}

// A short flat center and a smooth shoulder give each stop a detent in screen pixels.
// Farther from the stop, the thumb tracks the pointer one to one.
function detentPosition(fraction: number, width: number, stops: number) {
  const interval = width / (stops - 1);
  const center = Math.round(fraction * (stops - 1)) / (stops - 1);
  const distance = (fraction - center) * width;
  const radius = Math.min(12, interval * .28);
  const hold = Math.min(3.5, radius * .38);
  if (Math.abs(distance) >= radius) return fraction;
  if (Math.abs(distance) <= hold) return center;
  const t = (Math.abs(distance) - hold) / (radius - hold);
  return center + (fraction - center) * t * t * (3 - 2 * t);
}

export function createTierSlider(options: SliderOptions) {
  const locale = options.locale ?? resolveLocale();
  const zh = locale === "zh-CN";
  const el = element("div", "slider");
  const header = element("div", "header");
  const title = element("span", "title");
  title.textContent = zh ? "思考强度" : "Thinking effort";
  const badge = element("span", "tier-badge");
  header.append(title, badge);
  const auto = button("auto");
  auto.textContent = zh ? "自动" : "Auto";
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
  let pointer: number | undefined;
  let railBounds: DOMRect | undefined;
  let keyTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingCommit: ReturnType<typeof setTimeout> | undefined;
  let ignorePointerClick = false;

  function locked() {
    return disabled || pendingCommit !== undefined;
  }

  function invalidateRailBounds() { railBounds = undefined; }
  const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(invalidateRailBounds);
  resize?.observe(rail);
  window.addEventListener("scroll", invalidateRailBounds, { capture: true, passive: true, signal });
  window.addEventListener("resize", invalidateRailBounds, { passive: true, signal });

  function buildStops() {
    const count = model.stops.length;
    el.hidden = !count && !model.autoOption;
    const parts: HTMLElement[] = [header];
    if (model.autoOption) parts.push(auto);
    if (count === 1) {
      single.textContent = shortLabel(model.stops[0]!, locale);
      parts.push(single);
    } else if (count > 1) {
      track.setAttribute("aria-valuemax", String(count - 1));
      parts.push(track);
    }
    el.style.setProperty("--mtp-stops", String(count));
    // Let the browser wrap every possible description at this menu's actual width.
    // They share one grid cell, so previewing a different tier cannot resize the panel.
    const choices = model.autoOption ? [...model.stops, model.autoOption] : model.stops;
    const descriptions = new Set(choices.map(option => description(option, locale)).filter(Boolean));
    copyArea.hidden = descriptions.size === 0;
    copySize.replaceChildren(...Array.from(descriptions, text => {
      const sample = document.createElement("span");
      sample.textContent = text;
      return sample;
    }));
    el.replaceChildren(...parts, copyArea);
  }

  function paint() {
    const index = model.stops.findIndex(option => option.id === previewId);
    const selectedAuto = !!model.autoOption && model.autoOption.id === previewId;
    const option = selectedAuto ? model.autoOption : model.stops[index];
    const neutralText = zh ? "未选择档位" : "No tier selected";
    const label = option ? shortLabel(option, locale) : previewId || neutralText;
    const text = option ? description(option, locale) : "";
    badge.textContent = badgeLabel(previewId, option);
    badge.hidden = !previewId;
    details.textContent = text;
    details.hidden = !text;
    applyTierTone(el, model, previewId, index);
    el.dataset.neutral = String(index < 0);
    el.dataset.pending = String(pendingCommit !== undefined);
    auto.setAttribute("aria-pressed", String(selectedAuto));
    auto.disabled = locked() || !!model.autoOption?.disabled;
    single.setAttribute("aria-pressed", String(index === 0));
    single.disabled = locked() || index === 0 || !!model.stops[0]?.disabled;
    if (index < 0) track.removeAttribute("aria-valuenow");
    else track.setAttribute("aria-valuenow", String(index));
    track.setAttribute("aria-valuetext", text && text !== label ? `${label}${zh ? "：" : ": "}${text}` : label);
    track.setAttribute("aria-disabled", String(locked()));
  }

  function positionThumb(fraction?: number) {
    if (fraction === undefined) {
      const index = model.stops.findIndex(option => option.id === previewId);
      fraction = Math.max(0, index) / Math.max(1, model.stops.length - 1);
    }
    el.style.setProperty("--mtp-progress", `${fraction * 100}%`);
  }

  function preview(id = model.currentId, fraction?: number) {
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
    keyTimer = undefined;
  }

  function commit(id: string | undefined) {
    clearKeyTimer();
    if (locked() || id === undefined) return;
    const target = model.autoOption?.id === id ? model.autoOption : model.stops.find(option => option.id === id);
    if (!target || target.disabled) { preview(model.currentId); return; }
    preview(id);
    if (id === model.currentId) return;

    // The native click can acknowledge synchronously, including by returning its old value.
    function rollback() {
      clearTimeout(pendingCommit);
      pendingCommit = undefined;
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

  function atPointer(event: MouseEvent) {
    const bounds = railBounds ?? rail.getBoundingClientRect();
    if (pointer !== undefined) railBounds = bounds;
    const { left, width } = bounds;
    if (width <= 0) return;
    return Math.min(1, Math.max(0, (event.clientX - left) / width));
  }

  function nearestStop(fraction: number) {
    return model.stops[Math.round(fraction * (model.stops.length - 1))];
  }

  function followPointer(event: PointerEvent) {
    const fraction = atPointer(event);
    if (fraction === undefined || !railBounds) return;
    const x = fraction * railBounds.width;
    if (event.type === "pointerdown") dragWave.begin(x, railBounds);
    else dragWave.move(x);
    const stop = nearestStop(fraction);
    const display = stop?.disabled ? fraction : detentPosition(fraction, railBounds.width, model.stops.length);
    preview(stop?.id, display);
  }

  function release() {
    const id = pointer;
    pointer = undefined;
    railBounds = undefined;
    delete el.dataset.dragging;
    if (id !== undefined && track.hasPointerCapture?.(id)) track.releasePointerCapture(id);
  }

  track.addEventListener("pointerdown", event => {
    if (locked() || pointer !== undefined || event.button !== 0) return;
    event.preventDefault();
    track.focus({ preventScroll: true });
    clearKeyTimer();
    pointer = event.pointerId;
    ignorePointerClick = false;
    track.setPointerCapture?.(pointer);
    el.dataset.dragging = "true";
    followPointer(event);
  }, { signal });
  track.addEventListener("pointermove", event => {
    if (pointer !== event.pointerId) return;
    followPointer(event);
  }, { signal });
  track.addEventListener("pointerup", event => {
    if (pointer !== event.pointerId) return;
    const fraction = atPointer(event);
    const id = fraction === undefined ? previewId : nearestStop(fraction)?.id;
    ignorePointerClick = true;
    if (fraction !== undefined && railBounds) dragWave.move(fraction * railBounds.width);
    dragWave.end();
    release();
    commit(id);
  }, { signal });
  function cancelGesture() {
    if (pointer === undefined && keyTimer === undefined) return;
    dragWave.cancel();
    if (pointer !== undefined) {
      ignorePointerClick = true;
      release();
    }
    clearKeyTimer();
    preview(model.currentId);
  }
  function cancelPointer(event: PointerEvent) {
    if (pointer === event.pointerId) cancelGesture();
  }
  track.addEventListener("pointercancel", cancelPointer, { signal });
  track.addEventListener("lostpointercapture", cancelPointer, { signal });
  track.addEventListener("blur", cancelGesture, { signal });
  window.addEventListener("blur", cancelGesture, { signal });
  track.addEventListener("click", event => {
    if (!ignorePointerClick && pointer === undefined && !locked()) {
      const fraction = atPointer(event);
      if (fraction !== undefined) commit(nearestStop(fraction)?.id);
    }
    ignorePointerClick = false;
  }, { signal });
  auto.addEventListener("click", () => commit(model.autoOption?.id), { signal });
  single.addEventListener("click", () => commit(model.stops[0]?.id), { signal });

  track.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      cancelGesture();
      return; // The native menu handles dismissal.
    }
    if (locked() || pointer !== undefined) return;
    let index = model.stops.findIndex(option => option.id === previewId);
    switch (event.key) {
      case "ArrowLeft": case "ArrowDown": index--; break;
      case "ArrowRight": case "ArrowUp": index++; break;
      case "Home": index = 0; break;
      case "End": index = model.stops.length - 1; break;
      case "Enter": case " ":
        event.preventDefault();
        event.stopPropagation();
        commit(previewId);
        return;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    index = Math.min(model.stops.length - 1, Math.max(index, 0));
    preview(model.stops[index]!.id);
    clearKeyTimer();
    keyTimer = setTimeout(() => commit(previewId), 400);
  }, { signal });

  function update(next: TierModel, busy = disabled) {
    const changed = !sameOptions(model, next);
    const availabilityChanged = model.autoOption?.disabled !== next.autoOption?.disabled ||
      model.stops.some((option, i) => option.disabled !== next.stops[i]?.disabled);
    if (signal.aborted || (pendingCommit === undefined && !changed && !availabilityChanged && model.currentId === next.currentId && busy === disabled)) return;
    // The host reports its previous value while sending the native selection.
    if (pendingCommit !== undefined && !changed && busy && model.currentId === next.currentId) {
      disabled = true;
      return;
    }
    if (changed || pointer !== undefined || next.currentId !== previewId) dragWave.cancel();
    clearTimeout(pendingCommit);
    pendingCommit = undefined;
    clearKeyTimer();
    if (pointer !== undefined) ignorePointerClick = true;
    release();
    model = next;
    disabled = busy;
    if (changed) buildStops();
    showNativeValue();
  }

  buildStops();
  showNativeValue();
  return {
    el, update, invalidateRailBounds, get previewId() { return previewId; },
    destroy() {
      listeners.abort();
      resize?.disconnect();
      clearTimeout(pendingCommit);
      pendingCommit = undefined;
      clearKeyTimer();
      release();
      el.remove();
    },
  };
}
