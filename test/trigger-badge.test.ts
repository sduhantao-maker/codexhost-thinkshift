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
    for (const [id, count, extreme] of [
      ["low", 1, false], ["high", 2, false], ["max", 3, false],
      ["ultra", 4, true], ["auto", 1, false],
    ] as const) {
      chip.update(normalizeTiers(options, id));
      expect(chip.signal.querySelectorAll("[data-lit=true]")).toHaveLength(count);
      expect(chip.signal.getAttribute("aria-hidden")).toBe("true");
      expect(chip.signal.dataset.extreme).toBe(String(extreme));
      expect(chip.badge.dataset.extreme).toBe(String(extreme));
      expect(chip.badge.textContent).toBe(extreme ? id : `· ${id}`);
    }
    [...chip.signal.children].forEach((bar, index) => expect(bar).toBe(originalBars[index]));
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
