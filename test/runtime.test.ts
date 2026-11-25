import { afterEach, expect, it, vi } from "vitest";
import { normalizeTiers } from "../src/core/tiers";
import { desktopDom, startPicker, webDom } from "../src/adapters/runtime";
import type { PickerSnapshot } from "../src/adapters/types";
import { desktopHarness, webHarness } from "./host-fixture";

function fixture() {
  document.body.innerHTML = `<div data-codex-composer-root><div data-codexhost-model-control="demo" data-composer-card>
    <button id="trigger" data-composer-navigation-target="reasoning" aria-haspopup="menu" aria-controls="demo-model-menu" aria-label="Select model, current Mock model"><span>Mock model</span><i>low</i></button>
    </div></div><div role="menu" id="demo-model-menu"><button>low</button></div>`;
  const trigger = document.querySelector<HTMLButtonElement>("#trigger")!;
  const parent = document.querySelector<HTMLElement>('[role="menu"]')!;
  const selectTier = vi.fn();
  const snapshot: PickerSnapshot = { trigger, chipParent: trigger, modelKey: "demo", sliderParent: parent,
    tiers: normalizeTiers(["low", "high"].map(id => ({ id, nativeLabel: id })), "low"), busy: false,
    marks: [[trigger.querySelector("i")!, "hidden"], [parent.firstElementChild!, "hidden"]],
    focusFrom: [trigger], selectTier };
  return { trigger, parent, snapshot, selectTier };
}
afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it.each(["desktop", "web"])("%s coalesces 200 native changes into one frame and reclaims active work", async surface => {
  vi.useFakeTimers();
  const { trigger, parent, snapshot, selectTier } = fixture();
  const original = document.body.innerHTML;
  const probe = vi.fn(() => [snapshot]);
  let callback: FrameRequestCallback = () => { throw new Error("No pending frame"); };
  const raf = vi.fn((fn: FrameRequestCallback) => { callback = fn; return 17; });
  const cancel = vi.fn(); vi.stubGlobal("requestAnimationFrame", raf); vi.stubGlobal("cancelAnimationFrame", cancel);
  const dt = desktopHarness(); const web = webHarness();
  const stop = startPicker(surface === "desktop" ? "A" : "C", probe, surface === "desktop" ? desktopDom(dt.api) : webDom(web.api));
  expect(probe).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 200; i++) trigger.setAttribute("title", String(i));
  await Promise.resolve();
  expect(raf).toHaveBeenCalledTimes(1);
  callback(16); expect(probe).toHaveBeenCalledTimes(2);
  const track = parent.querySelector<HTMLElement>('[role="slider"]')!;
  trigger.focus(); trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
  expect(document.activeElement).toBe(track);
  track.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
  trigger.removeAttribute("title");
  await Promise.resolve(); expect(raf).toHaveBeenCalledTimes(2);
  if (surface === "web") web.reclaim(); else stop();
  stop();
  expect(cancel).toHaveBeenCalledWith(17);
  track.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  vi.advanceTimersByTime(3000);
  expect(selectTier).not.toHaveBeenCalled();
  expect(document.body.innerHTML).toBe(original);
  trigger.setAttribute("title", "after unload"); await Promise.resolve();
  expect(raf).toHaveBeenCalledTimes(2);
});

it("keeps a pending tier on unrelated mutations and consumes the next native snapshot", async () => {
  vi.useFakeTimers();
  const { trigger, parent, selectTier, snapshot } = fixture();
  let run: FrameRequestCallback = () => {};
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { run = fn; return 1; });
  const stop = startPicker("A", () => [snapshot], desktopDom(desktopHarness().api));
  parent.querySelectorAll<HTMLButtonElement>(".mtp-tick")[1]!.click();
  expect(selectTier).toHaveBeenCalledOnce();
  const text = () => parent.querySelector(".mtp-tier-badge")?.textContent;
  document.body.append(document.createElement("aside")); await Promise.resolve(); run(0);
  expect(text()).toBe("high");
  trigger.setAttribute("aria-busy", "false"); await Promise.resolve(); run(1);
  expect(text()).toBe("low"); stop();
});
it("warns once for an unrecognised picker and leaves native controls unchanged", async () => {
  const { trigger } = fixture();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  let run: FrameRequestCallback = () => {};
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { run = fn; return 1; });
  const stop = startPicker("B", report => { report(); return []; }, desktopDom(desktopHarness().api));
  const original = document.body.innerHTML;
  for (let i = 0; i < 3; i++) {
    trigger.setAttribute("aria-expanded", "true"); trigger.removeAttribute("aria-expanded");
    await Promise.resolve(); run(i);
  }
  expect(warn).toHaveBeenCalledTimes(1); expect(document.body.innerHTML).toBe(original); stop();
});

it("reuses desktop mount roots on reopen and repairs the slider after a native replacement", async () => {
  const { parent, snapshot } = fixture();
  let run: FrameRequestCallback = () => {};
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { run = fn; return 1; });
  let opened = true;
  const { sliderParent, ...closed } = snapshot;
  const host = desktopHarness();
  const mount = vi.spyOn(host.api.dom, "mount");
  const stop = startPicker("A", () => [opened ? snapshot : closed], desktopDom(host.api));
  const refresh = async () => {
    snapshot.trigger.setAttribute("aria-expanded", String(opened));
    await Promise.resolve(); run(0);
  };
  for (let i = 0; i < 3; i++) {
    opened = false; await refresh(); expect(parent.querySelector("[role=slider]")).toBeNull();
    opened = true; await refresh(); expect(parent.querySelectorAll("[role=slider]")).toHaveLength(1);
  }
  parent.querySelector(".mtp-slider")!.remove();
  await Promise.resolve(); run(1);
  expect(sliderParent!.querySelectorAll(".mtp-slider")).toHaveLength(1);
  expect(new Set(mount.mock.calls.map(([root]) => root)).size).toBe(3);
  stop();
});

it("restores earlier native marks when a later mount step fails", () => {
  const { snapshot } = fixture();
  const original = document.body.innerHTML;
  const host = desktopHarness();
  const mark = host.api.dom.mark;
  host.api.dom.mark = (el, name) => {
    if (el.tagName === "BUTTON") throw new Error("Fixture mark failure");
    mark(el, name);
  };
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const stop = startPicker("A", () => [snapshot], desktopDom(host.api));
  expect(warn).toHaveBeenCalledOnce();
  expect(document.body.innerHTML).toBe(original);
  stop();
});
