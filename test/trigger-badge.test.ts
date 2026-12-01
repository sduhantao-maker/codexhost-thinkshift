// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeTiers } from "../src/core/tiers";
import { createTriggerBadge } from "../src/core/trigger-badge";

const styles = readFileSync("src/core/styles.css", "utf8");
const options = ["low", "medium", "high", "xhigh", "max", "ultra", "auto"]
  .map(id => ({ id, nativeLabel: id }));

afterEach(() => {
  document.body.replaceChildren();
  document.head.replaceChildren();
  document.body.removeAttribute("data-phone");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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
    document.body.append(chip.signal, chip.group);
    expect(chip.signal.hidden).toBe(true);
    expect(chip.badge.hidden).toBe(true);
    expect(chip.name.hidden).toBe(true);
    expect(chip.shortName.hidden).toBe(true);
    chip.destroy();
    expect(chip.signal.isConnected).toBe(false);
    expect(chip.group.isConnected).toBe(false);
    expect(chip.badge.isConnected).toBe(false);
  });

  it("renders canonical full and phone-short model names as aria-hidden siblings before the badge", () => {
    const chip = createTriggerBadge(normalizeTiers(options, "max"));
    document.body.append(chip.group);
    chip.setModelName("openai-codex / gpt-5.6-luna~fast");
    expect(chip.name.textContent).toBe("GPT-5.6 Luna (Fast)");
    expect(chip.shortName.textContent).toBe("5.6 Luna (Fast)");
    expect(chip.name.hidden).toBe(false);
    expect(chip.shortName.hidden).toBe(false);
    expect(chip.name.getAttribute("aria-hidden")).toBe("true");
    expect(chip.shortName.getAttribute("aria-hidden")).toBe("true");
    expect([...chip.group.children]).toEqual([chip.name, chip.shortName, chip.badge]);

    chip.setModelName("claude-team / claude-opus-4-5-20251101");
    expect(chip.name.textContent).toBe("Opus 4.5");
    expect(chip.shortName.textContent).toBe("Opus 4.5");

    chip.setModelName(undefined);
    expect(chip.name.textContent).toBe("");
    expect(chip.shortName.textContent).toBe("");
    expect(chip.name.hidden).toBe(true);
    expect(chip.shortName.hidden).toBe(true);
    chip.destroy();
  });

  it("stacks the short name over a compact tier pill on phones while keeping desktop single-line", () => {
    const style = document.createElement("style");
    style.textContent = styles;
    document.head.append(style);

    const host = document.createElement("div");
    const chip = createTriggerBadge(normalizeTiers(options, "ultra"));
    chip.setModelName("GPT-6.2-Astra");
    host.append(chip.signal, chip.group);
    document.body.append(host);

    expect(chip.group.dataset.phoneLayout).toBeUndefined();
    // Desktop remains single-line: display:contents group, canonical full name, 6px pill padding.
    expect(getComputedStyle(chip.group).display).toBe("contents");
    expect(getComputedStyle(chip.name).display).not.toBe("none");
    expect(getComputedStyle(chip.shortName).display).toBe("none");
    expect(getComputedStyle(chip.badge).paddingLeft).toBe("6px");

    // Phone switches the group to a vertically centered two-line column.
    host.setAttribute("data-phone", "");
    const groupCss = getComputedStyle(chip.group);
    expect(groupCss.display).toBe("inline-flex");
    expect(groupCss.flexDirection).toBe("column");
    expect(groupCss.alignItems).toBe("flex-start");
    expect(groupCss.justifyContent).toBe("center");
    expect(groupCss.gap).toBe("1px");
    expect(groupCss.minWidth).toBe("0px");

    const nameCss = getComputedStyle(chip.shortName);
    expect(nameCss.display).toBe("block");
    expect(nameCss.maxWidth).toBe("100px");
    expect(nameCss.fontSize).toBe("12.5px");
    expect(nameCss.lineHeight).toBe("15px");
    expect(nameCss.textOverflow).toBe("ellipsis");

    const badgeCss = getComputedStyle(chip.badge);
    expect(badgeCss.fontSize).toBe("10px");
    expect(badgeCss.lineHeight).toBe("12px");
    expect(badgeCss.maxWidth).toBe("100%");
    expect(badgeCss.paddingLeft).toBe("3px");
    expect(chip.badge.dataset.tone).toBe("tier");
    expect(chip.badge.dataset.extreme).toBe("true");

    // Name only (no badge) stays visible as a single centered row inside the column.
    chip.update(normalizeTiers([], "ultra"));
    expect(chip.badge.hidden).toBe(true);
    expect(chip.shortName.hidden).toBe(false);
    expect(chip.group.hidden).toBe(false);
    expect(getComputedStyle(chip.badge).display).toBe("none");
    expect(getComputedStyle(chip.group).display).toBe("inline-flex");

    // Badge only (no name) also stays visible as a single centered row.
    chip.update(normalizeTiers(options, "high"));
    chip.setModelName(undefined);
    expect(chip.shortName.hidden).toBe(true);
    expect(chip.badge.hidden).toBe(false);
    expect(chip.group.hidden).toBe(false);
    expect(getComputedStyle(chip.shortName).display).toBe("none");
    expect(getComputedStyle(chip.group).display).toBe("inline-flex");

    // Neither name nor badge hides the group so it adds no phantom flex gap.
    chip.update(normalizeTiers([], "high"));
    expect(chip.group.hidden).toBe(true);
    expect(getComputedStyle(chip.group).display).toBe("none");
    chip.destroy();
  });
});
