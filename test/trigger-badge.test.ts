// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { normalizeTiers } from "../src/core/tiers";
import { createTriggerBadge } from "../src/core/trigger-badge";

const options = ["low", "medium", "high", "xhigh", "max", "ultra", "auto"]
  .map(id => ({ id, nativeLabel: id }));

describe("composer signal and badge", () => {
  it("retains its nodes as the native tier changes", () => {
    const chip = createTriggerBadge(normalizeTiers(options, "low"));
    const originalBars = [...chip.signal.children];
    for (const [id, label, count, extreme] of [
      ["low", "Low", 1, false], ["high", "High", 2, false], ["max", "Max", 3, false],
      ["ultra", "Ultra", 4, true], ["auto", "Auto", 1, false],
    ] as const) {
      chip.update(normalizeTiers(options, id));
      expect(chip.signal.querySelectorAll("[data-lit=true]")).toHaveLength(count);
      expect(chip.signal.getAttribute("aria-hidden")).toBe("true");
      expect(chip.signal.dataset.extreme).toBe(String(extreme));
      expect(chip.badge.dataset.extreme).toBe(String(extreme));
      expect(chip.badge.textContent).toBe(label);
    }
    [...chip.signal.children].forEach((bar, index) => expect(bar).toBe(originalBars[index]));
  });

  it.each([3, 6, 7, 8])("distinguishes all %i stops by their native order, including custom ids", count => {
    const stops = Array.from({ length: count }, (_, i) => ({ id: "custom-" + i, nativeLabel: String(i) }));
    const confirmed = normalizeTiers(stops, stops[0]!.id);
    const chip = createTriggerBadge(confirmed);
    for (const [i, option] of stops.entries()) {
      chip.update(confirmed, option.id);
      expect(chip.signal.dataset.tone).toBe("tier");
      expect(Number(chip.signal.style.getPropertyValue("--mtp-tier-level"))).toBe(i / (count - 1));
      expect(chip.badge.style.getPropertyValue("--mtp-tier-level")).toBe("0");
      expect(chip.badge.textContent).toBe(stops[0]!.nativeLabel);
    }
    chip.update(normalizeTiers(stops, stops.at(-1)!.id));
    expect(chip.badge.style.getPropertyValue("--mtp-tier-level")).toBe("1");
    expect(chip.badge.textContent).toBe(stops.at(-1)!.nativeLabel);
    chip.destroy();
  });

  it.each([
    [["none", "auto"], "none", "off", "0", "· None"],
    [["off", "auto"], "off", "off", "0", "· Off"],
    [["provider-default"], "provider-default", "auto", "0", "Provider-default"],
    [["high"], "high", "tier", "0.5", "High"],
    [["low"], "stale", "unknown", "0", "· Stale"],
  ] as const)("classifies %j with selection %s", (ids, id, tone, level, label) => {
    const chip = createTriggerBadge(normalizeTiers(ids.map(id => ({ id, nativeLabel: id })), id));
    for (const el of [chip.signal, chip.badge]) {
      expect(el.dataset.tone).toBe(tone);
      expect(el.style.getPropertyValue("--mtp-tier-level")).toBe(level);
    }
    expect(chip.signal.hidden).toBe(false);
    expect(chip.badge.textContent).toBe(label);
    chip.destroy();
  });

  it.each([
    ["High", 0.4, "tier", "0.4", 2], ["Off", 0, "off", "0", 1], ["Studio", undefined, "unranked", "0.5", 0],
  ] as const)("colors a closed %s chip without a verified list (estimate %s)", (label, estimate, tone, level, bars) => {
    const chip = createTriggerBadge({ stops: [], currentIndex: -1, extreme: false, triggerLabel: label,
      ...(estimate !== undefined && { estimate }) });
    for (const el of [chip.signal, chip.badge]) {
      expect(el.dataset.tone).toBe(tone);
      expect(el.style.getPropertyValue("--mtp-tier-level")).toBe(level);
      expect(el.dataset.extreme).toBe("false");
    }
    expect(chip.signal.querySelectorAll("[data-lit=true]")).toHaveLength(bars);
    expect(chip.badge.textContent).toBe(label);
    chip.destroy();
  });

  it("hides empty controls and removes both owned mount points on teardown", () => {
    const chip = createTriggerBadge(normalizeTiers([], "high"));
    document.body.append(chip.signal, chip.badge);
    expect(chip.signal.hidden).toBe(true);
    expect(chip.badge.hidden).toBe(true);
    chip.destroy();
    expect(chip.signal.isConnected).toBe(false);
    expect(chip.badge.isConnected).toBe(false);
  });
});
