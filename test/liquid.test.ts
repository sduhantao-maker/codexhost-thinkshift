import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { withWaveMotion } from "../src/core/liquid";
import { createTierSlider } from "../src/core/slider";
import { normalizeTiers } from "../src/core/tiers";

it("moves both wave edges together at every column, with a seamless loop", () => {
  const sheet = readFileSync("src/core/styles.css", "utf8");
  const result = withWaveMotion(sheet);
  expect(result.startsWith(sheet)).toBe(true);
  const override = result.slice(sheet.length);
  expect(override).toContain("(prefers-reduced-motion: no-preference)");
  const image = /data:image\/svg\+xml,([^"]+)/.exec(override);
  const svg = new DOMParser().parseFromString(decodeURIComponent(image![1]!), "image/svg+xml");
  const poses = svg.querySelector("animate")!.getAttribute("values")!.split(";");
  expect(poses[0]).toBe(poses.at(-1));
  function columns(pose: string) {
    const [top, bottom] = pose.slice(1, -1).split("L").map(edge => {
      const values = edge.trim().split(/\s+/).map(Number);
      return new Map(values.flatMap((y, i) => i % 2 ? [[values[i - 1]!, y] as const] : []));
    });
    return [...top!].map(([x, y]) => ({ x, y, thickness: bottom!.get(x)! - y }));
  }
  const original = columns(poses[0]!);
  expect(original[0]!.thickness).toBeCloseTo(8);
  expect(original.at(-1)!.thickness).toBeCloseTo(26);
  let excursion = 0;
  for (const pose of poses) for (const [i, point] of columns(pose).entries()) {
    expect(point.x).toBe(original[i]!.x);
    expect(Math.abs(point.thickness - original[i]!.thickness)).toBeLessThan(0.021);
    expect(point.y).toBeGreaterThanOrEqual(0);
    expect(point.y + point.thickness).toBeLessThanOrEqual(28);
    excursion = Math.max(excursion, Math.abs(point.y - original[i]!.y));
  }
  expect(excursion).toBeGreaterThan(1);
});

it.each([
  ["GPT", ["low", "medium", "high", "xhigh", "max", "ultra"]],
  ["DeepSeek Web", ["Off", "Low", "High", "Max"].map(label => "native-label:" + label)],
  ["Gemini", ["low", "medium", "high"]],
] as const)("keeps one spectrum mounted while dragging across every %s tier and back", (_name, ids) => {
  const options = ids.map(id => ({ id, nativeLabel: id }));
  const commit = vi.fn();
  const slider = createTierSlider({ model: normalizeTiers(options, ids[0]), onCommit: commit });
  document.body.append(slider.el);
  const track = slider.el.querySelector<HTMLElement>("[role=slider]")!;
  const rail = slider.el.querySelector<HTMLElement>(".mtp-rail")!;
  const fill = slider.el.querySelector<HTMLElement>(".mtp-fill")!;
  const spectrum = fill.querySelector(":scope > .mtp-spectrum");
  const bounds = vi.spyOn(rail, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 0, 200, 34));
  const changes = new MutationObserver(() => {});
  changes.observe(fill, { childList: true, subtree: true });
  function send(type: string, x: number) {
    track.dispatchEvent(new PointerEvent(type, { pointerId: 1, button: 0, clientX: x, bubbles: true }));
  }
  try {
    expect(spectrum).not.toBeNull();
    send("pointerdown", 10);
    for (const id of [...ids, ...[...ids].reverse()]) {
      const index = options.findIndex(option => option.id === id);
      send("pointermove", 10 + 200 * index / (ids.length - 1));
      expect(slider.previewId).toBe(id);
      expect(slider.el.dataset.neutral).toBe("false");
      expect(fill.firstElementChild).toBe(spectrum);
    }
    expect(changes.takeRecords()).toHaveLength(0);
    send("pointercancel", 105);
    expect(commit).not.toHaveBeenCalled();
  } finally { changes.disconnect(); bounds.mockRestore(); slider.destroy(); }
});
