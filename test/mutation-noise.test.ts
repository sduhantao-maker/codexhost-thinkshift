// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { desktopDom, startPicker, webDom } from "../src/adapters/runtime";
import type { PickerProbe } from "../src/adapters/types";
import { desktopHarness, webHarness } from "./host-fixture";

const stops: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `
    <main role="log"><article id="transcript">stream</article></main><aside id="unrelated">stream</aside>
    <section data-codex-composer-root>
      <div data-codexhost-model-control="one"><button aria-haspopup="menu" aria-controls="one-model-menu" aria-expanded="true"></button></div>
      <div contenteditable="true">draft</div><textarea>draft</textarea><div role="textbox">draft</div>
    </section>
    <section data-codex-composer-root><button data-composer-navigation-target="reasoning" data-codex-intelligence-trigger="true"
      aria-haspopup="menu" aria-expanded="false"></button></section>
    <div id="one-model-menu" popover="manual" role="menu">
      <button role="menuitemradio" data-thinking-option-id="low" aria-checked="true"></button>
      <button role="menuitem" data-open-model-menu aria-controls="one-model-submenu"></button>
    </div>
    <div id="one-model-submenu" popover="manual" role="menu" data-codexhost-model-scrollable></div>
    <div data-conversation-session="test"><div data-composer-card>
      <button aria-haspopup="menu" aria-busy="false" aria-expanded="true" title="Example · Low"
        aria-label="Select model, current Example, reasoning effort Low" aria-controls="web-menu">
        <svg></svg><span>Example</span><span>Low</span><svg></svg></button>
      <div contenteditable="true">draft</div><textarea>draft</textarea><div role="textbox">draft</div>
    </div></div>
    <div id="web-menu" aria-busy="false" aria-label="Model and reasoning effort">
      <section role="menu" aria-label="Thinking"><button role="menuitemradio" aria-checked="true"></button></section></div>`;
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  document.body.replaceChildren();
  vi.useRealTimers();
});

function start() {
  const probes = { A: vi.fn<PickerProbe>(() => []), B: vi.fn<PickerProbe>(() => []), C: vi.fn<PickerProbe>(() => []) };
  const desktop = desktopDom(desktopHarness().api);
  stops.push(startPicker("A", probes.A, desktop), startPicker("B", probes.B, desktop));
  stops.push(startPicker("C", probes.C, webDom(webHarness().api)));
  for (const probe of Object.values(probes)) {
    expect(probe).toHaveBeenCalledOnce();
    probe.mockClear();
  }
  return probes;
}
async function frame() {
  await Promise.resolve();
  await vi.advanceTimersToNextFrame();
}

it.each(["transcript", "unrelated"])("ignores 1080 text and subtree mutations over 60 frames in %s", async id => {
  const probes = start();
  const log = document.getElementById(id)!;
  const text = log.firstChild as Text;
  let observed = 0;
  const counter = new MutationObserver(records => { observed += records.length; });
  counter.observe(log, { subtree: true, characterData: true, childList: true });
  try {
    for (let i = 0; i < 60; i++) {
      for (let j = 0; j < 6; j++) {
        text.data = `token-${i}-${j}`;
        log.append(document.createTextNode("x"));
        const wrapper = document.createElement("div");
        wrapper.append(document.createElement("span"));
        log.append(wrapper);
      }
      await frame();
    }
    expect(observed).toBe(1080);
    for (const probe of Object.values(probes)) expect(probe).not.toHaveBeenCalled();
  } finally { counter.disconnect(); }
});

