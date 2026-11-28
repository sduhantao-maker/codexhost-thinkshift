import { afterEach, expect, it, vi } from "vitest";
import { keepWebTierFocus } from "../src/adapters/web-tier-focus";

function fixture() {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="root"><button aria-controls="choices" aria-expanded="true" aria-busy="true"></button></div><div id="choices"><div tabindex="0"></div></div><input>';
  const trigger = document.querySelector("button")!;
  const portal = document.querySelector<HTMLElement>("#choices")!;
  const track = portal.firstElementChild as HTMLElement;
  const outside = document.querySelector("input")!;
  const life = new AbortController();
  const close = () => trigger.setAttribute("aria-expanded", "false");
  trigger.onclick = close;
  // The host dismisses on blur to another control and, upon success, while focus is inside its menu.
  document.querySelector<HTMLElement>("#root")!.addEventListener("focusout", e => { if (!(e.relatedTarget instanceof Node && portal.contains(e.relatedTarget))) close(); });
  trigger.focus();
  const restore = vi.fn(() => { track.focus(); return true; });
  keepWebTierFocus(trigger, portal, restore, node => { document.body.append(node); return () => node.remove(); }, life.signal);
  async function confirm() {
    trigger.setAttribute("aria-busy", "false");
    if (document.activeElement === trigger || portal.contains(document.activeElement)) close();
    await Promise.resolve(); await vi.advanceTimersByTimeAsync(30);
  }
  return { trigger, portal, track, outside, life, confirm, restore };
}
afterEach(() => { document.body.replaceChildren(); vi.useRealTimers(); });

it("keeps the native menu open across the host acknowledgment and restores slider focus", async () => {
  const f = fixture();
  expect(f.trigger.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement?.className).toBe("mtp-pending-focus");
  await f.confirm();
  expect(document.activeElement).toBe(f.track);
  expect(f.trigger.getAttribute("aria-expanded")).toBe("true");
  expect(document.querySelector(".mtp-pending-focus")).toBeNull();
});

it.each(["outside", "Escape", "abort"])("cleans up on %s while saving and never reopens a dismissed menu", async action => {
  const f = fixture();
  if (action === "outside") {
    f.outside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    f.trigger.setAttribute("aria-expanded", "false"); // Native document mousedown dismissal.
    f.outside.focus();
  } else if (action === "Escape") {
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  } else f.life.abort();
  await f.confirm();
  expect(document.querySelector(".mtp-pending-focus")).toBeNull();
  expect(f.restore).not.toHaveBeenCalled();
  if (action !== "abort") expect(f.trigger.getAttribute("aria-expanded")).toBe("false");
  if (action === "outside") expect(document.activeElement).toBe(f.outside);
});
