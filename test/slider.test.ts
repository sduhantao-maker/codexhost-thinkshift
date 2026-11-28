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
  const bounds = vi.spyOn(rail, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 0, 200, 34));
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
  return { track, capture, release, bounds, send, click };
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
    expect(s.el.querySelector(".mtp-tier-badge")?.textContent).toBe("High");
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
    expect(s.el.querySelector(".mtp-tier-badge")?.textContent).toBe("Ultra");
    s.update(tiers(codex, "ultra"));
    expect(s.el.querySelector(".mtp-tier-badge")?.textContent).toBe("Ultra");
  });

  it("slows into each notch, holds briefly and smoothly releases in either direction", () => {
    const s = setup();
    const p = pointerSurface(s.el);
    const progress = () => parseFloat(s.el.style.getPropertyValue("--mtp-progress"));
    p.send("pointerdown", 35);
    expect(progress()).toBeCloseTo(7.5);
    const positions: number[] = [];
    for (let x = 35; x <= 75; x++) { p.send("pointermove", x); positions.push(progress()); }
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    const at = (x: number) => positions[x - 35]!;
    expect(at(48)).toBeCloseTo(14); // Outside the attraction zone.
    expect(at(53)).toBeGreaterThan(16.5);
    for (let x = 57; x <= 63; x++) expect(at(x)).toBe(20); // Both sides of Medium.
    expect(at(67)).toBeLessThan(23.5);
    expect(positions.at(-1)).toBeCloseTo(27.5);
    for (let x = 75; x >= 53; x--) { p.send("pointermove", x); expect(progress()).toBeCloseTo(at(x)); }
    expect(p.track.getAttribute("aria-valuenow")).toBe("1");
    expect(s.onPreview.mock.calls).toEqual([["medium"]]);
    expect(p.bounds).toHaveBeenCalledOnce();
    p.send("pointerup", 70);
    p.click(70);
    expect(progress()).toBe(20);
    expect(s.onCommit.mock.calls).toEqual([["medium"]]);
    s.destroy();
  });

  it.each([3, 6, 8])("gives all %i native stops a detent, including the endpoints", count => {
    const options = Array.from({ length: count }, (_, i) => "effort-" + i);
    const s = setup(options, options[0]);
    const p = pointerSurface(s.el);
    p.send("pointerdown", 20);
    for (let i = 0; i < count; i++) {
      const center = i / (count - 1);
      for (const dx of [-2, 2]) {
        p.send("pointermove", 20 + 200 * center + dx);
        expect(parseFloat(s.el.style.getPropertyValue("--mtp-progress"))).toBeCloseTo(100 * center);
      }
    }
    expect(s.onCommit).not.toHaveBeenCalled();
    s.destroy();
  });

  it("refreshes the hit area when the rail moves during a drag, and snaps even on a no-op drop", () => {
    const s = setup();
    const p = pointerSurface(s.el);
    p.send("pointerdown", 35);
    p.bounds.mockReturnValue(new DOMRect(100, 0, 200, 34));
    window.dispatchEvent(new Event("scroll"));
    p.send("pointermove", 110);
    expect(parseFloat(s.el.style.getPropertyValue("--mtp-progress"))).toBeCloseTo(4.67, 1);
    p.send("pointerup", 112);
    expect(s.el.style.getPropertyValue("--mtp-progress")).toBe("0%");
    expect(s.onPreview).not.toHaveBeenCalled();
    expect(s.onCommit).not.toHaveBeenCalled();
    s.destroy();
  });

  it.each(["pointercancel", "lostpointercapture", "blur", "Escape"])("restores the native value on %s", cancel => {
    const s = setup(codex, "medium");
    const p = pointerSurface(s.el);
    p.send("pointerdown", 60);
    p.send("pointermove", 220);
    p.send("pointerup", 220, 2);
    expect(s.onCommit).not.toHaveBeenCalled();
    expect(s.el.dataset.dragging).toBe("true");
    if (cancel === "Escape") key(p.track, cancel);
    else p.send(cancel, 220);
    p.send("pointerup", 220);
    p.click(220);
    expect(s.onCommit).not.toHaveBeenCalled();
    expect(s.el.dataset.dragging).toBeUndefined();
    expect(p.track.getAttribute("aria-valuenow")).toBe("1");
    expect(s.el.style.getPropertyValue("--mtp-progress")).toBe("20%");
    expect(s.onPreview.mock.calls).toEqual([["ultra"], ["medium"]]);
  });

  it("commits track clicks immediately, skipping the native current tier", () => {
    const s = setup(codex, "high");
    s.onCommit.mockImplementation((id: string) => s.update(tiers(codex, id)));
    const p = pointerSurface(s.el);
    p.send("pointerdown", 60);
    p.send("pointerup", 60);
    p.click(60);
    p.click(-20);
    p.click(20);
    p.click(220);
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

  it.each([["ultra", "Ultra"], ["low", "Low"]])("holds the request through an old busy snapshot, then displays native result %s", (id, label) => {
    vi.useFakeTimers();
    const s = setup();
    const p = pointerSurface(s.el);
    p.click(220);
    s.update(tiers(codex, "low"), true);
    expect(s.el.dataset.pending).toBe("true");
    expect(p.track.getAttribute("aria-disabled")).toBe("true");
    expect(s.el.style.getPropertyValue("--mtp-progress")).toBe("100%");
    s.update(tiers(codex, id), false);
    expect(s.el.dataset.pending).toBe("false");
    expect(s.el.querySelector(".mtp-tier-badge")?.textContent).toBe(label);
    expect(p.track.getAttribute("aria-disabled")).toBe("false");
    expect(vi.getTimerCount()).toBe(0);
    s.destroy();
  });

  it("expires the request on its original deadline even when the host is still busy", () => {
    vi.useFakeTimers();
    const s = setup();
    const p = pointerSurface(s.el);
    p.click(220);
    vi.advanceTimersByTime(2000);
    s.update(tiers(), true);
    vi.advanceTimersByTime(499);
    s.update(tiers(), true);
    expect(s.el.dataset.pending).toBe("true");
    vi.advanceTimersByTime(1);
    expect(s.el.dataset.pending).toBe("false");
    expect(s.el.style.getPropertyValue("--mtp-progress")).toBe("0%");
    expect(p.track.getAttribute("aria-disabled")).toBe("true");
    s.update(tiers(), false);
    expect(p.track.getAttribute("aria-disabled")).toBe("false");
    expect(vi.getTimerCount()).toBe(0);
    s.destroy();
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
    s.el.querySelector<HTMLButtonElement>(".mtp-auto")!.click();
    key(p.track, "End");
    key(p.track, "Enter");
    expect(s.onCommit).not.toHaveBeenCalled();
    s.update(tiers(ids), false);
    p.click(20);
    expect(s.onCommit.mock.calls).toEqual([["low"]]);
  });

  it("keeps auto outside the scale and accepts a new native value during commit", () => {
    const ids = ["auto", ...codex];
    const s = setup(ids, "auto");
    s.onCommit.mockImplementation((id: string) => s.update(tiers(ids, id)));
    expect(s.el.dataset.neutral).toBe("true");
    expect(trackIn(s.el).hasAttribute("aria-valuenow")).toBe(false);
    expect(trackIn(s.el).getAttribute("aria-valuetext")).toContain("自动");
    expect(trackIn(s.el).getAttribute("aria-valuemax")).toBe("5");
    expect(s.el.querySelector(".mtp-auto")?.getAttribute("aria-pressed")).toBe("true");
    pointerSurface(s.el).click(220);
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
    expect(track.getAttribute("aria-valuemax")).toBe("7");
    expect(track.getAttribute("aria-valuetext")).toBe("research");
    expect(s.el.dataset.extreme).toBe("false");
    s.update(tiers(["low", "medium", "high"], "medium"));
    expect(track.getAttribute("aria-valuemax")).toBe("2");
    s.update(tiers([]));
    expect(s.el.hidden).toBe(true);
    expect(trackIn(s.el)).toBeNull();
    expect(s.onCommit).not.toHaveBeenCalled();
  });

  it.each([
    ["DeepSeek", ["off", "low", "high", "max"], "Max"],
    ["Claude", ["off", "minimal", "low", "medium", "high", "xhigh", "ultracode"], "Ultracode"],
  ] as const)("previews the %s tier in the header without a label row, then restores it on cancellation", (_name, ids, highest) => {
    const s = setup([...ids], "low");
    const p = pointerSurface(s.el);
    const badge = s.el.querySelector(".mtp-header .mtp-tier-badge")!;
    expect(s.el.querySelector(".mtp-ticks, .mtp-tick")).toBeNull();
    expect(badge.textContent).toBe("Low");
    p.send("pointerdown", 220);
    expect(badge.textContent).toBe(highest);
    expect(p.track.getAttribute("aria-valuenow")).toBe(String(ids.length - 1));
    p.send("pointermove", 20);
    expect(badge.textContent).toBe("Off");
    p.send("pointercancel", 20);
    expect(badge.textContent).toBe("Low");
    expect(s.onCommit).not.toHaveBeenCalled();
    s.destroy();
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
