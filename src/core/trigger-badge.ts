import { signalBars, type TierModel } from "./tiers";

export function createTriggerBadge(initial: TierModel) {
  const signal = document.createElement("span");
  signal.className = "mtp-signal";
  signal.setAttribute("aria-hidden", "true");
  const bars = Array.from({ length: 4 }, () => document.createElement("i"));
  signal.append(...bars);

  const badge = document.createElement("span");
  badge.className = "mtp-trigger-badge";
  let renderedBars = -1;

  function update(model: TierModel) {
    const count = signalBars(model);
    if (count !== renderedBars) {
      signal.hidden = count === 0;
      bars.forEach((bar, i) => { bar.dataset.lit = String(i < count); });
      renderedBars = count;
    }
    const extreme = String(model.extreme);
    if (badge.dataset.extreme !== extreme) {
      signal.dataset.extreme = badge.dataset.extreme = extreme;
    }
    const id = model.currentId?.toLowerCase() ?? "";
    const hidden = !id || (model.stops.length === 0 && !model.autoOption);
    if (badge.hidden !== hidden) badge.hidden = hidden;
    const label = hidden ? "" : model.extreme ? id : `· ${id}`;
    if (badge.textContent !== label) badge.textContent = label;
  }

  update(initial);
  return { signal, badge, update, destroy() { signal.remove(); badge.remove(); } };
}
