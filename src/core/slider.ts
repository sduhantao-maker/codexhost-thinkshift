import { description, resolveLocale, shortLabel, type Locale } from "./i18n";
import { isExtremeId, type TierModel } from "./tiers";

interface SliderOptions {
  model: TierModel;
  disabled?: boolean;
  locale?: Locale;
  onPreview?(id: string): void;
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
  let pointer: number | undefined;
  let keyTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingCommit: ReturnType<typeof setTimeout> | undefined;
  let ignorePointerClick = false;

  function locked() {
    return disabled || pendingCommit !== undefined;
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
  // Both rows retain the same horizontal positions, so measuring also works after a wrap.
  const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measureTicks);
  resize?.observe(ticks);
  document.fonts?.addEventListener("loadingdone", measureTicks, { signal });

  function buildStops() {
    const count = model.stops.length;
    el.hidden = !count && !model.autoOption;
    const parts: HTMLElement[] = [header];
    if (model.autoOption) parts.push(auto);
    if (count === 1) {
      single.textContent = shortLabel(model.stops[0]!, locale);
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
      // The slider exposes the same values and descriptions to assistive technology.
      ticks.setAttribute("aria-hidden", "true");
      track.setAttribute("aria-valuemax", String(count - 1));
      parts.push(track, ticks);
    }
    el.style.setProperty("--mtp-stops", String(count));
    el.replaceChildren(...parts, details);
  }

  function paint() {
    const count = model.stops.length;
    const index = model.stops.findIndex(option => option.id === previewId);
    const selectedAuto = !!model.autoOption && model.autoOption.id === previewId;
    const option = selectedAuto ? model.autoOption : model.stops[index];
    const neutralText = zh ? "未选择档位" : "No tier selected";
    const label = option ? shortLabel(option, locale) : previewId || neutralText;
    const text = option ? description(option, index, count, locale) : "";
    badge.textContent = previewId?.toLowerCase() ?? "";
    badge.hidden = !previewId;
    details.textContent = text;
    details.hidden = !text;
    el.dataset.extreme = String(index >= 0 && isExtremeId(option!.id));
    el.dataset.neutral = String(index < 0);
    el.style.setProperty("--mtp-progress", `${count > 1 ? Math.max(index, 0) / (count - 1) * 100 : 0}%`);
    auto.setAttribute("aria-pressed", String(selectedAuto));
    auto.disabled = locked();
    single.setAttribute("aria-pressed", String(index === 0));
    single.disabled = locked() || !model.autoOption;
    if (index < 0) track.removeAttribute("aria-valuenow");
    else track.setAttribute("aria-valuenow", String(index));
    track.setAttribute("aria-valuetext", text ? `${label}${zh ? "：" : ": "}${text}` : label);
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
    if (id !== undefined) options.onPreview?.(id);
  }

  function clearKeyTimer() {
    clearTimeout(keyTimer);
    keyTimer = undefined;
  }

  function commit(id: string | undefined) {
    clearKeyTimer();
    if (locked() || id === undefined) return;
    preview(id);
    if (id === model.currentId) return;

    // The native click can acknowledge synchronously, including by returning its old value.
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

  function atPointer(event: MouseEvent) {
    const { left, width } = rail.getBoundingClientRect();
    if (width <= 0) return;
    const fraction = Math.min(1, Math.max(0, (event.clientX - left) / width));
    return model.stops[Math.round(fraction * (model.stops.length - 1))]?.id;
  }

  function release() {
    const id = pointer;
    pointer = undefined;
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
    const id = atPointer(event);
    if (id !== undefined) preview(id);
  }, { signal });
  track.addEventListener("pointermove", event => {
    if (pointer !== event.pointerId) return;
    const id = atPointer(event);
    if (id !== undefined) preview(id);
  }, { signal });
  track.addEventListener("pointerup", event => {
    if (pointer !== event.pointerId) return;
    const id = atPointer(event) ?? previewId;
    ignorePointerClick = true;
    release();
    commit(id);
  }, { signal });
  function cancelPointer(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    ignorePointerClick = true;
    release();
    preview(model.currentId);
  }
  track.addEventListener("pointercancel", cancelPointer, { signal });
  track.addEventListener("lostpointercapture", cancelPointer, { signal });
  track.addEventListener("click", event => {
    if (!ignorePointerClick && pointer === undefined) commit(atPointer(event));
    ignorePointerClick = false;
  }, { signal });
  ticks.addEventListener("click", event => {
    const tick = event.target instanceof Element && event.target.closest("button");
    if (tick) commit(model.stops[Number(tick.dataset.index)]?.id);
  }, { signal });
  auto.addEventListener("click", () => commit(model.autoOption?.id), { signal });
  single.addEventListener("click", () => commit(model.stops[0]?.id), { signal });

  track.addEventListener("keydown", event => {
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
      case "Escape":
        clearKeyTimer();
        preview(model.currentId);
        return; // The native menu handles dismissal.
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
    if (signal.aborted || (pendingCommit === undefined && !changed && model.currentId === next.currentId && busy === disabled)) return;
    clearTimeout(pendingCommit);
    pendingCommit = undefined;
    clearKeyTimer();
    if (pointer !== undefined) ignorePointerClick = true;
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
    el, update, layout: measureTicks,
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
