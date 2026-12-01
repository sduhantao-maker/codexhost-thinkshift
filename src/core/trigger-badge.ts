import { isExtremeId, signalBars, strengthWord, type TierModel } from "./tiers";
import { badgeLabel } from "./i18n";
import { canonicalModelName, specificModelName } from "./model-name";

export function applyTierTone(el: HTMLElement, model: TierModel, id: string | undefined, index: number) {
  let tone = "unknown";
  let level = 0;
  const extreme = model.triggerLabel ? model.extreme : index >= 0 && id !== undefined && isExtremeId(id);
  if (model.triggerLabel) {
    const word = strengthWord(model.triggerLabel);
    if (extreme) { tone = "tier"; level = 1; }
    else if (model.estimate === undefined) { tone = "unranked"; level = 0.5; }
    else if (word === "off" || word === "none") tone = "off";
    else { tone = "tier"; level = model.estimate; }
  } else if (model.autoOption && id === model.autoOption.id) tone = "auto";
  else if (index >= 0) {
    if (id === "off" || id === "none") tone = "off";
    else {
      tone = "tier";
      level = model.stops.length === 1 ? 0.5 : index / (model.stops.length - 1);
    }
  }
  if (el.dataset.extreme !== String(extreme)) el.dataset.extreme = String(extreme);
  if (el.dataset.tone !== tone) el.dataset.tone = tone;
  if (el.style.getPropertyValue("--mtp-tier-level") !== String(level)) el.style.setProperty("--mtp-tier-level", String(level));
}

export function createTriggerBadge(initial: TierModel) {
  const signal = document.createElement("span");
  signal.className = "mtp-signal";
  signal.setAttribute("aria-hidden", "true");
  const bars = Array.from({ length: 4 }, () => document.createElement("i"));
  signal.append(...bars);

  const badge = document.createElement("span");
  badge.className = "mtp-trigger-badge";
  // Desktop shows the canonical full name; phones swap to the shorter form via CSS.
  // The host button keeps its own title and accessible name.
  const name = document.createElement("span");
  name.className = "mtp-model-name";
  name.setAttribute("aria-hidden", "true");
  name.hidden = true;
  const shortName = document.createElement("span");
  shortName.className = "mtp-model-name-short";
  shortName.setAttribute("aria-hidden", "true");
  shortName.hidden = true;
  // One mount keeps the name directly before the pill, however often the host remounts either.
  const group = document.createElement("span");
  group.className = "mtp-trigger-group";
  group.append(name, shortName, badge);
  let renderedBars = -1;

  function syncGroupHidden() {
    const empty = name.hidden && shortName.hidden && badge.hidden;
    if (group.hidden !== empty) group.hidden = empty;
  }

  function setModelName(label: string | undefined) {
    const full = label ? canonicalModelName(label) : "";
    const short = label ? specificModelName(label) : "";
    if (name.textContent !== full) name.textContent = full;
    if (name.hidden !== !full) name.hidden = !full;
    if (shortName.textContent !== short) shortName.textContent = short;
    if (shortName.hidden !== !short) shortName.hidden = !short;
    syncGroupHidden();
  }

  function update(model: TierModel, previewId = model.currentId) {
    const index = previewId === model.currentId ? model.currentIndex : model.stops.findIndex(option => option.id === previewId);
    applyTierTone(signal, model, previewId, index);
    applyTierTone(badge, model, model.currentId, model.currentIndex);
    const count = signalBars(model, index);
    const hideSignal = count === 0 && !model.triggerLabel;
    if (signal.hidden !== hideSignal) signal.hidden = hideSignal;
    if (count !== renderedBars) {
      bars.forEach((bar, i) => { bar.dataset.lit = String(i < count); });
      renderedBars = count;
    }
    const confirmed = model.stops[model.currentIndex] ?? (model.autoOption?.id === model.currentId ? model.autoOption : undefined);
    const caption = badgeLabel(model.currentId, confirmed, model.triggerLabel);
    const hidden = !model.triggerLabel && (!caption || (model.stops.length === 0 && !model.autoOption));
    if (badge.hidden !== hidden) badge.hidden = hidden;
    const pill = badge.dataset.tone === "tier" || badge.dataset.tone === "auto";
    const label = hidden ? "" : model.triggerLabel || pill ? caption : `· ${caption}`;
    if (badge.textContent !== label) badge.textContent = label;
    syncGroupHidden();
  }

  update(initial);
  return { signal, badge, name, shortName, group, update, setModelName, destroy() { signal.remove(); group.remove(); badge.remove(); } };
}
