import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readWebHarness } from "../src/adapters/web-catalog";
import { createWebProbe } from "../src/adapters/web-dsh";
import { startPicker, webDom } from "../src/adapters/runtime";
import { addWebRoleTrigger, pressSliderKeys, webHarness } from "./host-fixture";

const en = ["Low", "Medium", "High", "Extra High", "Max", "Ultra"];
const zh = ["低", "中", "高", "超高", "最大", "极致"];
const disposers: (() => void)[] = [];

function fixture(harness = "codex", chinese = false) {
  const session = "demo:1";
  document.documentElement.lang = chinese ? "zh-CN" : "en";
  document.body.innerHTML = `
    <div role="treeitem" data-row-key="session:demo:1"><span data-harness-id="${harness}"></span></div>
    <div data-conversation-session="${session}"><div data-composer-card>
      <div><div><button type="button" aria-haspopup="menu" aria-busy="false" aria-expanded="false">
        <svg></svg><span></span><span></span><svg></svg></button></div></div>
    </div></div>`;
  const trigger = document.querySelector("button")!;
  const [name, effort] = trigger.querySelectorAll("span");
  const portalId = "demo-menu";
  const send = vi.fn();
  function caption(model: string, label: string) {
    name!.textContent = model;
    effort!.textContent = label;
    trigger.title = model + (label ? " · " + label : "");
    trigger.setAttribute("aria-label", chinese
      ? "选择模型，当前 " + model + (label ? "，推理等级 " + label : "")
      : "Select model, current " + model + (label ? ", reasoning effort " + label : ""));
  }
  caption("Example", chinese ? "低" : "Low");

  function open(labels = en, current = labels[0]!, model = "Example") {
    document.getElementById(portalId)?.remove();
    caption(model, current);
    trigger.setAttribute("aria-expanded", "true");
    trigger.setAttribute("aria-controls", portalId);
    const portal = document.createElement("div");
    portal.id = portalId;
    portal.setAttribute("aria-busy", "false");
    portal.setAttribute("aria-label", chinese ? "模型与推理等级" : "Model and reasoning effort");
    portal.innerHTML = `<div role="menu" aria-label="${chinese ? "思考强度" : "Thinking"}">
      <div>${chinese ? "思考强度" : "Thinking"}</div><div></div>
      <div><button role="menuitem" aria-expanded="false"><span>${model}</span><svg></svg></button></div></div>`;
    const options = portal.firstElementChild!.children[1]!;
    for (const label of labels) {
      const row = document.createElement("button");
      row.setAttribute("role", "menuitemradio");
      row.setAttribute("aria-checked", String(label === current));
      row.innerHTML = "<span><span></span></span><span></span>";
      row.firstElementChild!.firstElementChild!.textContent = label;
      row.addEventListener("click", () => send(label));
      options.append(row);
    }
    if (!labels.length) {
      const empty = document.createElement("div");
      empty.textContent = chinese ? "当前模型未提供推理等级。" : "This model provides no reasoning effort levels.";
      options.append(empty);
    }
    document.body.append(portal);
    return portal;
  }
  function models(titles: string[]) {
    const portal = document.getElementById(portalId)!;
    const opener = portal.querySelector("button[role=menuitem]")!;
    opener.setAttribute("aria-expanded", "true");
    opener.setAttribute("aria-controls", "demo-models");
    const group = document.createElement("div");
    group.setAttribute("role", "group");
    group.innerHTML = '<div><input role="searchbox" aria-controls="demo-models"></div><div role="menu" id="demo-models"></div>';
    const list = group.lastElementChild!;
    for (const title of titles) {
      const row = document.createElement("div");
      row.setAttribute("role", "none");
      row.innerHTML = '<button role="menuitemradio"></button><button role="menuitem"></button>';
      row.firstElementChild!.setAttribute("title", title);
      row.firstElementChild!.setAttribute("aria-checked", String(name!.textContent === title));
      list.append(row);
    }
    portal.prepend(group);
    return group;
  }
  function close() {
    document.getElementById(portalId)?.remove();
    trigger.setAttribute("aria-expanded", "false");
    trigger.removeAttribute("aria-controls");
  }
  return { trigger, open, close, caption, models, send };
}
function run() {
  const host = webHarness();
  const stop = startPicker("C", createWebProbe(), webDom(host.api));
  disposers.push(stop);
  return host;
}

function prependMaterial(panel: Element) {
  panel.setAttribute("data-menu-material", "translucent");
  const layer = document.createElement("div");
  layer.className = "native-material";
  layer.setAttribute("aria-hidden", "true");
  panel.prepend(layer);
  return layer;
}

