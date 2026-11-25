// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTierSlider } from "../src/core/slider";
import { normalizeTiers } from "../src/core/tiers";

const codex = ["low", "medium", "high", "xhigh", "max", "ultra"];
function tiers(ids = codex, currentId = ids[0]) {
  return normalizeTiers(ids.map(id => ({ id, nativeLabel: id })), currentId);
}

function setup(ids = codex, currentId = ids[0]) {
  const onPreview = vi.fn();
  const onCommit = vi.fn();
  const slider = createTierSlider({ model: tiers(ids, currentId), locale: "zh-CN", onPreview, onCommit });
  document.body.append(slider.el);
  return { ...slider, onPreview, onCommit };
}

function trackIn(el: HTMLElement) {
  return el.querySelector<HTMLElement>('[role="slider"]')!;
}

function pointerSurface(el: HTMLElement) {
  const track = trackIn(el);
  const rail = el.querySelector<HTMLElement>(".mtp-rail")!;
  vi.spyOn(rail, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 0, 200, 34));
  const captured = new Set<number>();
  const capture = vi.fn((id: number) => captured.add(id));
  const release = vi.fn((id: number) => captured.delete(id));
  Object.assign(track, {
    setPointerCapture: capture, hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: release,
  });
  function send(type: string, x: number, id = 1) {
    track.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, bubbles: true }));
  }
  function click(x: number) {
    track.dispatchEvent(new MouseEvent("click", { clientX: x, bubbles: true, detail: 1 }));
  }
  return { track, capture, release, send, click };
}

