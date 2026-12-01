// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readDesktopHarness } from "../src/adapters/desktop-codexhost";
import { desktopDom, startPicker } from "../src/adapters/runtime";
import { desktopHarness, pressSliderKeys } from "./host-fixture";

const six = ["low", "medium", "high", "xhigh", "max", "ultra"];
const secondKey = "demo\u001ffast";

function fixture() {
  document.body.innerHTML = `
    <div data-codexhost-model-control="compose" style="display:inline-flex">
      <button type="button" data-fast></button>
      <button type="button" aria-haspopup="menu" aria-controls="compose-model-menu"
        aria-expanded="false" aria-busy="false" data-state="closed">
        <span title="Alpha">Alpha</span><span data-codexhost-model-thinking>Low</span>
        <span hidden><svg aria-hidden="true"></svg></span>
      </button>
    </div>
    <div id="compose-model-menu" role="menu" aria-label="Model and Thinking" popover="manual"></div>
    <div id="compose-model-submenu" role="menu" popover="manual" data-codexhost-model-scrollable>
      <div><div><div role="presentation">Models</div></div><input type="search" hidden></div>
      <div data-codexhost-model-search-empty hidden></div>
    </div>`;
  const root = document.querySelector<HTMLElement>("[data-codexhost-model-control]")!;
  const trigger = root.querySelector<HTMLButtonElement>("[aria-controls]")!;
  const name = trigger.firstElementChild as HTMLElement;
  const secondary = trigger.querySelector<HTMLElement>("[data-codexhost-model-thinking]")!;
  const main = document.getElementById("compose-model-menu")!;
  const models = document.getElementById("compose-model-submenu")!;
  const opener = document.createElement("button");
  opener.type = "button";
  opener.dataset.openModelMenu = "true";
  opener.setAttribute("role", "menuitem");
  opener.setAttribute("aria-haspopup", "menu");
  opener.setAttribute("aria-controls", models.id);
  opener.setAttribute("aria-expanded", "false");

  const modelEvents = vi.fn();
  const tierEvents = vi.fn();
  let openMain = false;
  let openSub = false;
  for (const el of [main, models]) {
    const matches = el.matches.bind(el);
    vi.spyOn(el, "matches").mockImplementation(selector =>
      selector === ":popover-open" ? (el === main ? openMain : openSub) : matches(selector));
  }
  function open(showMain: boolean, showSub = false) {
    openMain = showMain; openSub = showSub;
    // jsdom lacks showPopover(); mirror its rendered visibility for native focus tests.
    main.style.display = showMain ? "block" : "none";
    models.style.display = showSub ? "block" : "none";
    trigger.setAttribute("aria-expanded", String(showMain || showSub));
    trigger.dataset.state = showMain || showSub ? "open" : "closed";
    opener.setAttribute("aria-expanded", String(showSub));
  }
  trigger.onclick = () => {
    if (openMain || openSub) open(false);
    else if (main.querySelector("[data-thinking-option-id]")) open(true);
    else open(false, true);
  };
  main.onclick = event => {
    if (!(event.target instanceof Element)) return;
    const match = event.target.closest<HTMLButtonElement>("button");
    if (match === opener) { open(true, true); return; }
    if (match?.dataset.thinkingOptionId) {
      open(false); trigger.focus(); tierEvents(match.dataset.thinkingOptionId);
    }
  };
  models.onclick = event => {
    if (!(event.target instanceof Element)) return;
    const id = event.target.closest<HTMLButtonElement>("button[data-model-id]")?.dataset.modelId;
    if (id) { open(false); trigger.focus(); modelEvents(id); }
  };
  function rebuild(ids: string[], selected = ids[0], model = "alpha") {
    const modelLabel = model === "alpha" ? "Alpha" : "Beta";
    name.textContent = name.title = modelLabel;
    const options = ids.map(id => ({ id, label: id[0]!.toUpperCase() + id.slice(1) }));
    const show = ids.length > 0 && !(ids.length === 1 && ids[0] === "off");
    root.dataset.catalogSignature = JSON.stringify({ thinkingOptions: options, showThinkingSection: show, modelLabel });
    secondary.textContent = show ? options.find(o => o.id === selected)?.label ?? "" : "";
    secondary.hidden = !secondary.textContent;
    main.replaceChildren();
    if (show) {
      main.insertAdjacentHTML("beforeend", '<div role="presentation">Thinking</div>');
      for (const { id, label } of options) {
        const btn = document.createElement("button");
        btn.dataset.thinkingOptionId = id;
        btn.setAttribute("role", "menuitemradio");
        btn.setAttribute("aria-checked", String(id === selected));
        btn.disabled = ids.length === 1;
        const text = document.createElement("span");
        text.textContent = label;
        btn.append(text, document.createElement("span"));
        main.append(btn);
      }
      main.insertAdjacentHTML("beforeend", '<div role="separator"></div>');
    }
    main.append(opener);
    for (const row of models.querySelectorAll("[data-codexhost-model-row]")) row.remove();
    for (const [id, label] of [["alpha", "Alpha"], [secondKey, "Beta"]] as const) {
      const row = document.createElement("div");
      row.setAttribute("role", "presentation");
      row.dataset.codexhostModelRow = "true";
      row.innerHTML = `<button role="menuitemradio"><span title="${label}">${label}</span><span></span></button><button data-favorite-model-id="demo" aria-pressed="false"></button>`;
      const button = row.querySelector("button")!;
      button.dataset.modelId = id;
      button.setAttribute("aria-checked", String(id === model));
      models.append(row);
    }
  }
  rebuild(six);
  return { root, trigger, main, models, opener, secondary, open, rebuild, modelEvents, tierEvents };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function flushFrame() {
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(20);
}

describe("A · renderer-owned picker", () => {
  it("pairs both popovers by composer id, preserves catalog order and uses opaque model keys", () => {
    const host = fixture();
    const warn = vi.fn();
    const closed = readDesktopHarness(warn)[0]!;
    expect(closed.tiers.stops.map(o => o.id)).toEqual(six);
    expect(closed.tiers.currentId).toBe("low");
    expect(closed.sliderParent).toBeUndefined();
    expect(closed.chipParent).toBe(host.trigger);
    host.open(true, true);
    const open = readDesktopHarness(warn)[0]!;
    expect(open.sliderParent).toBe(host.main);
    expect(open.marks).toContainEqual([host.secondary, "hidden"]);
    const search = host.models.querySelector("input")!;
    expect(open.marks).toContainEqual([search.parentElement, "header"]);
    expect(open.marks).not.toContainEqual([search, "search"]);
    search.hidden = false;
    expect(readDesktopHarness(warn)[0]!.marks).toContainEqual([search, "search"]);
    expect(open.focusFrom).not.toContain(host.models.querySelector("[data-model-id]"));
    open.selectModel?.("alpha");
    open.selectModel?.("demo");
    expect(host.modelEvents).not.toHaveBeenCalled();
    open.selectModel?.(secondKey);
    expect(host.modelEvents.mock.calls).toEqual([[secondKey]]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("distinguishes the same model key when the composer changes Harness", () => {
    const host = fixture();
    const agent = document.createElement("div");
    agent.dataset.codexhostAgentControl = host.root.dataset.codexhostModelControl!;
    agent.innerHTML = '<button><span data-agent="first"></span></button>';
    host.root.before(agent);
    const previous = readDesktopHarness(vi.fn())[0]!.modelKey;
    agent.querySelector("span")!.dataset.agent = "second";
    expect(readDesktopHarness(vi.fn())[0]!.modelKey).not.toBe(previous);
  });

  it("offers custom provider tiers in native order and submits the original option id", () => {
    const host = fixture();
    const ids = ["mode-a2", "mode-b7", "mode-c4"];
    const labels = ["简洁", "均衡", "深入"];
    host.rebuild(ids, ids[1]);
    host.secondary.textContent = labels[1]!;
    host.main.querySelectorAll<HTMLButtonElement>("button[data-thinking-option-id]").forEach((button, i) => {
      button.firstElementChild!.textContent = labels[i]!;
    });
    host.open(true);
    const { api } = desktopHarness();
    const stop = startPicker("A", readDesktopHarness, desktopDom(api));
    try {
      const badge = host.main.querySelector(".mtp-tier-badge")!;
      expect(badge.textContent).toBe(labels[1]);
      pressSliderKeys(host.main, "Home");
      expect(badge.textContent).toBe(labels[0]);
      pressSliderKeys(host.main, "ArrowRight", "ArrowRight");
      expect(badge.textContent).toBe(labels[2]);
      expect(host.tierEvents).not.toHaveBeenCalled();
      pressSliderKeys(host.main, "Enter");
      expect(host.tierEvents.mock.calls).toEqual([[ids[2]]]);
    } finally { stop(); }
  });

  it("leaves zero and off-only standalone menus intact, including their trigger and selection text", () => {
    const host = fixture();
    const warn = vi.fn();
    for (const ids of [[], ["off"]]) {
      host.rebuild(ids);
      host.open(false, true);
      expect(readDesktopHarness(warn)).toEqual([]);
      expect(host.trigger.querySelector(".mtp-signal")).toBeNull();
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it("preserves a resolved-model secondary label when the catalog has no checked tier", () => {
    const host = fixture();
    host.rebuild(six, "unlisted");
    host.secondary.textContent = "Resolved Alpha";
    const view = readDesktopHarness(vi.fn())[0]!;
    expect(view.tiers.currentIndex).toBe(-1);
    expect(view.marks).not.toContainEqual([host.secondary, "hidden"]);
    expect(view.marks).toContainEqual([host.secondary, "tail"]);
  });

  it("skips busy, disabled, identical, missing and detached native tier targets", () => {
    const host = fixture();
    host.open(true);
    const warn = vi.fn();
    const view = readDesktopHarness(warn)[0]!;
    view.selectTier("low");
    view.selectTier("invalid");
    host.trigger.setAttribute("aria-busy", "true");
    expect(readDesktopHarness(warn)[0]?.busy).toBe(true);
    view.selectTier("medium");
    host.trigger.setAttribute("aria-busy", "false");
    const high = host.main.querySelector<HTMLButtonElement>('[data-thinking-option-id="high"]')!;
    high.disabled = true;
    view.selectTier("high");
    host.rebuild(["off", "auto"], "auto", secondKey);
    view.selectTier("medium");
    expect(host.tierEvents).not.toHaveBeenCalled();
    readDesktopHarness(warn)[0]!.selectTier("off");
    expect(host.tierEvents.mock.calls).toEqual([["off"]]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("fails open on a mismatched association or duplicate tier, and skips inactive and retry controls", () => {
    const host = fixture();
    const warn = vi.fn();
    host.trigger.setAttribute("aria-controls", "other-model-menu");
    expect(readDesktopHarness(warn)).toEqual([]);
    host.trigger.setAttribute("aria-controls", host.main.id);
    const first = host.main.querySelector("[data-thinking-option-id]")!;
    first.after(first.cloneNode(true));
    expect(readDesktopHarness(warn)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(2);
    host.root.style.display = "none";
    expect(readDesktopHarness(warn)).toEqual([]);
    host.root.style.display = "inline-flex";
    host.trigger.setAttribute("data-codexhost-retry-models", "");
    expect(readDesktopHarness(warn)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("remounts after replaceChildren, switches from six to two choices and leaves no marks after stop", async () => {
    vi.useFakeTimers();
    const host = fixture();
    const { api } = desktopHarness();
    const stop = startPicker("A", readDesktopHarness, desktopDom(api));
    try {
      expect(host.trigger.querySelectorAll(".mtp-signal")).toHaveLength(1);
      expect(host.main.querySelector("[role=slider]")).toBeNull();
      host.trigger.click();
      await flushFrame();
      expect(host.main.querySelector("[role=slider]")?.getAttribute("aria-valuemax")).toBe("5");
      host.rebuild(six);
      await flushFrame();
      expect(host.main.querySelectorAll(".mtp-slider")).toHaveLength(1);
      expect(host.trigger.querySelectorAll(".mtp-trigger-badge")).toHaveLength(1);
      host.rebuild(["off", "auto"], "auto", secondKey);
      await flushFrame();
      expect(host.main.querySelector(".mtp-track")).toBeNull();
      expect(host.main.querySelectorAll(".mtp-auto, .mtp-static")).toHaveLength(2);
      expect(host.trigger.querySelector(".mtp-trigger-badge")?.textContent).toBe("Auto");
      host.main.querySelector<HTMLButtonElement>(".mtp-static")!.click();
      expect(host.tierEvents.mock.calls).toEqual([["off"]]);
      await flushFrame();
      expect(host.main.querySelector(".mtp-slider")).not.toBeNull();
      host.open(false);
      await flushFrame();
      expect(host.main.querySelector(".mtp-slider")).toBeNull();
      host.rebuild(["off"], "off", secondKey);
      await flushFrame();
      expect(host.trigger.querySelector(".mtp-signal")).toBeNull();
      host.rebuild(six);
      host.open(true);
      await flushFrame();
      expect(host.main.querySelector(".mtp-slider")).not.toBeNull();
    } finally { stop(); }
    expect(document.querySelectorAll("[data-mtp-owned]")).toHaveLength(0);
    expect([...document.querySelectorAll("*")].some(el =>
      [...el.attributes].some(attr => attr.name.startsWith("data-cx-model-tier-picker-")))).toBe(false);
  });

  it("enters the open slider from the trigger without intercepting model-submenu arrows", async () => {
    vi.useFakeTimers();
    const host = fixture();
    host.open(true, true);
    const { api } = desktopHarness();
    const stop = startPicker("A", readDesktopHarness, desktopDom(api));
    try {
      const other = host.models.querySelector<HTMLButtonElement>("[data-model-id]")!;
      other.focus();
      const arrow = () => new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
      expect(other.dispatchEvent(arrow())).toBe(true);
      expect(document.activeElement).toBe(other);
      host.trigger.focus();
      expect(host.trigger.dispatchEvent(arrow())).toBe(false);
      expect(document.activeElement).toBe(host.main.querySelector(".mtp-track"));
      document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      await vi.advanceTimersByTimeAsync(400);
      expect(host.tierEvents.mock.calls).toEqual([["medium"]]);
      expect(document.activeElement).toBe(host.main.querySelector(".mtp-track"));
    } finally { stop(); }
  });

  it("replaces the trigger model name with its canonical name while keeping raw host attributes, menus and modelKey", async () => {
    vi.useFakeTimers();
    const host = fixture();
    const rawFirst = "claude-team / claude-opus-4-5-20251101";
    const rawSecond = "DeepSeek / DeepSeek-V4.1-Flash";
    const setHostModel = (label: string, modelId: string) => {
      const nameSpan = host.trigger.querySelector<HTMLElement>("span[title]")!;
      nameSpan.textContent = nameSpan.title = label;
      host.trigger.title = `${label}, Low`;
      host.trigger.setAttribute("aria-label", `Model: ${label}, Low`);
      const rows = host.models.querySelectorAll<HTMLButtonElement>("button[data-model-id]");
      rows[0]!.firstElementChild!.textContent = rawFirst;
      rows[0]!.firstElementChild!.setAttribute("title", rawFirst);
      rows[1]!.firstElementChild!.textContent = rawSecond;
      rows[1]!.firstElementChild!.setAttribute("title", rawSecond);
      rows[0]!.setAttribute("aria-checked", String(modelId === "alpha"));
      rows[1]!.setAttribute("aria-checked", String(modelId === secondKey));
    };
    setHostModel(rawFirst, "alpha");
    host.open(true, true);
    const style = document.createElement("style");
    style.textContent = readFileSync("src/core/styles.css", "utf8");
    document.body.append(style);

    const snapshot = readDesktopHarness(vi.fn())[0]!;
    const hostName = host.trigger.querySelector<HTMLElement>("span[title]")!;
    expect(snapshot.modelLabel).toBe(rawFirst);
    expect(snapshot.modelKey).toBe(JSON.stringify(["", "alpha"]));
    expect(snapshot.marks).toContainEqual([hostName, "name"]);

    const { api } = desktopHarness();
    const stop = startPicker("A", readDesktopHarness, desktopDom(api));
    try {
      const own = host.trigger.querySelector<HTMLElement>(".mtp-model-name")!;
      expect(own.textContent).toBe("Opus 4.5");
      expect(own.getAttribute("aria-hidden")).toBe("true");
      expect(getComputedStyle(hostName).display).toBe("none");
      expect(getComputedStyle(own).display).toBe("block");
      expect(getComputedStyle(own).flexGrow).toBe("1");
      expect(getComputedStyle(own).flexShrink).toBe("1");
      expect(getComputedStyle(own).minWidth).toBe("0px");
      expect(getComputedStyle(own).textOverflow).toBe("ellipsis");
      // Host attributes and submenu rows stay raw.
      expect(hostName.textContent).toBe(rawFirst);
      expect(hostName.title).toBe(rawFirst);
      expect(host.trigger.title).toBe(`${rawFirst}, Low`);
      expect(host.trigger.getAttribute("aria-label")).toBe(`Model: ${rawFirst}, Low`);
      expect([...host.models.querySelectorAll("button[data-model-id] > span:first-child")].map(s => s.textContent))
        .toEqual([rawFirst, rawSecond]);

      // Switching model updates the canonical display name.
      setHostModel(rawSecond, secondKey);
      await flushFrame();
      expect(own.textContent).toBe("DeepSeek V4.1 Flash");
      expect(hostName.textContent).toBe(rawSecond);

      // Falling back to a zero-tier model restores the raw host name instead of going blank.
      host.rebuild([]);
      await flushFrame();
      expect(host.trigger.querySelector(".mtp-model-name")).toBeNull();
      expect(getComputedStyle(hostName).display).not.toBe("none");
    } finally { stop(); }
  });
});