const placing = "data-cx-ext-model-tier-picker-placing";
function firstPaintFixture(anchorTop = 500) {
  vi.useFakeTimers();
  const page = fixture("codex", true);
  const style = document.createElement("style");
  style.textContent = readFileSync("src/core/styles.css", "utf8");
  document.body.append(style);
  vi.spyOn(page.trigger, "getBoundingClientRect").mockReturnValue(new DOMRect(52, anchorTop, 120, 28));
  let sequence = 0;
  function backing(anchor: string) {
    const el = document.createElement("div");
    el.setAttribute("data-menu-backing", "");
    el.style.setProperty("--dsh-menu-anchor", anchor);
    document.body.append(el);
    return el;
  }
  function surface(panel: Element) {
    const anchor = "--dsh-menu-test-" + ++sequence;
    prependMaterial(panel);
    (panel as HTMLElement).style.setProperty("--dsh-menu-anchor", anchor);
    return backing(anchor);
  }
  function open(labels = zh, initialTop = 175) {
    const portal = page.open(labels);
    const material = surface(portal.firstElementChild!);
    Object.defineProperties(portal, {
      offsetHeight: { get: () => portal.querySelector(".mtp-track") ? 152 : 316 },
      offsetWidth: { get: () => 256 },
    });
    portal.style.top = initialTop + "px";
    vi.spyOn(portal, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(12, parseFloat(portal.style.top), 256, portal.offsetHeight));
    return { portal, material };
  }
  return { page, open, surface, backing, expectedTop: Math.max(12, anchorTop - 8 - 152) };
}
afterEach(() => {
  for (const stop of disposers.splice(0)) stop();
  document.body.replaceChildren();
  document.documentElement.lang = "";
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("first-paint placement in native-shell", () => {
  it("takes over a new composer and its open portal in the observer checkpoint, then reveals only after the host commits top", async () => {
    const f = firstPaintFixture();
    const composer = f.page.trigger.closest("[data-conversation-session]")!;
    composer.remove();
    run();
    const { portal, material } = f.open();
    const modelPanel = f.page.models(["Example", "Other"]);
    const modelBacking = f.surface(modelPanel);
    const unrelated = f.backing("--another-menu");
    document.body.append(composer); // No previously observed trigger record is required.

    expect(portal.querySelector(".mtp-track")).toBeNull();
    await Promise.resolve(); // No rAF or timer has run.
    expect(portal.querySelector(".mtp-track")).not.toBeNull();
    for (const el of [portal, material, modelBacking]) {
      expect(el.hasAttribute(placing)).toBe(true);
      expect(getComputedStyle(el).opacity).toBe("0");
      expect(getComputedStyle(el).pointerEvents).toBe("none");
    }
    expect(unrelated.hasAttribute(placing)).toBe(false);
    portal.style.left = "14px"; await Promise.resolve();
    expect(portal.hasAttribute(placing)).toBe(true);
    portal.style.top = f.expectedTop + "px";
    await Promise.resolve();
    for (const el of [portal, material, modelBacking]) expect(el.hasAttribute(placing)).toBe(false);
  });

  it.each([false, true])("takes over before the ready frame, including a simultaneous sidebar identity update=%s", async newIdentity => {
    const f = firstPaintFixture();
    const row = document.querySelector("[data-row-key]")!;
    const icon = row.firstElementChild!;
    if (newIdentity) icon.remove();
    run();
    const { portal, material } = f.open();
    const options = portal.querySelector('[role="menuitemradio"]')!.parentElement!;
    const radios = [...options.children];
    const empty = document.createElement("div");
    empty.textContent = "当前模型未提供推理等级。";
    options.replaceChildren(empty);
    portal.setAttribute("aria-busy", "true");
    await Promise.resolve();
    expect(portal.querySelector(".mtp-track")).toBeNull();
    expect(portal.hasAttribute(placing)).toBe(false);
    expect(material.hasAttribute(placing)).toBe(false);
    options.replaceChildren(...radios);
    portal.setAttribute("aria-busy", "false");
    if (newIdentity) row.append(icon);
    await Promise.resolve();
    expect(portal.querySelector(".mtp-track")).not.toBeNull();
    expect(portal.hasAttribute(placing)).toBe(true);
    portal.style.top = f.expectedTop + "px"; await Promise.resolve();
    expect(portal.hasAttribute(placing)).toBe(false);
  });

  it("renders retained native rows immediately as a disabled slider during refresh and enables them when ready", async () => {
    const f = firstPaintFixture();
    run();
    const { portal } = f.open(zh, f.expectedTop);
    portal.setAttribute("aria-busy", "true");
    await Promise.resolve();
    const initial = portal.querySelector(".mtp-track")!;
    expect(initial?.getAttribute("aria-disabled")).toBe("true");
    pressSliderKeys(portal, "End", "Enter");
    expect(f.page.send).not.toHaveBeenCalled();
    portal.setAttribute("aria-busy", "false");
    await Promise.resolve();
    expect(portal.querySelector(".mtp-track")).toBe(initial);
    expect(initial.getAttribute("aria-disabled")).toBe("false");
    pressSliderKeys(portal, "End", "Enter");
    expect(f.page.send.mock.calls).toEqual([["极致"]]);
  });

  it("cannot submit or seed a closed catalog from a loading-only snapshot", () => {
    const f = firstPaintFixture();
    const probe = createWebProbe(), warn = vi.fn();
    const { portal } = f.open();
    portal.setAttribute("aria-busy", "true");
    const loading = probe(warn)[0]!;
    expect(loading).toMatchObject({ busy: true, webPortal: portal });
    expect(loading.tiers.stops).toHaveLength(6);
    loading.selectTier("ultra");
    // A no-longer-current loading snapshot must not gain permission to select after the host reports ready.
    portal.setAttribute("aria-busy", "false");
    loading.selectTier("ultra");
    expect(f.page.send).not.toHaveBeenCalled();
    f.page.close();
    expect(probe(warn)[0]?.tiers).toMatchObject({ stops: [], triggerLabel: "低" });
    f.open();
    const fresh = probe(warn)[0]!;
    expect(fresh.busy).toBe(false);
    fresh.selectTier("ultra"); fresh.selectTier("ultra");
    expect(f.page.send.mock.calls).toEqual([["极致"]]);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(["error", "ambiguous"])("keeps a loading menu native when the retained rows are %s", condition => {
    const f = firstPaintFixture();
    const { portal } = f.open(condition === "ambiguous" ? ["重复", "重复"] : zh);
    const options = portal.querySelector('[role="menuitemradio"]')!.parentElement!;
    if (condition === "error") {
      const error = document.createElement("div");
      error.innerHTML = "<span>目录加载失败</span><button>重试</button>";
      options.prepend(error);
    }
    portal.setAttribute("aria-busy", "true");
    run();
    expect(portal.querySelector(".mtp-track")).toBeNull();
    expect(portal.hasAttribute(placing)).toBe(false);
  });

  it("leaves a clamped but already aligned menu visible without even a transient mark", async () => {
    const f = firstPaintFixture(82);
    const host = run();
    const mark = vi.spyOn(host.api.dom, "mark");
    const { portal } = f.open(zh, 12);
    await Promise.resolve();
    expect(portal.querySelector(".mtp-track")).not.toBeNull();
    expect(mark.mock.calls.some(([, key]) => key === "placing")).toBe(false);
  });

  it.each([{ kind: "empty", labels: [] }, { kind: "ambiguous", labels: ["重复", "重复"] }])("leaves a $kind menu and its backing visible", async ({ labels }) => {
    const f = firstPaintFixture();
    const host = run();
    const mark = vi.spyOn(host.api.dom, "mark");
    const { portal, material } = f.open(labels);
    await Promise.resolve();
    expect(portal.querySelector(".mtp-track")).toBeNull();
    expect(portal.hasAttribute(placing)).toBe(false);
    expect(material.hasAttribute(placing)).toBe(false);
    expect(mark.mock.calls.some(([, key]) => key === "placing")).toBe(false);
  });

  it("returns the open menu to native controls if its options become ambiguous while waiting for top", async () => {
    const f = firstPaintFixture();
    run();
    const { portal, material } = f.open();
    await Promise.resolve();
    expect(portal.hasAttribute(placing)).toBe(true);
    const radios = portal.querySelectorAll('[role="menuitemradio"] > span:first-child > span');
    radios[1]!.textContent = radios[0]!.textContent;
    await Promise.resolve();
    await vi.advanceTimersToNextFrame();
    expect(portal.querySelector(".mtp-track")).toBeNull();
    expect(portal.querySelector('[data-cx-ext-model-tier-picker-hidden]')).toBeNull();
    expect(portal.hasAttribute(placing)).toBe(false);
    expect(material.hasAttribute(placing)).toBe(false);
  });

  it("releases stale marks on close, on timeout for an unresponsive host, and on unload before paint", async () => {
    const f = firstPaintFixture();
    const host = run();
    const first = f.open(); await Promise.resolve();
    expect(first.portal.hasAttribute(placing)).toBe(true);
    f.page.close();
    await Promise.resolve();
    await vi.advanceTimersToNextFrame();
    expect(first.portal.hasAttribute(placing)).toBe(false);
    expect(first.material.hasAttribute(placing)).toBe(false);

    const second = f.open(); await Promise.resolve();
    expect(second.portal.hasAttribute(placing)).toBe(true);
    await vi.advanceTimersByTimeAsync(249);
    expect(second.portal.hasAttribute(placing)).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(second.portal.hasAttribute(placing)).toBe(false);
    expect(second.material.hasAttribute(placing)).toBe(false);
    expect(second.portal.querySelector(".mtp-track")).not.toBeNull();

    f.page.close(); await Promise.resolve();
    const third = f.open(); await Promise.resolve();
    expect(third.material.hasAttribute(placing)).toBe(true);
    host.reclaim();
    expect(document.querySelector("[" + placing + "]")).toBeNull();
    expect(third.portal.querySelector(".mtp-track")).toBeNull();
    third.portal.style.top = f.expectedTop + "px";
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelector("[" + placing + "]")).toBeNull();
  });
});

it("verifies Codex's localized radio buttons, preserves their order and caches a closed chip", () => {
  const page = fixture("codex", true);
  const probe = createWebProbe();
  const warn = vi.fn();
  expect(probe(warn)[0]?.tiers).toMatchObject({ triggerLabel: "低", stops: [] });
  page.open(zh, "超高");
  const state = probe(warn)[0]!;
  expect(state.tiers.stops.map(o => o.id)).toEqual(["low", "medium", "high", "xhigh", "max", "ultra"]);
  expect(state.tiers.currentId).toBe("xhigh");
  state.selectTier("ultra");
  expect(page.send.mock.calls).toEqual([["极致"]]);
  page.caption("Example", "极致");
  page.close();
  expect(probe(warn)[0]?.tiers.extreme).toBe(true);
  expect(probe(warn)[0]?.sliderParent).toBeUndefined();
  // A reload restores the stored directory. Without one, the native Codex + Ultra caption still ranks the chip.
  expect(createWebProbe()(warn)[0]?.tiers).toMatchObject({ currentIndex: 5, currentId: "ultra", extreme: true });
  expect(createWebProbe(null)(warn)[0]?.tiers).toMatchObject({ triggerLabel: "ultra", extreme: true, stops: [] });
  expect(warn).not.toHaveBeenCalled();
});

it("reads the 0.28.1 translucent thinking and model menus without marking their material layers", () => {
  const page = fixture("codex", true);
  const portal = page.open(zh, "高");
  const surface = portal.firstElementChild!;
  const thinkingMaterial = prependMaterial(surface);
  const group = page.models(["Example", "Other"]);
  const modelMaterial = prependMaterial(group);
  const host = run();
  expect(surface.querySelector(".mtp-track")?.getAttribute("aria-valuenow")).toBe("2");
  expect(group.hasAttribute("data-cx-ext-model-tier-picker-card")).toBe(true);
  expect(thinkingMaterial.hasAttribute("data-cx-ext-model-tier-picker-hidden")).toBe(false);
  expect(modelMaterial.hasAttribute("data-cx-ext-model-tier-picker-hidden")).toBe(false);
  pressSliderKeys(surface, "End", "Enter");
  expect(page.send.mock.calls).toEqual([["极致"]]);
  host.reclaim();
  expect(surface.firstElementChild).toBe(thinkingMaterial);
});

it("reads the 0.51 thinking options and model list that start with a sliding highlight indicator", () => {
  const page = fixture("codex", true);
  const portal = page.open(zh, "高");
  const surface = portal.firstElementChild!;
  const indicator = () => {
    const span = document.createElement("span");
    span.className = "native-list-highlight";
    span.setAttribute("aria-hidden", "true");
    return span;
  };
  const optionsIndicator = indicator();
  surface.children[1]!.prepend(optionsIndicator);
  const group = page.models(["Example", "Other"]);
  const listIndicator = indicator();
  group.querySelector('[role="menu"]')!.prepend(listIndicator);
  const host = run();
  expect(surface.querySelector(".mtp-track")?.getAttribute("aria-valuenow")).toBe("2");
  expect(group.hasAttribute("data-cx-ext-model-tier-picker-card")).toBe(true);
  for (const span of [optionsIndicator, listIndicator]) {
    expect([...span.attributes].map(attribute => attribute.name)).toEqual(["class", "aria-hidden"]);
  }
  pressSliderKeys(surface, "End", "Enter");
  expect(page.send.mock.calls).toEqual([["极致"]]);
  host.reclaim();
  // A model without reasoning levels keeps the host's message after the indicator, without a warning.
  const warn = vi.fn();
  page.open([], "").firstElementChild!.children[1]!.prepend(indicator());
  createWebProbe(null)(warn);
  expect(warn).not.toHaveBeenCalled();
});

it("reanchors only the open Web portal after mounting, resizing, rebuilding or restoring its rows", async () => {
  const observers = new Map<Element, () => void>();
  vi.stubGlobal("ResizeObserver", class {
    private target?: Element;
    constructor(private readonly callback: () => void) {}
    observe(target: Element) { this.target = target; observers.set(target, this.callback); }
    disconnect() { if (this.target) observers.delete(this.target); }
  });
  const frames = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frames.set(++nextId, fn); return nextId; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  async function flush() {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
      const due = [...frames.values()]; frames.clear();
      for (const fn of due) fn(16 * i);
    }
  }

  const page = fixture("codex", true);
  let width = 256, enhancedHeight = 152;
  function open() {
    const portal = page.open(zh, "高");
    prependMaterial(portal.firstElementChild!);
    Object.defineProperties(portal, {
      offsetWidth: { get: () => width },
      offsetHeight: { get: () => portal.querySelector(".mtp-track") &&
        portal.querySelectorAll('[role="menuitemradio"][data-cx-ext-model-tier-picker-hidden]').length === 6 ? enhancedHeight : 316 },
    });
    return portal;
  }
  const placed: number[][] = [];
  const place = (e: Event) => {
    const portal = e.target as HTMLElement;
    expect(portal.parentNode).toBe(document.body);
    expect(e.bubbles).toBe(false);
    placed.push([portal.offsetWidth, portal.offsetHeight]);
    // React writes the native top again; that mutation must not start a refresh loop.
    portal.style.top = (500 - 8 - portal.offsetHeight) + "px";
  };
  window.addEventListener("scroll", place, true);
  try {
    const portal = open();
    const host = run();
    expect(placed).toEqual([[256, 152]]);
    const notify = observers.get(portal)!;
    notify(); await flush();
    expect(placed).toHaveLength(1);
    // Narrower viewport and a wrapped description, including several notifications before paint.
    width = 218; enhancedHeight = 174; notify();
    enhancedHeight = 192; notify(); await flush();
    expect(placed).toEqual([[256, 152], [218, 192]]);
    notify(); await flush(); expect(placed).toHaveLength(2);

    const radio = portal.querySelector('[role="menuitemradio"]')!;
    const rebuilt = radio.cloneNode(true) as HTMLElement;
    rebuilt.removeAttribute("data-cx-ext-model-tier-picker-hidden");
    radio.replaceWith(rebuilt); await flush();
    expect(placed).toHaveLength(3); // Same final size, but the host could have measured its native rows.

    enhancedHeight = 201; notify(); page.close(); await flush();
    expect(placed).toHaveLength(3);
    expect(observers.has(portal)).toBe(false);
    const reopened = open(); await flush();
    expect(placed.at(-1)).toEqual([218, 201]);
    enhancedHeight = 206; observers.get(reopened)!();
    host.reclaim(); await flush();
    expect(placed.slice(3)).toEqual([[218, 201], [218, 316]]);
    expect(observers.has(reopened)).toBe(false);
  } finally { window.removeEventListener("scroll", place, true); vi.unstubAllGlobals(); }
});

it.each(["unmarked", "interactive", "not empty", "misplaced"])("preserves native controls with an unverified %s layer", variant => {
  const page = fixture("codex", true);
  const surface = page.open(zh).firstElementChild!;
  const layer = prependMaterial(surface);
  if (variant === "unmarked") surface.removeAttribute("data-menu-material");
  if (variant === "interactive") layer.setAttribute("role", "menuitem");
  if (variant === "not empty") layer.append(document.createElement("button"));
  if (variant === "misplaced") surface.append(layer);
  expect(createWebProbe()(vi.fn())).toEqual([]);
});

it("scopes the native Default and opaque Copilot ids to this Harness", () => {
  const page = fixture("copilot");
  page.open(["Default", "light-v2", "heavy.v2"], "Default");
  const state = createWebProbe()(vi.fn())[0]!;
  expect(state.tiers.autoOption?.id).toBe("provider-default");
  expect(state.tiers.stops.map(o => o.id)).toEqual(["light-v2", "heavy.v2"]);
  expect(state.tiers.currentIndex).toBe(-1);
  state.selectTier("provider-default");
  state.selectTier("heavy.v2");
  expect(page.send.mock.calls).toEqual([["heavy.v2"]]);
});

it("identifies a local bitmap HarnessSelect without a tree row", () => {
  const page = fixture("claude-code");
  document.querySelector('[role="treeitem"]')!.remove();
  const wrapper = document.createElement("span");
  wrapper.innerHTML = '<button aria-haspopup="menu" title="Claude Code" aria-label="Select Harness, current Claude Code"><img src="/harness-icons/claude-code?v=2"></button>';
  page.trigger.parentElement!.after(wrapper);
  page.open(["Off", "Auto"], "Auto");
  const read = createWebProbe();
  expect(read(vi.fn())[0]?.tiers).toMatchObject({ currentId: "auto", stops: [{ id: "off" }] });
  wrapper.querySelector("img")!.setAttribute("src", "/harness-icons/pi");
  expect(read(vi.fn())).toEqual([]);
});

describe("0.33.0 role-bound Harness selectors", () => {
  it.each([
    { chinese: false, name: "Lead (Research) · Tools", caption: "Claude Code", levels: en.slice(0, 5), model: "claude-opus-5-5", canonical: "Opus 5.5" },
    { chinese: true, name: "总控工程师（研究 · 开发）", caption: "Codex", levels: zh, model: "gpt-6.2-sol", canonical: "GPT-6.2 Sol" },
  ])("uses $caption in $chinese locale with a role and no sidebar identity", ({ chinese, name, caption, levels, model, canonical }) => {
    const page = fixture("codex", chinese);
    document.querySelector("[data-row-key]")!.remove();
    const role = addWebRoleTrigger(page.trigger, name, caption, chinese);
    const read = createWebProbe(null), warn = vi.fn();
    page.caption(model, levels[0]!);
    expect(readWebHarness(page.trigger)).toMatchObject({ caption, role: name, roleName: role.roleName });
    expect(read(warn)[0]?.webRoleName).toBe(role.roleName);
    const portal = page.open(levels, levels[0], model);
    expect(read(warn)[0]?.tiers.stops.map(stop => stop.id)).toEqual(chinese ? ["low", "medium", "high", "xhigh", "max", "ultra"] : ["low", "medium", "high", "xhigh", "max"]);

    run();
    expect(page.trigger.querySelector(".mtp-model-name")?.textContent).toBe(canonical);
    expect(portal.querySelector('[role="slider"]')).not.toBeNull();
    pressSliderKeys(portal, "End", "Enter");
    expect(page.send.mock.calls).toEqual([[levels.at(-1)]]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("uses only the caption for a custom Harness and keeps it through the pending StateDot", () => {
    const page = fixture();
    const role = addWebRoleTrigger(page.trigger, "Editor · QA", "Custom · Models (Beta)");
    const probe = createWebProbe(null), warn = vi.fn();
    page.open(["Low", "Ultra"], "Low");
    expect(readWebHarness(page.trigger)?.caption).toBe("Custom · Models (Beta)");
    // The role UI can appear before the out-of-date sidebar icon has been removed.
    expect(probe(warn)[0]?.tiers.stops.map(stop => stop.id)).toEqual(["native-label:Low", "native-label:Ultra"]);
    role.button.setAttribute("aria-busy", "true");
    role.button.innerHTML = '<svg data-state="ongoing" aria-hidden="true"></svg>';
    page.trigger.setAttribute("aria-busy", "true");
    expect(probe(warn)[0]).toMatchObject({ busy: true, tiers: { currentId: "native-label:Low" } });
    expect(probe(warn)[0]?.webRoleName).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it("keeps native controls on a title/ARIA mismatch and reconciles a valid retitle", async () => {
    const page = fixture();
    const role = addWebRoleTrigger(page.trigger, "Lead", "Codex");
    const portal = page.open();
    const probe = createWebProbe(null), warn = vi.fn();
    const before = probe(warn)[0]!;
    run();
    expect(portal.querySelector('[role="slider"]')).not.toBeNull();

    role.button.title = "Lead · Claude Code";
    before.selectTier("high");
    expect(page.send).not.toHaveBeenCalled();
    expect(probe(warn)).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(portal.querySelector('[role="slider"]')).toBeNull());
    expect(portal.querySelector('[role="menuitemradio"]')?.hasAttribute("data-cx-ext-model-tier-picker-hidden")).toBe(false);

    role.retitle("Reviewer (Team A)", "Codex");
    await vi.waitFor(() => expect(portal.querySelector('[role="slider"]')).not.toBeNull());
    before.selectTier("high");
    expect(page.send).not.toHaveBeenCalled();
    pressSliderKeys(portal, "End", "Enter");
    expect(page.send.mock.calls).toEqual([["Ultra"]]);
  });
});

it.each(["recent", "linked"])("uses the exact %s session identity with a vector harness button and observes changes", async kind => {
  const page = fixture("codex", true);
  const row = document.querySelector("[data-row-key]")!;
  const group = document.createElement("div");
  group.setAttribute("data-sidebar-group", "peer:group");
  row.before(group); group.append(row);
  row.setAttribute("data-row-key", kind === "linked" ? "linked:peer:group:demo:1" : "recent:demo:1");
  const wrapper = document.createElement("span");
  wrapper.innerHTML = '<button aria-haspopup="menu" title="Codex" aria-label="选择 Harness，当前 Codex"><svg></svg></button>';
  page.trigger.parentElement!.after(wrapper);
  const panel = page.open(zh, "超高").firstElementChild!;
  prependMaterial(panel);
  run();
  expect(panel.querySelector(".mtp-track")?.getAttribute("aria-valuenow")).toBe("3");
  page.close();
  await vi.waitFor(() => expect(document.querySelector(".mtp-trigger-badge")?.textContent).toBe("Xhigh"));
  row.firstElementChild!.setAttribute("data-harness-id", "pi");
  await vi.waitFor(() => expect(document.querySelector(".mtp-trigger-badge")).toBeNull());
  if (kind === "linked") {
    group.setAttribute("data-sidebar-group", "other");
    row.firstElementChild!.setAttribute("data-harness-id", "codex");
    page.open(zh);
    expect(createWebProbe()(vi.fn())[0]?.tiers.currentId).toBe("native-label:低");
    group.setAttribute("data-sidebar-group", "peer:group");
    await vi.waitFor(() => expect(document.querySelector(".mtp-track")).not.toBeNull());
    // The row stops matching while the session and Harness name stay the same: the live composer keeps
    // the Codex identity it confirmed instead of falling back to native labels.
    group.setAttribute("data-sidebar-group", "other");
    await new Promise(resolve => requestAnimationFrame(resolve));
    await vi.waitFor(() => expect(document.querySelector(".mtp-tier-badge")?.textContent).toBe("Low"));
  }
});

it("never takes identity from another selected conversation or stale retained effort", () => {
  const page = fixture();
  const probe = createWebProbe();
  page.open();
  expect(probe(vi.fn())).toHaveLength(1);
  page.close();
  page.caption("Example", "Custom");
  expect(probe(vi.fn())[0]?.tiers).toMatchObject({ triggerLabel: "Custom", stops: [] });
  page.caption("Example", "Low");
  document.querySelector("[data-conversation-session]")!.setAttribute("data-conversation-session", "other");
  document.querySelector("[data-row-key]")!.setAttribute("aria-selected", "true");
  expect(probe(vi.fn())[0]?.tiers).toMatchObject({ triggerLabel: "Low", stops: [] });
  page.open();
  expect(probe(vi.fn())[0]?.tiers.currentId).toBe("native-label:Low");
});

it.each([["Low", "Low"], ["重复", " 重复 "], ["e\u0301", "é"]])("preserves native controls for indistinguishable labels (%s, %s)", (first, second) => {
  const page = fixture("custom");
  page.open([first, second]);
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  const host = run();
  expect(document.querySelector("[data-mtp-owned]")).toBeNull();
  expect(warning).toHaveBeenCalledTimes(1);
  host.reclaim();
});

it.each(["deepseek-harness", "workbuddy", "third.party", "vendor-experimental"])("uses the native labels and buttons for %s", harness => {
  const page = fixture(harness, true);
  const labels = ["即答", "じっくり", "Résumé : A/B"];
  const portal = page.open(labels, labels[1]);
  const state = createWebProbe()(vi.fn())[0]!;
  expect(state.tiers.stops.map(o => o.nativeLabel)).toEqual(labels);
  const target = state.tiers.stops[2]!;
  state.selectTier(target.id); state.selectTier(target.id);
  expect(page.send.mock.calls).toEqual([[labels[2]]]);
  run();
  expect(portal.querySelector(".mtp-tier-badge")?.textContent).toBe(labels[1]);
  expect(portal.querySelector(".mtp-copy-area")?.hasAttribute("hidden")).toBe(true);
  expect(portal.querySelector(".mtp-description")?.textContent).toBe("");
  expect(portal.querySelector("[role=slider]")?.getAttribute("aria-valuetext")).toBe(labels[1]);
  expect(document.querySelector(".mtp-trigger-badge")?.textContent).toBe(labels[1]);
  expect(portal.textContent).not.toContain("native-label:");
});

it("keeps a new native option and preserves distinct Default and Auto actions", () => {
  const codex = fixture();
  codex.open(["Low", "Studio", "Ultra"], "Studio");
  const state = createWebProbe()(vi.fn())[0]!;
  expect(state.tiers.stops.map(t => t.id)).toEqual(["low", "native-label:Studio", "ultra"]);
  const claude = fixture("claude-code");
  claude.open(["Default", "Auto", "High"], "Auto");
  const next = createWebProbe()(vi.fn())[0]!;
  expect(next.tiers.autoOption?.id).toBe("auto");
  expect(next.tiers.stops.map(t => t.nativeLabel)).toEqual(["Default", "High"]);
  next.selectTier(next.tiers.stops[0]!.id);
  expect(claude.send.mock.calls).toEqual([["Default"]]);
});

it("accepts an unselected menu in another UI language and enables the first native choice", () => {
  const page = fixture("custom");
  document.documentElement.lang = "fr";
  const portal = page.open(["Rapide", "Réflexion"], "", "Exemple");
  page.trigger.querySelectorAll("span")[1]!.remove();
  page.trigger.setAttribute("aria-label", "Choisir le modèle, sélection actuelle Exemple");
  portal.setAttribute("aria-label", "Modèle et réflexion");
  const thinking = portal.firstElementChild!;
  thinking.setAttribute("aria-label", "Niveau de réflexion");
  thinking.firstElementChild!.textContent = "Niveau de réflexion";
  document.querySelector('[data-row-key]')!.remove();
  run();
  expect(portal.querySelector(".mtp-track")?.hasAttribute("aria-valuenow")).toBe(false);
  pressSliderKeys(portal, "End", "Enter");
  expect(page.send.mock.calls).toEqual([["Réflexion"]]);
});

it("accepts a native Default checkmark even when the trigger only displays the model", () => {
  const page = fixture("pi");
  page.open(["Default", "High"], "Default");
  page.caption("Example", "");
  page.trigger.querySelectorAll("span")[1]!.remove();
  const state = createWebProbe()(vi.fn())[0]!;
  expect(state.tiers.currentId).toBe("provider-default");
  state.selectTier("high");
  expect(page.send.mock.calls).toEqual([["High"]]);
});

it("rejects conflicting checkmarks or captions, a renamed target, and an unavailable radio", () => {
  const page = fixture("vendor");
  const portal = page.open(["A", "B"], "A");
  const probe = createWebProbe();
  const state = probe(vi.fn())[0]!, id = state.tiers.stops[1]!.id;
  const target = portal.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')[1]!;
  target.setAttribute("aria-disabled", "true"); state.selectTier(id);
  target.removeAttribute("aria-disabled");
  target.firstElementChild!.firstElementChild!.textContent = "C"; state.selectTier(id);
  target.firstElementChild!.firstElementChild!.textContent = "B";
  target.setAttribute("aria-checked", "true"); state.selectTier(id);
  expect(probe(vi.fn())).toEqual([]);
  target.setAttribute("aria-checked", "false"); page.caption("Example", "B");
  expect(probe(vi.fn())).toEqual([]);
  expect(page.send).not.toHaveBeenCalled();
});

it("submits to the live replacement row carrying the same unique native label exactly once", () => {
  const page = fixture("workbuddy");
  const portal = page.open(["Estimación", "実行"], "Estimación");
  const state = createWebProbe()(vi.fn())[0]!;
  const original = portal.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')[1]!;
  const replacement = original.cloneNode(true) as HTMLButtonElement;
  const submitted = vi.fn();
  replacement.addEventListener("click", submitted);
  original.replaceWith(replacement);
  const id = state.tiers.stops[1]!.id;
  state.selectTier(id); state.selectTier(id);
  expect(submitted).toHaveBeenCalledOnce();
  expect(page.send).not.toHaveBeenCalled();
});

it("recognizes an explicit Codex Ultra caption without borrowing a different provider's semantics", () => {
  const page = fixture("vendor", true);
  page.open(["低", "极致"], "极致");
  expect(createWebProbe()(vi.fn())[0]!.tiers.extreme).toBe(false);
  document.querySelector("[data-row-key]")!.remove();
  const wrapper = document.createElement("span");
  wrapper.innerHTML = '<button title="Codex" aria-label="选择 Harness，当前 Codex" aria-haspopup="menu"><svg></svg></button>';
  page.trigger.parentElement!.after(wrapper);
  const state = createWebProbe()(vi.fn())[0]!;
  expect(state.tiers.extreme).toBe(true);
  expect(state.tiers.stops[0]!.id).toBe("native-label:低");
});

it.each([false, true])("presents the native enabled state for a sole unselected choice (disabled=%s)", disabled => {
  const page = fixture("vendor");
  const portal = page.open(["唯一档"], "");
  portal.querySelector("button")!.disabled = disabled;
  run();
  const button = portal.querySelector<HTMLButtonElement>(".mtp-static")!;
  expect(button.disabled).toBe(disabled);
  expect(portal.querySelector(".mtp-track")).toBeNull();
  button.click();
  expect(page.send.mock.calls).toEqual(disabled ? [] : [["唯一档"]]);
});

it("drops the models a changed directory no longer lists", () => {
  const page = fixture();
  const probe = createWebProbe();
  const warn = vi.fn();
  page.open(en, "Low", "First");
  page.models(["First", "Second"]);
  expect(probe(warn)).toHaveLength(1);
  page.open(["Low", "High"], "High", "Second");
  expect(probe(warn)).toHaveLength(1);
  page.open(["Low", "High"], "High", "Second");
  page.models(["Second", "Third"]);
  expect(probe(warn)).toHaveLength(1);
  page.close();
  page.caption("First", "Low");
  expect(probe(warn)[0]?.tiers).toMatchObject({ triggerLabel: "Low", stops: [] });

  page.open(en, "High", "First");
  page.models(["First", "First", "Second"]);
  expect(probe(warn)).toEqual([]);
  page.open(en, "High", "First");
  expect(probe(warn)).toEqual([]);
});

it("separates a different Harness and an empty directory, and keeps verified tiers through a reload", () => {
  const page = fixture();
  const probe = createWebProbe();
  const warn = vi.fn();
  page.open();
  expect(probe(warn)).toHaveLength(1);
  page.close();
  document.querySelector("[data-harness-id]")!.setAttribute("data-harness-id", "pi");
  expect(probe(warn)[0]?.tiers).toMatchObject({ triggerLabel: "Low", stops: [] });
  const portal = page.open(["Low", "High"]);
  expect(probe(warn)).toHaveLength(1);
  portal.setAttribute("aria-busy", "true");
  expect(probe(warn)[0]).toMatchObject({ busy: true, webPortal: portal });
  page.close();
  // A reload neither adds what it showed while loading nor erases what was verified before it.
  expect(probe(warn)[0]?.tiers).toMatchObject({ currentIndex: 0, stops: [{ nativeLabel: "Low" }, { nativeLabel: "High" }] });
  page.open([], "");
  expect(probe(warn)).toEqual([]);
  expect(document.body.textContent).toContain("This model provides no reasoning effort levels.");
  expect(warn).not.toHaveBeenCalled();
});

it("reconciles replaced React rows, blocks repeat or busy commits and reclaims every mount", async () => {
  const page = fixture();
  page.open(["Low", "High"]);
  const host = run();
  const first = document.querySelector(".mtp-track")!;
  expect(first.getAttribute("aria-valuemax")).toBe("1");
  pressSliderKeys(document, "End", "Enter");
  expect(page.send.mock.calls).toEqual([["High"]]);
  const portal = page.open(en, "High");
  await vi.waitFor(() => expect(document.querySelector(".mtp-track")?.getAttribute("aria-valuemax")).toBe("5"));
  expect(portal.contains(first)).toBe(true);
  expect(document.querySelectorAll(".mtp-trigger-badge")).toHaveLength(1);
  page.trigger.setAttribute("aria-busy", "true");
  portal.setAttribute("aria-busy", "true");
  await vi.waitFor(() => expect(document.querySelector(".mtp-track")?.getAttribute("aria-disabled")).toBe("true"));
  pressSliderKeys(document, "End", "ArrowLeft", "Enter");
  expect(page.send).toHaveBeenCalledTimes(1);
  host.reclaim();
  expect(document.querySelector("[data-mtp-owned],[data-cx-web-ext-mount]")).toBeNull();
  expect(document.body.innerHTML).not.toContain("data-cx-ext-model-tier-picker-");
  expect(document.querySelectorAll('[role="menuitemradio"]')).toHaveLength(6);
});

it("routes keyboard entry to the slider only when the thinking pane owns the menu", async () => {
  const page = fixture();
  page.open();
  run();
  page.trigger.focus();
  const key = (el: Element, value: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true }));
  expect(key(page.trigger, "Tab")).toBe(false);
  expect(document.activeElement?.getAttribute("role")).toBe("slider");
  expect(key(document.activeElement!, "Escape")).toBe(true);
  document.activeElement instanceof HTMLElement && document.activeElement.blur();
  const group = page.models(["Example", "Other"]);
  await vi.waitFor(() => expect(group.hasAttribute("data-cx-ext-model-tier-picker-card")).toBe(true));
  expect(key(page.trigger, "ArrowDown")).toBe(true);
  const search = group.querySelector("input")!;
  search.focus();
  expect(key(search, "ArrowDown")).toBe(true);
  expect(document.activeElement).toBe(search);
});

it("rejects an unrelated portal even when it contains checked radio buttons", () => {
  const page = fixture();
  const portal = page.open();
  page.trigger.setAttribute("aria-controls", "different-menu");
  const impostor = portal.cloneNode(true) as Element;
  impostor.id = "different-menu";
  impostor.setAttribute("aria-label", "Permissions");
  document.body.append(impostor);
  expect(createWebProbe()(vi.fn())).toEqual([]);
});

it("reads Antigravity labels from the verified local CLI catalog only", () => {
  const page = fixture("antigravity");
  const probe = createWebProbe();
  page.open(["Low", "Medium", "XHigh"], "XHigh");
  expect(probe(vi.fn())[0]?.tiers.stops.map(stop => stop.id)).toEqual(["low", "medium", "xhigh"]);
  const remote = "web-remote:demo";
  document.querySelector("[data-row-key]")!.setAttribute("data-row-key", "session:" + remote);
  document.querySelector("[data-conversation-session]")!.setAttribute("data-conversation-session", remote);
  const choices = probe(vi.fn())[0]!.tiers.stops;
  expect(choices.map(t => t.nativeLabel)).toEqual(["Low", "Medium", "XHigh"]);
  expect(choices.map(t => t.id)).toEqual(["native-label:Low", "native-label:Medium", "native-label:XHigh"]);
});

it.each(["reload", "submit", "harness"])("keeps the verified directory through coalesced %s mutations", transition => {
  const page = fixture();
  const probe = createWebProbe();
  const warn = vi.fn();
  const portal = page.open();
  expect(probe(warn)).toHaveLength(1);
  const observer = new MutationObserver(() => {});
  observer.observe(document.body, { subtree: true, attributes: true, attributeOldValue: true });
  try {
    if (transition === "harness") {
      const identity = document.querySelector("[data-harness-id]")!;
      identity.setAttribute("data-harness-id", "pi");
      identity.setAttribute("data-harness-id", "codex");
    } else {
      if (transition === "submit") page.trigger.setAttribute("aria-busy", "true");
      portal.setAttribute("aria-busy", "true");
      if (transition === "submit") page.trigger.setAttribute("aria-busy", "false");
      portal.setAttribute("aria-busy", "false");
    }
    page.close();
    // A reload keeps the last verified stops until the menu is read again, a Harness ID that returns to
    // its previous value selects the same catalog, and a submit merely updates the current tier.
    expect(probe(warn, observer.takeRecords())[0]?.tiers.stops).toHaveLength(en.length);
  } finally { observer.disconnect(); }
});

it.each(["reuse", "remount"])("restores the confirmed chip after returning to a thread with a %s composer", async lifecycle => {
  let page = fixture();
  function setSession(id: string) {
    document.querySelector("[data-conversation-session]")!.setAttribute("data-conversation-session", id);
    document.querySelector("[data-row-key]")!.setAttribute("data-row-key", "session:" + id);
  }
  function switchTo(id: string) {
    if (lifecycle === "remount") page = fixture();
    setSession(id);
    page.caption("Example", "High");
  }
  const signalCount = () => document.querySelectorAll(".mtp-signal [data-lit=true]").length;
  const tone = () => document.querySelector(".mtp-trigger-badge")?.getAttribute("data-tone");
  // Local threads share the Host's model directory. Another thread is ranked before its menu opens.
  page.open(en, "High");
  run();
  expect(signalCount()).toBe(2);
  page.close();
  switchTo("second");
  await vi.waitFor(() => expect(page.trigger.querySelector(".mtp-signal")?.getAttribute("data-tone")).toBe("tier"));
  expect(tone()).toBe("tier");
  expect(document.querySelector(".mtp-trigger-badge")?.textContent).toBe("High");
  expect(signalCount()).toBe(2);
  // A directory update read in one thread replaces the positions in every thread.
  page.open(["Low", "High"], "High");
  await vi.waitFor(() => expect(signalCount()).toBe(4));
  page.close();
  switchTo("demo:1");
  await vi.waitFor(() => expect(signalCount()).toBe(4));
  expect(tone()).toBe("tier");
  expect(document.querySelector(".mtp-trigger-badge")?.textContent).toBe("High");
  expect(page.trigger.getAttribute("aria-expanded")).toBe("false");
  expect(page.send).not.toHaveBeenCalled();
  // A model never opened is ranked like the provider's newest verified list: High is its top stop.
  page.caption("Renamed model", "High");
  await vi.waitFor(() => expect(document.querySelector(".mtp-trigger-badge")?.textContent).toBe("High"));
  expect(signalCount()).toBe(4);
  expect(tone()).toBe("tier");
});

it("retains a verified chip with its sidebar collapsed, in another local session and with the same vector Harness selector", () => {
  const page = fixture();
  const wrapper = document.createElement("span");
  wrapper.innerHTML = '<button aria-haspopup="menu" title="Codex" aria-label="Select Harness, current Codex"><svg></svg></button>';
  page.trigger.parentElement!.after(wrapper);
  const probe = createWebProbe();
  const warn = vi.fn();
  page.open(en, "High");
  expect(probe(warn)[0]?.tiers.currentIndex).toBe(2);
  page.close();
  document.querySelector("[data-row-key]")!.remove();
  expect(probe(warn)[0]?.tiers.currentIndex).toBe(2);
  const node = document.querySelector("[data-conversation-session]")!;
  node.setAttribute("data-conversation-session", "draft-second");
  expect(probe(warn)[0]?.tiers.currentIndex).toBe(2);
  node.setAttribute("data-conversation-session", "demo:1");
  expect(probe(warn)[0]?.tiers.currentIndex).toBe(2);
  wrapper.querySelector("button")!.title = "Another Harness";
  wrapper.querySelector("button")!.setAttribute("aria-label", "Select Harness, current Another Harness");
  expect(probe(warn)[0]?.tiers).toMatchObject({ triggerLabel: "High", stops: [] });
});

it("renders a cold Codex Ultra directly from the native trigger without inventing a catalog", () => {
  const page = fixture("codex", true);
  page.caption("GPT-6.2-Astra", "极致");
  run();
  expect(document.querySelectorAll(".mtp-signal [data-lit=true]")).toHaveLength(4);
  const badge = document.querySelector<HTMLElement>(".mtp-trigger-badge")!;
  expect(badge.textContent).toBe("Ultra");
  expect(badge.dataset.extreme).toBe("true");
  expect(badge.style.getPropertyValue("--mtp-tier-level")).toBe("1");
  expect(document.querySelector('[role="slider"]')).toBeNull();
  expect(page.trigger.getAttribute("aria-expanded")).toBe("false");
  expect(page.send).not.toHaveBeenCalled();
});

it("keeps the composer tier whole when a phone row squeezes the model button", () => {
  // jsdom has no layout, so this pins the cascade. docs/dom-contracts.md records the measured phone row.
  const page = fixture("claude-code");
  page.caption("claude-opus-5-5", "Max");
  const style = document.createElement("style");
  style.textContent = readFileSync("src/core/styles.css", "utf8");
  document.body.append(style);
  run();
  const badge = page.trigger.querySelector<HTMLElement>(".mtp-trigger-badge")!;
  expect(badge.textContent).toBe("Max");
  const css = getComputedStyle(badge);
  // The model name already ellipsizes, so it gives up width first. The badge never shrinks into a clipped stub.
  expect(css.flexShrink).toBe("0");
  // Once the name is gone, the whole pill (padding included) ellipsizes inside the button instead of overflowing it.
  expect(css.boxSizing).toBe("border-box");
  expect(css.maxWidth).toBe("calc(100% - 37px)");
  expect(css.textOverflow).toBe("ellipsis");
});

it("shows canonical model names on desktop and phone while keeping native metadata, menu text and cache keys raw", async () => {
  const page = fixture("claude-code");
  const raw = "claude-team / claude-opus-4-5-20251101";
  const portal = page.open(["Low", "Medium", "High", "Max"], "Max", raw);
  const group = page.models([raw, "openai-codex / gpt-5.6-luna~fast"]);
  const hostName = page.trigger.querySelector("span")!;
  const style = document.createElement("style");
  style.textContent = readFileSync("src/core/styles.css", "utf8");
  document.body.append(style);
  const host = run();
  const full = page.trigger.querySelector<HTMLElement>(".mtp-model-name")!;
  const short = page.trigger.querySelector<HTMLElement>(".mtp-model-name-short")!;
  expect(full.textContent).toBe("Opus 4.5");
  expect(short.textContent).toBe("Opus 4.5");
  expect(full.getAttribute("aria-hidden")).toBe("true");
  expect(short.getAttribute("aria-hidden")).toBe("true");
  // Host text, tooltip, accessible name and every menu row stay untouched.
  expect(hostName.textContent).toBe(raw);
  expect(page.trigger.title).toBe(raw + " · Max");
  expect(page.trigger.getAttribute("aria-label")).toBe(`Select model, current ${raw}, reasoning effort Max`);
  expect(portal.querySelector('button[role="menuitem"] span')?.textContent).toBe(raw);
  expect([...group.querySelectorAll('button[role="menuitemradio"]')].map(b => b.getAttribute("title")))
    .toEqual([raw, "openai-codex / gpt-5.6-luna~fast"]);
  // Names stay directly before the tier pill.
  const order = Array.from(page.trigger.querySelectorAll(".mtp-model-name, .mtp-model-name-short, .mtp-trigger-badge"));
  expect(order.map(el => el.className)).toEqual(["mtp-model-name", "mtp-model-name-short", "mtp-trigger-badge"]);
  // Desktop hides the host name, shows the canonical full name without the 100px phone cap, and shrinks before the pill.
  expect(getComputedStyle(hostName).display).toBe("none");
  expect(getComputedStyle(full).display).not.toBe("none");
  expect(getComputedStyle(short).display).toBe("none");
  expect(getComputedStyle(full).minWidth).toBe("0px");
  expect(getComputedStyle(full).maxWidth).toBe("none");
  expect(getComputedStyle(full).flexShrink).toBe("1");
  expect(getComputedStyle(full).textOverflow).toBe("ellipsis");
  // Phone swaps to the short name with the host's 100px cap and compact stacked pill padding.
  document.body.setAttribute("data-phone", "");
  expect(getComputedStyle(hostName).display).toBe("none");
  expect(getComputedStyle(full).display).toBe("none");
  expect(getComputedStyle(short).display).toBe("block");
  expect(getComputedStyle(short).maxWidth).toBe("100px");
  expect(getComputedStyle(short).textOverflow).toBe("ellipsis");
  const pill = page.trigger.querySelector<HTMLElement>(".mtp-trigger-badge")!;
  const triggerGroup = page.trigger.querySelector<HTMLElement>(".mtp-trigger-group")!;
  expect(pill.dataset.tone).toBe("tier");
  expect(getComputedStyle(pill).paddingLeft).toBe("3px");
  expect(triggerGroup.dataset.phoneLayout).toBeUndefined();
  expect(getComputedStyle(triggerGroup).flexDirection).toBe("column");

  page.close();
  page.caption("openai-codex / gpt-5.6-luna~fast", "Ultra");
  await vi.waitFor(() => expect(full.textContent).toBe("GPT-5.6 Luna (Fast)"));
  expect(short.textContent).toBe("5.6 Luna (Fast)");
  expect(hostName.textContent).toBe("openai-codex / gpt-5.6-luna~fast");
  expect(page.trigger.title).toBe("openai-codex / gpt-5.6-luna~fast · Ultra");
  // Falling back when an open menu cannot be verified restores the host name instead of leaving a blank button.
  page.open(["Duplicate", "Duplicate"], "Duplicate", "openai-codex / gpt-5.6-luna~fast");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await vi.waitFor(() => expect(page.trigger.querySelector(".mtp-model-name")).toBeNull());
  expect(getComputedStyle(hostName).display).not.toBe("none");
  expect(hostName.textContent).toBe("openai-codex / gpt-5.6-luna~fast");
  expect(warn).toHaveBeenCalledTimes(1);

  page.close();
  await vi.waitFor(() => expect(page.trigger.querySelector(".mtp-model-name")?.textContent).toBe("GPT-5.6 Luna (Fast)"));
  // Unloading also removes the mark so the host name returns cleanly.
  host.reclaim();
  expect(getComputedStyle(hostName).display).not.toBe("none");
  expect(page.trigger.querySelector(".mtp-model-name")).toBeNull();
  document.body.removeAttribute("data-phone");
});

it("keeps modelKey, storage cache and tier lists separate when different raw names share a canonical name", () => {
  const probe = createWebProbe(), warn = vi.fn();
  const storageKey = "model-tier-picker:web-catalogs";

  // Source 1: Antigravity exposes "Claude Opus 5.5" with 3 tiers.
  const agy = fixture("antigravity");
  agy.open(["Low", "Medium", "High"], "High", "Claude Opus 5.5");
  const agyOpen = probe(warn)[0]!;
  expect(JSON.parse(agyOpen.modelKey)[1]).toBe("Claude Opus 5.5");
  expect(agyOpen.modelLabel).toBe("Claude Opus 5.5");
  expect(agyOpen.tiers.stops.map(s => s.id)).toEqual(["low", "medium", "high"]);

  // Source 2: Claude Code exposes "claude-opus-5-5" with 5 tiers and "claude-team / claude-opus-5-5" with 4 tiers.
  const cc = fixture("claude-code");
  cc.open(["Low", "Medium", "High", "Extra High", "Max"], "High", "claude-opus-5-5");
  const ccOpen = probe(warn)[0]!;
  expect(JSON.parse(ccOpen.modelKey)[1]).toBe("claude-opus-5-5");
  expect(ccOpen.tiers.stops.map(s => s.id)).toEqual(["low", "medium", "high", "xhigh", "max"]);

  cc.open(["Off", "Low", "Medium", "High"], "High", "claude-team / claude-opus-5-5");
  const teamOpen = probe(warn)[0]!;
  expect(JSON.parse(teamOpen.modelKey)[1]).toBe("claude-team / claude-opus-5-5");
  expect(teamOpen.tiers.stops.map(s => s.id)).toEqual(["off", "low", "medium", "high"]);

  // Closed chips restore each raw key's own verified tier list without merging by canonical name.
  cc.close();
  cc.caption("claude-opus-5-5", "High");
  expect(probe(warn)[0]?.tiers.stops.map(s => s.id)).toEqual(["low", "medium", "high", "xhigh", "max"]);
  cc.caption("claude-team / claude-opus-5-5", "High");
  expect(probe(warn)[0]?.tiers.stops.map(s => s.id)).toEqual(["off", "low", "medium", "high"]);

  const agyAgain = fixture("antigravity");
  agyAgain.caption("Claude Opus 5.5", "High");
  expect(probe(warn)[0]?.tiers.stops.map(s => s.id)).toEqual(["low", "medium", "high"]);

  const stored = localStorage.getItem(storageKey)!;
  expect(stored).toContain("Claude Opus 5.5");
  expect(stored).toContain("claude-opus-5-5");
  expect(stored).toContain("claude-team / claude-opus-5-5");
  expect(stored).not.toContain('"Opus 5.5"');
  expect(warn).not.toHaveBeenCalled();
});

it("shares a caption-only catalog across remounted local composers without treating its Harness name as an ID", () => {
  function setup(session: string, caption: string, label = "High") {
    const page = fixture();
    document.querySelector("[data-conversation-session]")!.setAttribute("data-conversation-session", session);
    document.querySelector("[data-row-key]")!.remove();
    const wrapper = document.createElement("span");
    wrapper.innerHTML = '<button aria-haspopup="menu"><svg></svg></button>';
    const button = wrapper.querySelector("button")!;
    button.title = caption;
    button.setAttribute("aria-label", "Select Harness, current " + caption);
    page.trigger.parentElement!.after(wrapper);
    page.caption("Shared model", label);
    return page;
  }
  const probe = createWebProbe();
  const warn = vi.fn();
  const first = setup("first", "My Provider");
  first.open(["Normal", "High", "Deep"], "High", "Shared model");
  expect(probe(warn)[0]?.tiers.currentIndex).toBe(1);
  first.close();
  expect(probe(warn)[0]?.tiers.currentIndex).toBe(1);
  // A new local conversation is ranked from the same provider's verified directory before its menu opens.
  const second = setup("second", "My Provider");
  expect(probe(warn)[0]?.tiers.currentIndex).toBe(1);
  second.open(["High", "Deep"], "High", "Shared model");
  expect(probe(warn)[0]?.tiers.currentIndex).toBe(0);
  // The latest verified directory also applies when returning to the first conversation.
  setup("first", "My Provider");
  expect(probe(warn)[0]?.tiers.currentIndex).toBe(0);
  setup("first", "Other provider");
  expect(probe(warn)[0]?.tiers).toMatchObject({ triggerLabel: "High", stops: [] });
  const next = setup("first", "Codex", "Ultra");
  expect(probe(warn)[0]?.tiers).toMatchObject({ currentId: "ultra", extreme: true, stops: [] });
  next.open(en, "Ultra", "Shared model");
  expect(probe(warn)[0]?.tiers.extreme).toBe(true);
  next.close();
  expect(probe(warn)[0]?.tiers).toMatchObject({ currentIndex: 5, extreme: true });
  expect(warn).not.toHaveBeenCalled();
});

it("keeps a caption-only chip unranked after different confirmed Harness IDs use the same name", () => {
  const page = fixture("vendor-one");
  const wrapper = document.createElement("span");
  wrapper.innerHTML = '<button aria-haspopup="menu" title="Shared" aria-label="Select Harness, current Shared"><svg></svg></button>';
  page.trigger.parentElement!.after(wrapper);
  const probe = createWebProbe(), warn = vi.fn();
  page.open(en, "High");
  expect(probe(warn)[0]?.tiers.currentIndex).toBe(2);
  page.close();
  document.querySelector("[data-harness-id]")!.setAttribute("data-harness-id", "vendor-two");
  expect(probe(warn)[0]?.tiers.triggerLabel).toBe("High");
  document.querySelector("[data-row-key]")!.remove();
  expect(probe(warn)[0]?.tiers).toMatchObject({ triggerLabel: "High", stops: [] });
});

it("keeps the latest confirmed positions after the provider ID disappears and reappears", () => {
  const page = fixture();
  const identity = document.querySelector("[data-row-key]")!;
  const wrapper = document.createElement("span");
  wrapper.innerHTML = '<button aria-haspopup="menu" title="Codex" aria-label="Select Harness, current Codex"><svg></svg></button>';
  page.trigger.parentElement!.after(wrapper);
  const probe = createWebProbe();
  page.open(en, "High");
  expect(probe(vi.fn())[0]?.tiers.currentIndex).toBe(2);
  identity.remove();
  page.open(["High", "Ultra"], "High");
  expect(probe(vi.fn())[0]?.tiers.currentIndex).toBe(0);
  page.close();
  document.body.prepend(identity);
  expect(probe(vi.fn())[0]?.tiers.currentIndex).toBe(0);
});

describe("verified directories across conversations", () => {
  const storageKey = "model-tier-picker:web-catalogs";
  const claudeLevels = ["Low", "Medium", "High", "Extra High", "Max"];
  // A new conversation shows only the Harness name. Its first message adds the sidebar row with the provider ID.
  function composer(session: string, model = "claude-opus-5-5", label = "Max", harness?: string) {
    const page = fixture(harness ?? "claude-code", true);
    document.querySelector("[data-conversation-session]")!.setAttribute("data-conversation-session", session);
    const row = document.querySelector("[data-row-key]")!;
    if (harness) row.setAttribute("data-row-key", "session:" + session);
    else row.remove();
    const wrapper = document.createElement("span");
    wrapper.innerHTML = '<button aria-haspopup="menu" title="Claude Code" aria-label="选择 Harness，当前 Claude Code"><svg></svg></button>';
    page.trigger.parentElement!.after(wrapper);
    page.caption(model, label);
    return page;
  }
  const remote = (host: string, session: string) => "web-remote:" +
    btoa(JSON.stringify([host, session])).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  it("ranks a new conversation before its menu opens and keeps the rank after its first message", () => {
    const probe = createWebProbe(), warn = vi.fn();
    const draft = composer("draft-1");
    expect(probe(warn)[0]?.tiers).toMatchObject({ triggerLabel: "Max", stops: [] });
    draft.open(claudeLevels, "Max", "claude-opus-5-5");
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(4);
    draft.open(["Low", "High"], "High", "claude-sonnet-5");
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(1);
    draft.close();

    composer("draft-2");
    const fresh = probe(warn)[0]!.tiers;
    expect(fresh).toMatchObject({ currentIndex: 4, extreme: false });
    expect(fresh.stops.map(option => option.nativeLabel)).toEqual(claudeLevels);
    // After the first message the same conversation has a real ID and the sidebar supplies claude-code.
    const sent = composer("01a2-real", "claude-opus-5-5", "Max", "claude-code");
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(4);
    // Re-verifying the same labels under the provider ID keeps every other model's positions.
    sent.open(claudeLevels, "Max", "claude-opus-5-5");
    expect(probe(warn)[0]?.tiers.currentId).toBe("max");
    sent.close();
    sent.caption("claude-sonnet-5", "High");
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(1);
    composer("draft-3", "claude-sonnet-5", "High");
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it("paints the purple tier chip in a new conversation without opening the menu", async () => {
    const first = composer("draft-1");
    first.open(claudeLevels, "Max", "claude-opus-5-5");
    run();
    first.close();
    await vi.waitFor(() => expect(first.trigger.getAttribute("aria-expanded")).toBe("false"));
    const next = composer("draft-2");
    await vi.waitFor(() => expect(next.trigger.querySelector(".mtp-signal")).not.toBeNull());
    const signal = next.trigger.querySelector<HTMLElement>(".mtp-signal")!;
    expect(signal.dataset.tone).toBe("tier");
    expect(signal.querySelectorAll("[data-lit=true]")).toHaveLength(4);
    expect(next.trigger.querySelector(".mtp-trigger-badge")?.getAttribute("data-tone")).toBe("tier");
    expect(next.send).not.toHaveBeenCalled();
  });

  it("restores verified chips after a reload without storing conversation IDs", () => {
    const page = composer("draft-secret-1");
    page.open(claudeLevels, "High", "claude-opus-5-5");
    expect(createWebProbe()(vi.fn())[0]?.tiers.currentIndex).toBe(2);
    page.close();
    const stored = localStorage.getItem(storageKey)!;
    expect(stored).toContain("claude-opus-5-5");
    expect(stored).not.toContain("draft-secret-1");
    // A reloaded page or reactivated extension has a new adapter instance.
    composer("draft-after-reload", "claude-opus-5-5", "High");
    run();
    const signal = document.querySelector<HTMLElement>(".mtp-signal")!;
    expect(signal.dataset.tone).toBe("tier");
    expect(signal.querySelectorAll("[data-lit=true]")).toHaveLength(3);
  });

  it("keeps each remote Host's directory separate, and remote drafts private to themselves", () => {
    const probe = createWebProbe(), warn = vi.fn();
    function at(session: string) {
      const page = fixture("deepseek-harness");
      document.querySelector("[data-conversation-session]")!.setAttribute("data-conversation-session", session);
      document.querySelector("[data-row-key]")!.setAttribute("data-row-key", "session:" + session);
      page.caption("Example", "High");
      return page;
    }
    at(remote("host-a", "one")).open(["Low", "High"], "High");
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(1);
    at(remote("host-a", "two"));
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(1);
    for (const session of [remote("host-b", "one"), "local-thread", "web-remote:draft-1"]) {
      at(session);
      expect(probe(warn)[0]?.tiers).toMatchObject({ triggerLabel: "High", stops: [] });
    }
    at("web-remote:draft-1").open(["High", "Deep"], "High");
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(0);
    at("web-remote:draft-2");
    expect(probe(warn)[0]?.tiers).toMatchObject({ triggerLabel: "High", stops: [] });
    at(remote("host-a", "three"));
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(1);
  });

  it("keeps the verified directory while an open menu cannot be verified", () => {
    const page = fixture();
    const probe = createWebProbe(), warn = vi.fn();
    const portal = page.open(en, "High");
    expect(probe(warn)).toHaveLength(1);
    portal.setAttribute("aria-label", "Unexpected");
    expect(probe(warn)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    page.close();
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(2);
  });

  it.each([
    ["truncated JSON", "{"],
    ["another version", JSON.stringify({ version: 2, catalogs: [], entries: [] })],
    ["malformed options", JSON.stringify({ version: 1, catalogs: [{ ambiguous: [], tiers: [["Example", [{ id: 1 }]]] }],
      entries: [{ source: "x", scope: "y", catalog: 0 }] })],
  ])("ignores unreadable stored directories (%s)", (_name, raw) => {
    localStorage.setItem(storageKey, raw);
    fixture();
    expect(createWebProbe()(vi.fn())[0]?.tiers).toMatchObject({ triggerLabel: "Low", stops: [] });
  });

  it("keeps the in-memory directory when storage is unavailable", () => {
    const store = {
      getItem: vi.fn((): string | null => { throw new Error("denied"); }),
      setItem: vi.fn((): void => { throw new Error("quota"); }),
    };
    const page = fixture();
    const probe = createWebProbe(store);
    page.open(en, "High");
    expect(probe(vi.fn())[0]?.tiers.currentIndex).toBe(2);
    page.close();
    expect(probe(vi.fn())[0]?.tiers.currentIndex).toBe(2);
    expect(store.setItem).toHaveBeenCalled();
  });
});

describe("stable identity and ranking", () => {
  const levels = ["Low", "Medium", "High", "XHigh"];
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  // A new conversation: no sidebar row, so the bitmap Harness icon is the only provider ID.
  function draft() {
    const page = fixture("antigravity", true);
    document.querySelector("[data-row-key]")!.remove();
    const wrapper = document.createElement("span");
    wrapper.innerHTML = '<button aria-haspopup="menu" aria-busy="false" title="Antigravity CLI" aria-label="选择 Harness，当前 Antigravity CLI"><img src="/harness-icons/antigravity"></button>';
    page.trigger.parentElement!.after(wrapper);
    return { page, harness: wrapper.querySelector("button")! };
  }
  function pending(harness: HTMLButtonElement, trigger: HTMLButtonElement, busy: boolean) {
    // ModelSelect's HarnessSelect renders a StateDot instead of its icon while a selection is pending.
    harness.setAttribute("aria-busy", String(busy));
    if (busy) harness.querySelector("img")!.replaceWith(document.createElement("span"));
    else harness.querySelector("span")!.replaceWith(Object.assign(document.createElement("img"), { src: "/harness-icons/antigravity" }));
    trigger.setAttribute("aria-busy", String(busy));
  }

  it("keeps one slider, its description and its badge while the Harness icon is a spinner", async () => {
    const { page, harness } = draft();
    const portal = page.open(levels, "High", "Gemini 4 Neon");
    run();
    const slider = portal.querySelector(".mtp-slider")!;
    const copy = () => portal.querySelector(".mtp-description")!.textContent;
    const before = copy();
    expect(before).not.toBe("");
    expect(portal.querySelector(".mtp-tier-badge")?.textContent).toBe("High");
    pending(harness, page.trigger, true);
    await frame(); await frame();
    expect(portal.querySelector(".mtp-slider")).toBe(slider);
    expect(copy()).toBe(before);
    expect(portal.querySelector(".mtp-tier-badge")?.textContent).toBe("High");
    pending(harness, page.trigger, false);
    await frame(); await frame();
    expect(portal.querySelector(".mtp-slider")).toBe(slider);
    expect(createWebProbe()(vi.fn())[0]?.tiers.stops.map(option => option.id)).toEqual(["low", "medium", "high", "xhigh"]);
  });

  it("ranks a model never opened like the provider's newest list, and otherwise on the shared ladder", () => {
    const { page } = draft();
    const probe = createWebProbe(), warn = vi.fn();
    page.open(levels, "High", "Gemini 4 Neon");
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(2);
    page.close();
    page.caption("Gemini 4 Carbon", "High");
    expect(probe(warn)[0]?.tiers).toMatchObject({ triggerLabel: "High", estimate: 2 / 3, extreme: false });
    page.caption("Gemini 4 Carbon", "Max");
    expect(probe(warn)[0]?.tiers).toMatchObject({ triggerLabel: "Max", estimate: 0.8 });
    run();
    const signal = document.querySelector<HTMLElement>(".mtp-signal")!;
    expect(signal.dataset.tone).toBe("tier");
    expect(signal.querySelectorAll("[data-lit=true]")).toHaveLength(3);
    expect(document.querySelector(".mtp-trigger-badge")?.getAttribute("data-tone")).toBe("tier");
    expect(warn).not.toHaveBeenCalled();
  });

  it("describes a provider's usual strength words even without a confirmed ID", () => {
    const page = fixture("deepseek-harness", true);
    const portal = page.open(["Off", "Low", "High", "Max"], "High");
    run();
    expect(portal.querySelector(".mtp-copy-area")?.hasAttribute("hidden")).toBe(false);
    expect(portal.querySelector(".mtp-description")?.textContent).toBe("多步拆解，适合复杂工程问题。");
  });

  it("replaces one model's stops on a new reading and keeps every other model", () => {
    const page = fixture();
    const probe = createWebProbe(), warn = vi.fn();
    page.open(en, "Max", "First");
    page.models(["First", "Second"]);
    probe(warn);
    page.open(["Low", "High"], "High", "Second");
    probe(warn);
    page.open(["Low", "Medium", "High"], "High", "Second");
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(2);
    page.close();
    page.caption("First", "Max");
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(4);
    page.caption("Second", "Medium");
    expect(probe(warn)[0]?.tiers.currentIndex).toBe(1);
  });
});
