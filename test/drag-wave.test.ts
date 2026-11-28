import { afterEach, expect, it, vi } from "vitest";
import { createDragWave } from "../src/core/drag-wave";

function setup() {
  let now = 100, nextId = 0;
  const frames = new Map<number, FrameRequestCallback>();
  const reduced = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => reduced);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frames.set(++nextId, fn); return nextId; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  function tick(ms: number) {
    now += ms;
    const due = [...frames.values()]; frames.clear();
    for (const fn of due) fn(now);
  }
  function slider() {
    const fill = document.createElement("div");
    fill.style.setProperty("--mtp-wave-columns", Array(41).fill("8 20").join(" "));
    document.body.append(fill);
    const rect = vi.spyOn(fill, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 160, 28));
    const abort = new AbortController();
    const wave = createDragWave(fill, abort.signal);
    const path = fill.querySelector("clipPath path")!;
    function points() {
      const [top, bottom] = path.getAttribute("d")!.slice(1, -1).split("L");
      const parse = (edge: string) => {
        const n = edge.split(" ").map(Number);
        return new Map(n.flatMap((y, i) => i % 2 ? [[n[i-1]!, y] as const] : []));
      };
      return { top: parse(top!), bottom: parse(bottom!) };
    }
    return { wave, abort, fill, path, points, rect };
  }
  return { slider, tick, reduced, frames, rail: new DOMRect(0, 0, 300, 34) };
}

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("draws different waves at the same location and time after opposite approaches", () => {
  const { slider, tick, frames, rail } = setup();
  const a = slider(), b = slider();
  for (const s of [a, b]) s.wave.begin(60, rail);
  a.wave.move(86); b.wave.move(160);
  tick(32);
  a.wave.move(120); b.wave.move(120);
  tick(16);
  const forward = a.points(), reversed = b.points();
  expect(Math.max(...[...forward.top].map(([x, y]) => Math.abs(y - reversed.top.get(x)!)))).toBeGreaterThan(1);
  for (const [x, y] of forward.top) expect(forward.bottom.get(x)! - y).toBeCloseTo(12, 2);
  expect(a.rect).toHaveBeenCalledOnce();
  expect(b.rect).toHaveBeenCalledOnce();
  expect(frames.size).toBe(2);
  a.abort.abort(); b.abort.abort();
  expect(frames.size).toBe(0);
});

it("preserves wavelength in rail pixels at different fill widths", () => {
  const { slider, tick, rail } = setup();
  const short = slider(), long = slider();
  short.wave.begin(120, rail); long.wave.begin(200, rail);
  short.wave.move(160); long.wave.move(240);
  tick(16);
  const shortWave = short.points().top, longWave = long.points().top;
  for (const x of [12, 48, 84, 120, 156]) expect(shortWave.get(x)).toBe(longWave.get(x));
  expect(shortWave.get(80)).not.toBe(longWave.get(120)); // The same relative midpoint can have different heights.
  short.abort.abort(); long.abort.abort();
});

it("hands off to the idle mask on hold or release, and clears immediately on cancellation or reduced motion", () => {
  const { slider, tick, rail, frames, reduced } = setup();
  const s = slider();
  s.wave.begin(40, rail); s.wave.move(100);
  for (let i = 0; i < 4; i++) tick(16);
  const before = Number(s.fill.style.getPropertyValue("--mtp-drag-blend"));
  expect(before).toBeGreaterThan(0.8);
  s.wave.end(); tick(16);
  const releasing = Number(s.fill.style.getPropertyValue("--mtp-drag-blend"));
  expect(releasing).toBeGreaterThan(0); expect(releasing).toBeLessThan(before);
  for (let i = 0; i < 15; i++) tick(16);
  expect(s.fill.hasAttribute("data-wave-drag")).toBe(false);
  expect(frames.size).toBe(0);
  s.wave.begin(90, rail); s.wave.move(125); tick(16);
  for (let i = 0; i < 20; i++) tick(16);
  expect(frames.size).toBe(0); // Paused, pointer still captured.
  s.wave.move(130); tick(16);
  expect(s.fill.hasAttribute("data-wave-drag")).toBe(true);
  s.wave.cancel();
  expect(s.fill.hasAttribute("data-wave-drag")).toBe(false);
  s.wave.begin(90, rail); s.wave.move(115); tick(16);
  reduced.matches = true; reduced.dispatchEvent(new Event("change"));
  expect(frames.size).toBe(0);
  s.wave.begin(40, rail); s.wave.move(80); tick(16);
  expect(frames.size).toBe(0);
  expect(s.fill.hasAttribute("data-wave-drag")).toBe(false);
  s.abort.abort();
});
