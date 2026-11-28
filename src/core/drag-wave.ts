const ns = "http://www.w3.org/2000/svg";
const wavelength = 144; // CSS pixels, independent of the current fill width.
let nextClip = 0;

export function createDragWave(fill: HTMLElement, signal: AbortSignal) {
  const material = document.createElement("span");
  material.className = "mtp-drag-material";
  material.setAttribute("aria-hidden", "true");
  material.style.opacity = "var(--mtp-drag-blend, 0)";
  const spectrum = document.createElement("span");
  spectrum.className = "mtp-spectrum";
  material.append(spectrum);
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
  const defs = document.createElementNS(ns, "defs");
  const clip = document.createElementNS(ns, "clipPath");
  clip.id = "mtp-drag-" + ++nextClip;
  clip.setAttribute("clipPathUnits", "userSpaceOnUse");
  const path = document.createElementNS(ns, "path");
  clip.append(path); defs.append(clip); svg.append(defs);
  fill.append(material, svg);
  fill.style.setProperty("--mtp-drag-clip", `url(#${clip.id})`);

  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let edges: number[] = [];
  let lastX: number | undefined;
  let inset = 0, width = 0, phase = 0, lead = 0;
  let drawnWidth = -1, drawnPhase = NaN;
  let inputTime = 0, paintTime = 0, blend = 0;
  let frame: number | undefined;
  let snap: ResizeObserver | undefined;

  function rest() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    snap?.disconnect(); snap = undefined;
    delete fill.dataset.waveDrag;
    fill.style.removeProperty("--mtp-drag-blend");
    blend = 0; lead = 0;
  }
  function cancel() { lastX = undefined; rest(); }
  signal.addEventListener("abort", cancel, { once: true });
  reduced?.addEventListener("change", cancel, { signal });
  document.addEventListener("visibilitychange", () => { if (document.hidden) cancel(); }, { signal });

  function outline(phasePx: number) {
    if (width === drawnWidth && phasePx === drawnPhase) return;
    drawnWidth = width; drawnPhase = phasePx;
    const upper: string[] = [], lower: string[] = [];
    for (let i = 0; i < edges.length; i += 2) {
      const x = width * i / (edges.length - 2);
      const top = edges[i]!, bottom = edges[i + 1]!;
      const room = Math.min(3.5, top - 0.25, 27.75 - bottom);
      const dy = room * Math.sin((x - phasePx) * 2 * Math.PI / wavelength);
      const horizontal = x.toFixed(2) + " ";
      upper.push(horizontal + (top + dy).toFixed(2));
      lower.push(horizontal + (bottom + dy).toFixed(2));
    }
    path.setAttribute("d", "M" + upper.join(" ") + "L" + lower.reverse().join(" ") + "Z");
  }

  function paint(now: number) {
    frame = undefined;
    if (!fill.isConnected || document.hidden || reduced?.matches) { cancel(); return; }
    const age = Math.max(0, now - inputTime);
    const dt = Math.max(0, now - paintTime);
    paintTime = now;
    const moving = lastX !== undefined && age < 90;
    blend = moving ? Math.min(1, blend + dt / 70) : Math.max(0, blend - dt / 165);
    if (!moving && blend === 0) { rest(); return; }
    // Reverse immediately while moving. After a pause, ease into the still-running idle mask.
    const pause = Math.max(0, age - 65);
    outline(phase + lead * Math.exp(-pause / 85) + pause * wavelength / 2800);
    if (!fill.hasAttribute("data-wave-drag")) fill.dataset.waveDrag = "";
    const opacity = blend.toFixed(3);
    if (fill.style.getPropertyValue("--mtp-drag-blend") !== opacity) fill.style.setProperty("--mtp-drag-blend", opacity);
    frame = requestAnimationFrame(paint);
  }

  function begin(x: number, rail: DOMRect) {
    if (signal.aborted || reduced?.matches || document.hidden) return;
    if (!edges.length) {
      const raw = getComputedStyle(fill).getPropertyValue("--mtp-wave-columns").trim();
      const values = raw.split(/\s+/).map(Number);
      if (values.length < 4 || values.length % 2 || !values.every(Number.isFinite)) return;
      edges = values;
    }
    snap?.disconnect(); snap = undefined;
    inset = Math.max(0, rail.left - fill.getBoundingClientRect().left);
    lastX = x;
    inputTime = performance.now();
  }

  function move(x: number) {
    if (lastX === undefined || x === lastX) return;
    const dx = x - lastX;
    const now = performance.now();
    if (frame === undefined) {
      phase = now * wavelength / 2800;
      paintTime = now;
      frame = requestAnimationFrame(paint);
    }
    // A short directional wake distinguishes a reversal from passing the same spot on the way out.
    const memory = Math.sign(lead) === Math.sign(dx) ? Math.exp(-(now - inputTime) / 90) : 0;
    lead = Math.min(11, Math.max(-11, lead * memory + dx * 0.18));
    phase += dx * 0.8;
    width = inset + x;
    lastX = x; inputTime = now;
  }

  function end() {
    lastX = undefined;
    if (frame === undefined || snap || typeof ResizeObserver === "undefined") return;
    // The fill snaps to the confirmed notch in CSS. Observe that tween only while fading out.
    snap = new ResizeObserver(entries => { if (entries[0]) width = entries[0].contentRect.width; });
    snap.observe(fill);
  }
  return { begin, move, end, cancel };
}