function key(track: HTMLElement, value: string) {
  const event = new KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true });
  track.dispatchEvent(event);
  return event;
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("tier slider", () => {
  it("uses the native order and localized ARIA label, range, and value", () => {
    const s = setup(codex, "high");
    const track = trackIn(s.el);
    expect(track.tabIndex).toBe(0);
    expect(track.getAttribute("aria-label")).toBe("思考强度");
    expect(track.getAttribute("aria-valuemin")).toBe("0");
    expect(track.getAttribute("aria-valuemax")).toBe("5");
    expect(track.getAttribute("aria-valuenow")).toBe("2");
    expect(track.getAttribute("aria-valuetext")).toBe("高：多步拆解，适合复杂工程问题。");
    expect(s.el.style.getPropertyValue("--mtp-progress")).toBe("40%");
  });

  it("previews across stops and clamps captured pointers; release and the ensuing click submit once", () => {
    const s = setup();
    const p = pointerSurface(s.el);
    p.send("pointerdown", 20);
    expect(p.capture).toHaveBeenCalledWith(1);
    p.send("pointermove", 100);
    expect(s.el.querySelector(".mtp-tier-badge")?.textContent).toBe("high");
    expect(s.el.style.getPropertyValue("--mtp-progress")).toBe("40%");
    p.send("pointermove", 2000);
    expect(s.el.dataset.extreme).toBe("true");
    expect(p.track.getAttribute("aria-valuenow")).toBe("5");
    expect(s.el.querySelector(".mtp-description")?.textContent).toBe("最高强度推理，耗时与额度消耗显著增加。");
    expect(s.onPreview).toHaveBeenCalledWith("ultra");
    expect(s.onCommit).not.toHaveBeenCalled();
    p.send("pointerup", 220);
    p.click(220);
    expect(p.release).toHaveBeenCalledWith(1);
    expect(s.onCommit.mock.calls).toEqual([["ultra"]]);
    expect(s.el.querySelector(".mtp-tier-badge")?.textContent).toBe("ultra");
    s.update(tiers(codex, "ultra"));
    expect(s.el.querySelector(".mtp-tier-badge")?.textContent).toBe("ultra");
  });

  it.each(["pointercancel", "lostpointercapture"])("restores the native value on %s", cancel => {
    const s = setup(codex, "medium");
    const p = pointerSurface(s.el);
    p.send("pointerdown", 60);
    p.send("pointermove", 220);
    p.send("pointerup", 220, 2);
    expect(s.onCommit).not.toHaveBeenCalled();
    expect(s.el.dataset.dragging).toBe("true");
    p.send(cancel, 220);
    p.send("pointerup", 220);
    p.click(220);
    expect(s.onCommit).not.toHaveBeenCalled();
    expect(s.el.dataset.dragging).toBeUndefined();
    expect(p.track.getAttribute("aria-valuenow")).toBe("1");
    expect(s.onPreview.mock.calls).toEqual([["ultra"], ["medium"]]);
  });

  it("commits independent track and label clicks immediately, skipping the native current tier", () => {
    const s = setup(codex, "high");
    s.onCommit.mockImplementation((id: string) => s.update(tiers(codex, id)));
    const p = pointerSurface(s.el);
    p.send("pointerdown", 60);
    p.send("pointerup", 60);
    p.click(60);
    p.click(-20);
    const ticks = s.el.querySelectorAll<HTMLButtonElement>(".mtp-tick");
    ticks[0]!.click();
    ticks[5]!.click();
    expect(s.onCommit.mock.calls).toEqual([["medium"], ["low"], ["ultra"]]);
  });

  it("debounces arrows for 400 ms and implements Home, End, Enter and Space", () => {
    vi.useFakeTimers();
    const s = setup(codex, "medium");
    s.onCommit.mockImplementation((id: string) => s.update(tiers(codex, id)));
    const track = trackIn(s.el);
    expect(key(track, "ArrowRight").defaultPrevented).toBe(true);
    vi.advanceTimersByTime(350);
    key(track, "ArrowUp");
    vi.advanceTimersByTime(399);
    expect(s.onCommit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(s.onCommit.mock.calls).toEqual([["xhigh"]]);
    key(track, "End");
    key(track, "ArrowLeft");
    key(track, "Enter");
    key(track, "ArrowDown");
    key(track, "Home");
    key(track, " ");
    vi.advanceTimersByTime(400);
    expect(s.onCommit.mock.calls).toEqual([["xhigh"], ["max"], ["low"]]);
  });

  it("holds the requested value, suppresses a second submission, and accepts an unchanged native snapshot", () => {
    vi.useFakeTimers();
    const s = setup();
    const p = pointerSurface(s.el);
    p.click(220);
    expect(p.track.getAttribute("aria-valuenow")).toBe("5");
    expect(p.track.getAttribute("aria-disabled")).toBe("true");
    p.send("pointerdown", 100);
    p.send("pointerup", 100);
    p.click(220);
    key(p.track, "Enter");
    expect(s.onCommit.mock.calls).toEqual([["ultra"]]);
    s.update(tiers(codex, "low"));
    expect(p.track.getAttribute("aria-valuenow")).toBe("0");
    expect(p.track.getAttribute("aria-disabled")).toBe("false");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("waits up to 2.5 seconds and cancels the pending timer on destroy", () => {
    vi.useFakeTimers();
    const s = setup();
    const p = pointerSurface(s.el);
    p.click(220);
    vi.advanceTimersByTime(2499);
    expect(p.track.getAttribute("aria-valuenow")).toBe("5");
    vi.advanceTimersByTime(1);
    expect(p.track.getAttribute("aria-valuenow")).toBe("0");
    p.click(220);
    expect(s.onCommit).toHaveBeenCalledTimes(2);
    s.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores an unchanged native snapshot while dragging, and cancels an old gesture on model change", () => {
    const s = setup();
    const p = pointerSurface(s.el);
    p.send("pointerdown", 220);
    s.update(tiers(codex));
    expect(s.el.dataset.extreme).toBe("true");
    expect(trackIn(s.el)).toBe(p.track);
    s.update(tiers(["low", "medium", "high"], "medium"));
    p.send("pointerup", 220);
    p.click(220);
    expect(s.onCommit).not.toHaveBeenCalled();
    expect(s.el.querySelectorAll(".mtp-tick")).toHaveLength(3);
    expect(p.track.getAttribute("aria-valuemax")).toBe("2");
    expect(p.track.getAttribute("aria-valuenow")).toBe("1");
  });

  it("blocks every input path while busy and cancels a pending keyboard submission", () => {
    vi.useFakeTimers();
    const ids = ["auto", ...codex];
    const s = setup(ids);
    const p = pointerSurface(s.el);
    key(p.track, "End");
    s.update(tiers(ids), true);
    expect(p.track.getAttribute("aria-disabled")).toBe("true");
    vi.advanceTimersByTime(400);
    p.send("pointerdown", 220);
    p.send("pointerup", 220);
    p.click(220);
    s.el.querySelector<HTMLButtonElement>(".mtp-tick")!.click();
    s.el.querySelector<HTMLButtonElement>(".mtp-auto")!.click();
    key(p.track, "End");
    key(p.track, "Enter");
    expect(s.onCommit).not.toHaveBeenCalled();
    s.update(tiers(ids), false);
    s.el.querySelector<HTMLButtonElement>(".mtp-tick")!.click();
    expect(s.onCommit.mock.calls).toEqual([["low"]]);
  });

  it("keeps auto outside the scale and accepts a new native value during commit", () => {
    const ids = ["auto", ...codex];
    const s = setup(ids, "auto");
    s.onCommit.mockImplementation((id: string) => s.update(tiers(ids, id)));
    expect(s.el.dataset.neutral).toBe("true");
    expect(trackIn(s.el).hasAttribute("aria-valuenow")).toBe(false);
    expect(trackIn(s.el).getAttribute("aria-valuetext")).toContain("自动");
    expect(s.el.querySelectorAll(".mtp-tick")).toHaveLength(6);
    expect(s.el.querySelector(".mtp-auto")?.getAttribute("aria-pressed")).toBe("true");
    s.el.querySelectorAll<HTMLButtonElement>(".mtp-tick")[5]!.click();
    expect(s.el.dataset.extreme).toBe("true");
    s.el.querySelector<HTMLButtonElement>(".mtp-auto")!.click();
    expect(s.el.dataset.neutral).toBe("true");
    expect(s.onCommit.mock.calls).toEqual([["ultra"], ["auto"]]);
  });

  it("exposes an unknown native selection as text and restores numeric ARIA on a known stop", () => {
    const s = setup(codex, "unlisted");
    const track = trackIn(s.el);
    expect(track.hasAttribute("aria-valuenow")).toBe(false);
    expect(track.getAttribute("aria-valuetext")).toBe("unlisted");
    s.update(tiers(codex, "low"));
    expect(track.getAttribute("aria-valuenow")).toBe("0");
  });

  it("renders an empty, static, or auto-plus-static control according to the available tiers", () => {
    const s = setup([]);
    expect(s.el.hidden).toBe(true);
    expect(trackIn(s.el)).toBeNull();
    s.update(tiers(["off"]));
    expect(s.el.hidden).toBe(false);
    expect(trackIn(s.el)).toBeNull();
    expect(s.el.querySelector<HTMLButtonElement>(".mtp-static")?.disabled).toBe(true);
    s.update(tiers(["off", "auto"], "auto"));
    expect(trackIn(s.el)).toBeNull();
    s.el.querySelector<HTMLButtonElement>(".mtp-static")!.click();
    expect(s.onCommit.mock.calls).toEqual([["off"]]);
    s.update(tiers(["auto"]));
    expect(trackIn(s.el)).toBeNull();
    expect(s.el.querySelector(".mtp-auto")).not.toBeNull();
    expect(s.el.querySelector(".mtp-static")).toBeNull();
  });

  it("switches between eight native stops, three stops, and no stops without inventing tiers", () => {
    const ids = ["off", "minimal", "low", "medium", "high", "xhigh", "max", "research"];
    const s = setup(ids, "research");
    const track = trackIn(s.el);
    expect(s.el.querySelectorAll(".mtp-tick")).toHaveLength(8);
    expect(track.getAttribute("aria-valuemax")).toBe("7");
    expect(track.getAttribute("aria-valuetext")).toBe("research：该模型的最高档位，耗时与额度消耗更高。");
    expect(s.el.dataset.extreme).toBe("false");
    s.update(tiers(["low", "medium", "high"], "medium"));
    expect(track.getAttribute("aria-valuemax")).toBe("2");
    expect(s.el.querySelectorAll(".mtp-tick")).toHaveLength(3);
    s.update(tiers([]));
    expect(s.el.hidden).toBe(true);
    expect(trackIn(s.el)).toBeNull();
    expect(s.onCommit).not.toHaveBeenCalled();
  });

  it("staggers only on a text collision, including after a same-width native remount", () => {
    let measure = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { measure = callback; }
      observe() {}
      disconnect = disconnect;
    });
    let gap = 42;
    const createRange = document.createRange.bind(document);
    const rects = vi.spyOn(document, "createRange").mockImplementation(() => {
      const range = createRange();
      range.getBoundingClientRect = () => {
        const tick = range.commonAncestorContainer as HTMLElement;
        const width = tick.textContent === "Ultracode" ? 60 : 16;
        return new DOMRect(Number(tick.dataset.index) * gap - width / 2, 0, width, 16);
      };
      return range;
    });
    const s = setup(["off", "minimal", "low", "medium", "high", "xhigh", "max"]);
    try {
      const ticks = s.el.querySelector<HTMLElement>(".mtp-ticks")!;
      Object.defineProperty(ticks, "clientWidth", { get: () => gap * 6 });
      measure();
      expect(ticks.dataset.staggered).toBe("false");
      gap = 36;
      s.el.remove();
      s.update(tiers(["off", "low", "medium", "high", "xhigh", "max", "ultracode"]));
      document.body.append(s.el);
      // Same-width reattachment need not produce another ResizeObserver entry.
      s.layout();
      expect(ticks.dataset.staggered).toBe("true");
      gap = 55;
      measure();
      expect(ticks.dataset.staggered).toBe("false");
    } finally {
      s.destroy();
      rects.mockRestore();
      vi.unstubAllGlobals();
    }
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("leaves Escape to the host and tears down listeners, pending commits and mounted nodes", () => {
    vi.useFakeTimers();
    const s = setup();
    const track = trackIn(s.el);
    key(track, "End");
    expect(key(track, "Escape").defaultPrevented).toBe(false);
    expect(track.getAttribute("aria-valuenow")).toBe("0");
    key(track, "End");
    s.destroy();
    expect(s.el.isConnected).toBe(false);
    key(track, "Enter");
    vi.advanceTimersByTime(400);
    expect(s.onCommit).not.toHaveBeenCalled();
  });
});
