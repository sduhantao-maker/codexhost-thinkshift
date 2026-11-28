// ModelSelect focuses its trigger before submitting. On success it closes the menu only
// if focus is still in the trigger group or portal. Keep its original portal and native submit.
export function keepWebTierFocus(
  trigger: HTMLButtonElement, portal: HTMLElement, focusSlider: () => boolean,
  mount: (node: HTMLElement) => () => void, signal: AbortSignal,
) {
  const open = () => trigger.isConnected && portal.isConnected && trigger.getAttribute("aria-expanded") === "true" &&
    trigger.getAttribute("aria-controls") === portal.id;
  if (signal.aborted || !open() || document.activeElement !== trigger) return;

  const pending = document.createElement("span");
  pending.tabIndex = -1;
  pending.className = "mtp-pending-focus";
  pending.setAttribute("role", "group");
  pending.setAttribute("aria-label", /^zh/i.test(document.documentElement.lang) ? "正在应用档位" : "Applying tier");
  const remove = mount(pending);
  // Only the programmatic handoff belongs to this interaction. Real focus changes stay native.
  const handoff = (event: FocusEvent) => {
    if (event.relatedTarget === pending) event.stopPropagation();
  };
  trigger.addEventListener("focusout", handoff);
  try { pending.focus({ preventScroll: true }); }
  finally { trigger.removeEventListener("focusout", handoff); }
  if (document.activeElement !== pending || !open()) { remove(); return; }

  const listeners = new AbortController();
  let frame: number | undefined;
  function stop() {
    if (listeners.signal.aborted) return;
    listeners.abort(); observer.disconnect();
    signal.removeEventListener("abort", stop);
    if (frame !== undefined) cancelAnimationFrame(frame);
    remove();
  }
  function settle() {
    if (!open()) { stop(); return; }
    if (frame !== undefined || trigger.getAttribute("aria-busy") === "true") return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (!open() || document.activeElement !== pending) { stop(); return; }
      if (trigger.getAttribute("aria-busy") === "true") return;
      if (!focusSlider()) trigger.focus({ preventScroll: true });
      stop();
    });
  }
  const observer = new MutationObserver(settle);
  observer.observe(trigger, { attributes: true, attributeFilter: ["aria-busy", "aria-expanded", "aria-controls"] });
  pending.addEventListener("keydown", event => {
    if (event.key !== "Escape" && event.key !== "Tab") return;
    if (event.key === "Escape") event.preventDefault();
    if (open()) trigger.click();
    trigger.focus({ preventScroll: true }); stop();
  }, { signal: listeners.signal });
  pending.addEventListener("blur", event => {
    const destination = event.relatedTarget;
    if (destination instanceof Node && destination !== trigger && !portal.contains(destination) && open()) trigger.click();
    stop();
  }, { signal: listeners.signal });
  document.addEventListener("pointerdown", event => {
    if (event.target instanceof Node && !portal.contains(event.target) && !trigger.contains(event.target)) stop();
  }, { capture: true, signal: listeners.signal });
  window.addEventListener("blur", stop, { signal: listeners.signal });
  signal.addEventListener("abort", stop, { once: true });
  settle();
  return stop;
}
