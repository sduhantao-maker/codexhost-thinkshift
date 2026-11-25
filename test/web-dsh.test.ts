import { afterEach, expect, it, vi } from "vitest";
import { createWebProbe } from "../src/adapters/web-dsh";
import { startPicker, webDom } from "../src/adapters/runtime";
import { webHarness } from "./host-fixture";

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
afterEach(() => {
  for (const stop of disposers.splice(0)) stop();
  document.body.replaceChildren();
  document.documentElement.lang = "";
  vi.restoreAllMocks();
});

it("verifies Codex's localized radio buttons, preserves their order and caches a closed chip", () => {
  const page = fixture("codex", true);
  const probe = createWebProbe();
  const warn = vi.fn();
  expect(probe(warn)).toEqual([]);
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
  expect(createWebProbe()(warn)).toEqual([]);
  expect(warn).not.toHaveBeenCalled();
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

it("never takes identity from another selected conversation or stale retained effort", () => {
  const page = fixture();
  const probe = createWebProbe();
  page.open();
  expect(probe(vi.fn())).toHaveLength(1);
  page.close();
  page.caption("Example", "Custom");
  expect(probe(vi.fn())).toEqual([]);
  page.caption("Example", "Low");
  document.querySelector("[data-conversation-session]")!.setAttribute("data-conversation-session", "other");
  document.querySelector("[data-row-key]")!.setAttribute("aria-selected", "true");
  expect(probe(vi.fn())).toEqual([]);
  page.open();
  expect(probe(vi.fn())).toEqual([]);
});

it.each([
  ["codex", ["Low", "High", "New setting"]], ["codex", ["Low", "Low"]],
  ["claude-code", ["Default", "Auto", "High"]], ["deepseek-harness", ["Low", "High"]],
])("keeps the entire picker native for unsupported or ambiguous rows in %s", (harness, labels) => {
  const page = fixture(harness as string);
  page.open(labels as string[]);
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  const host = run();
  expect(document.querySelector("[data-mtp-owned]")).toBeNull();
  expect(warning).toHaveBeenCalledTimes(1);
  host.reclaim();
});

it("discards all cached models when the verified directory changes", () => {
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
  expect(probe(warn)).toEqual([]);

  page.open(en, "High", "First");
  page.models(["First", "First", "Second"]);
  expect(probe(warn)).toEqual([]);
  page.open(en, "High", "First");
  expect(probe(warn)).toEqual([]);
});

it("invalidates on a different Harness, an empty directory or an unverified loading transition", () => {
  const page = fixture();
  const probe = createWebProbe();
  const warn = vi.fn();
  page.open();
  expect(probe(warn)).toHaveLength(1);
  page.close();
  document.querySelector("[data-harness-id]")!.setAttribute("data-harness-id", "pi");
  expect(probe(warn)).toEqual([]);
  const portal = page.open(["Low", "High"]);
  expect(probe(warn)).toHaveLength(1);
  portal.setAttribute("aria-busy", "true");
  expect(probe(warn)).toEqual([]);
  page.close();
  expect(probe(warn)).toEqual([]);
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
  document.querySelectorAll<HTMLButtonElement>(".mtp-tick")[1]!.click();
  expect(page.send.mock.calls).toEqual([["High"]]);
  const portal = page.open(en, "High");
  await vi.waitFor(() => expect(document.querySelector(".mtp-track")?.getAttribute("aria-valuemax")).toBe("5"));
  expect(portal.contains(first)).toBe(true);
  expect(document.querySelectorAll(".mtp-trigger-badge")).toHaveLength(1);
  page.trigger.setAttribute("aria-busy", "true");
  portal.setAttribute("aria-busy", "true");
  await vi.waitFor(() => expect(document.querySelector(".mtp-track")?.getAttribute("aria-disabled")).toBe("true"));
  document.querySelectorAll<HTMLButtonElement>(".mtp-tick")[4]!.click();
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
  expect(probe(vi.fn())).toEqual([]);
});

it.each(["reload", "submit", "harness"])("replays coalesced %s mutations before rendering a closed chip", transition => {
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
    expect(probe(warn, observer.takeRecords())).toHaveLength(transition === "submit" ? 1 : 0);
  } finally { observer.disconnect(); }
});
