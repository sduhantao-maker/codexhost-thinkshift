import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNativeProbe } from "../src/adapters/desktop-native";

function fixture(contents: string, controls = "picker-menu") {
  document.body.innerHTML = `
    <div data-codex-composer-root>
      <button aria-haspopup="menu" data-composer-navigation-target="reasoning"
        data-selected-reasoning-effort="high" aria-expanded="true" aria-controls="${controls}">
        <span data-model-selection-label="example">Example</span>
        <span aria-hidden="true" data-reasoning-effort="high">High</span>
      </button>
    </div>
    <div id="picker-menu" role="menu">${contents}</div>
    <div role="log"><span>private transcript</span></div>`;
  return document.querySelector("button")!;
}

const radios = '<button role="menuitemradio" aria-checked="true" data-model-selected="true">Example</button>';
const power = `<div role="group" data-model-picker-view="simple"><div data-reasoning-slider>
  <div data-model-picker-power-slider><div><span data-selected="true"></span><span data-selected="false"></span></div>
  <button aria-pressed="false" data-selected="false" tabindex="-1">Preset</button></div></div></div>`;

describe("B · native Codex picker", () => {
  const warn = vi.fn();
  const save = vi.fn(async (_data: Record<string, unknown>) => {});
  const debug = vi.spyOn(console, "debug").mockImplementation(() => {});

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.removeItem("model-tier-picker:debug");
    debug.mockImplementation(() => {});
  });
  afterAll(() => debug.mockRestore());
  afterEach(() => { document.body.replaceChildren(); localStorage.removeItem("model-tier-picker:debug"); });

  it.each([power, `<div role="group" data-model-picker-view="advanced">${radios}</div>`])(
    "leaves known native views, model selections and storage untouched", view => {
      fixture(view);
      localStorage.setItem("model-tier-picker:debug", "1");
      const original = document.body.innerHTML;
      const clicks = vi.fn();
      document.getElementById("picker-menu")!.addEventListener("click", clicks);
      expect(createNativeProbe(save)(warn)).toEqual([]);
      expect(document.body.innerHTML).toBe(original);
      for (const spy of [warn, save, debug, clicks]) expect(spy).not.toHaveBeenCalled();
    });

  it("warns once on an associated unknown menu and leaves it intact with diagnostics off", () => {
    fixture(radios);
    const original = document.body.innerHTML;
    const probe = createNativeProbe(save);
    expect(probe(warn)).toEqual([]);
    probe(warn);
    expect(document.body.innerHTML).toBe(original);
    expect(warn).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
    expect(debug).not.toHaveBeenCalled();
  });

  it.each([
    '<div role="group" data-model-picker-view="future"><input type="range"></div>',
    power.replace('data-model-picker-view="simple"', 'data-model-picker-view="future"'),
    `<div role="group" data-model-picker-view="simple">${radios}</div>`,
    '<div role="group" data-model-picker-view="advanced"><div role="menuitemradio" aria-checked="true">High</div></div>',
  ])("diagnoses new view names and changed internals under a familiar group", contents => {
    fixture(contents);
    localStorage.setItem("model-tier-picker:debug", "1");
    expect(createNativeProbe(save)(warn)).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledOnce();
  });

  it("captures only allowlisted structural facts once per open, without reading inputs or transcript", () => {
    const trigger = fixture(`<button role="menuitemradio" aria-checked="true" data-thinking-option-id="high"
      class="Tick-example private-user" aria-label="private label"><span>High</span></button>
      <div role="menuitem" data-model-id="private-model" data-private-user="private attribute">private text</div>
      <div role="log"><button role="menuitemradio">Low</button></div>
      <input value="private input"><span contenteditable="true">private editor</span>`);
    const log = document.querySelector('#picker-menu [role="log"]')!;
    Object.defineProperty(log, "children", { get() { throw Error("Transcript accessed"); } });
    localStorage.setItem("model-tier-picker:debug", "1");
    const original = document.body.innerHTML;
    const probe = createNativeProbe(save);
    probe(warn); probe(warn);
    expect(save).toHaveBeenCalledOnce();
    expect(debug).toHaveBeenCalledOnce();
    const serialized = JSON.stringify(save.mock.calls[0]![0]);
    expect(serialized).toContain('"label":"High"');
    expect(serialized).toContain('"data-thinking-option-id":"high"');
    expect(serialized).not.toMatch(/private|Low|input|editor|transcript/iu);
    expect(document.body.innerHTML).toBe(original);
    trigger.setAttribute("aria-expanded", "false"); probe(warn);
    trigger.setAttribute("aria-expanded", "true"); probe(warn);
    expect(save).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("never follows an unrelated popup, ambiguous trigger, foreign composer or editable target", () => {
    const trigger = fixture(radios, "absent");
    const probe = createNativeProbe(save);
    localStorage.setItem("model-tier-picker:debug", "1");
    probe(warn);
    trigger.setAttribute("aria-controls", "picker-menu");
    const duplicate = trigger.cloneNode(true);
    trigger.after(duplicate); probe(warn);
    duplicate.parentNode!.removeChild(duplicate);
    const menu = document.getElementById("picker-menu")!;
    const foreign = document.createElement("div");
    foreign.setAttribute("data-codex-composer-root", "");
    document.body.append(foreign); foreign.append(menu); probe(warn);
    document.body.append(menu); menu.setAttribute("contenteditable", "plaintext-only"); probe(warn);
    for (const spy of [warn, save, debug]) expect(spy).not.toHaveBeenCalled();
  });
});