it("delivers zero scans for 200 composing edits inside both kinds of composer", async () => {
  const probes = start();
  const fields = [...document.querySelectorAll<HTMLElement>('[contenteditable], textarea, [role="textbox"]')];
  let sequence = 0;
  for (let i = 0; i < 60; i++) {
    const end = Math.floor((i + 1) * 200 / 60);
    for (; sequence < end; sequence++) {
      const field = fields[sequence % fields.length]!;
      const value = "entry" + sequence;
      if (field instanceof HTMLTextAreaElement) field.value = value;
      (field.firstChild as Text).data = value;
      field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "x" }));
    }
    await frame();
  }
  expect(sequence).toBe(200);
  for (const probe of Object.values(probes)) expect(probe).not.toHaveBeenCalled();
});

it("routes manual-popover mutations to A and expanded reasoning-trigger mutations to B", async () => {
  const { A, B } = start();
  const option = document.querySelector("[data-thinking-option-id]")!;
  option.setAttribute("aria-checked", "false");
  option.setAttribute("aria-checked", "true");
  await frame();
  expect(A).toHaveBeenCalledOnce();
  expect(B).not.toHaveBeenCalled();
  A.mockClear();
  const trigger = document.querySelector("[data-composer-navigation-target]")!;
  trigger.setAttribute("aria-expanded", "true");
  trigger.setAttribute("aria-controls", "native-menu");
  const menu = document.createElement("div");
  menu.id = "native-menu";
  menu.setAttribute("role", "menu");
  menu.innerHTML = '<div role="group" data-model-picker-view="simple"><span data-model-picker-power-slider></span></div>';
  document.body.append(menu);
  await frame();
  expect(B).toHaveBeenCalledOnce();
  expect(A).not.toHaveBeenCalled();
});

it("continues routing changes from the body-level Web portal after activation", async () => {
  const { C } = start();
  document.querySelector("#web-menu button")!.setAttribute("aria-checked", "false");
  await frame();
  expect(C).toHaveBeenCalledOnce();
});

it("shares one Desktop observer and keeps unrelated Web composer tools quiet", async () => {
  const NativeObserver = globalThis.MutationObserver;
  let created = 0;
  vi.stubGlobal("MutationObserver", class extends NativeObserver {
    constructor(callback: MutationCallback) { super(callback); created++; }
  });
  try {
    const { A, B, C } = start();
    expect(created).toBe(2); // Desktop A+B together, plus Web C.
    const card = document.querySelector("[data-composer-card]")!;
    const send = document.createElement("button");
    card.append(send);
    for (let i = 0; i < 4; i++) {
      send.disabled = !send.disabled;
      send.setAttribute("aria-label", send.disabled ? "Send" : "Send message");
      send.replaceChildren(document.createElement("span"));
      await frame();
    }
    expect(A).not.toHaveBeenCalled(); expect(B).not.toHaveBeenCalled(); expect(C).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});

it("discovers a late Web trigger and linked portal, then drops the old portal on reassociation", async () => {
  const card = document.querySelector("[data-composer-card]")!;
  const trigger = card.querySelector("button")!;
  trigger.remove();
  const { A, B, C } = start();
  const wrapper = document.createElement("div");
  wrapper.append(trigger); card.append(wrapper);
  await frame();
  expect(C).toHaveBeenCalledOnce(); C.mockClear();
  const old = document.getElementById("web-menu")!;
  const replacement = document.createElement("div");
  replacement.id = "replacement-menu";
  const label = document.createTextNode("Low"); replacement.append(label);
  document.body.append(replacement);
  await frame(); expect(C).not.toHaveBeenCalled();
  trigger.setAttribute("aria-controls", replacement.id);
  await frame(); expect(C).toHaveBeenCalledOnce(); C.mockClear();
  old.append(document.createTextNode("old label"));
  await frame(); expect(C).not.toHaveBeenCalled();
  label.data = "High"; await frame(); expect(C).toHaveBeenCalledOnce(); C.mockClear();
  wrapper.remove(); await frame(); expect(C).toHaveBeenCalledOnce(); C.mockClear();
  label.data = "Low"; await frame(); expect(C).not.toHaveBeenCalled();
  expect(A).not.toHaveBeenCalled(); expect(B).not.toHaveBeenCalled();
});
