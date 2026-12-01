import { normalizeTiers, type TierOption } from "../core/tiers";
import { editorSelector, nativeChildren, type Marker, type PickerProbe, type PickerSnapshot } from "./types";

// v0.26.1 renderer-model-picker.ts owns two separate manual popovers on document.body.
function menuFor(control: Element, id: string) {
  if (control.getAttribute("aria-controls") !== id) return;
  const menu = document.getElementById(id);
  if (menu?.parentElement === document.body && menu.matches('[role="menu"][popover="manual"]')) return menu;
}

function isBusy(trigger: HTMLButtonElement) {
  return trigger.disabled || trigger.getAttribute("aria-busy") === "true";
}

function select(button: HTMLButtonElement | undefined, menu: HTMLElement, trigger: HTMLButtonElement) {
  if (!button || !menu.isConnected || !menu.contains(button) || !trigger.isConnected || isBusy(trigger) ||
      button.disabled || button.getAttribute("aria-disabled") === "true" || button.getAttribute("aria-checked") !== "false") return false;
  button.click();
  return true;
}

function readControl(root: HTMLElement, warn: () => void): PickerSnapshot | undefined {
  if (root.hidden || root.style.display === "none" || !root.hasAttribute("data-catalog-signature")) return;
  const invalid = () => { warn(); return undefined; };
  const composer = root.dataset.codexhostModelControl;
  const triggers = nativeChildren(root).filter(child => child.matches('button[aria-haspopup="menu"][aria-controls]'));
  const trigger = triggers[0];
  if (!composer || triggers.length !== 1 || !(trigger instanceof HTMLButtonElement)) return invalid();
  if (trigger.hasAttribute("data-codexhost-retry-models")) return;

  const main = menuFor(trigger, composer + "-model-menu");
  if (!main) return invalid();
  const items = nativeChildren(main);
  const openModels = items.at(-1);
  if (!openModels?.matches('button[data-open-model-menu][role="menuitem"]')) return invalid();
  const models = menuFor(openModels, composer + "-model-submenu");
  if (!models) return invalid();
  // For zero options and for off alone, the host opens the model list directly.
  if (items.length === 1) return;

  const [name, secondary, errorMark, ...extra] = nativeChildren(trigger);
  if (!name?.matches("span[title]") || !secondary?.matches("span[data-codexhost-model-thinking]") ||
      !errorMark?.matches("span") || extra.length) return invalid();
  const heading = items[0]!;
  const divider = items.at(-2)!;
  if (!heading.matches('div[role="presentation"]') || !divider.matches('[role="separator"]')) return invalid();

  const options: TierOption[] = [];
  const tierButtons = new Map<string, HTMLButtonElement>();
  let selected: TierOption | undefined;
  for (const child of items.slice(1, -2)) {
    if (!(child instanceof HTMLButtonElement) || !child.matches('[role="menuitemradio"]')) return invalid();
    const id = child.dataset.thinkingOptionId;
    const text = nativeChildren(child)[0];
    const nativeLabel = text?.textContent?.trim();
    const checked = child.getAttribute("aria-checked");
    if (!id || !text?.matches("span") || !nativeLabel || tierButtons.has(id) ||
        (checked !== "true" && checked !== "false")) return invalid();
    const option = { id, nativeLabel, ...((child.disabled || child.getAttribute("aria-disabled") === "true") && { disabled: true }) };
    if (checked === "true") {
      if (selected) return invalid();
      selected = option;
    }
    options.push(option);
    tierButtons.set(id, child);
  }
  if (!options.length) return invalid();
  if (options.length === 1 && options[0]!.id === "off") return;

  const modelButtons = new Map<string, HTMLButtonElement>();
  let currentModel: HTMLButtonElement | undefined;
  for (const row of nativeChildren(models).filter(child => child.hasAttribute("data-codexhost-model-row"))) {
    const buttons = nativeChildren(row).filter(child => child.matches('button[data-model-id][role="menuitemradio"]'));
    const button = buttons[0];
    if (buttons.length !== 1 || !(button instanceof HTMLButtonElement)) return invalid();
    const id = button.dataset.modelId;
    const checked = button.getAttribute("aria-checked");
    if (!id || modelButtons.has(id) || (checked !== "false" && checked !== "true")) return invalid();
    if (checked === "true") {
      if (currentModel) return invalid();
      currentModel = button;
    }
    modelButtons.set(id, button);
  }
  // An open menu may momentarily retain old model rows while the catalog reloads.
  if (!currentModel || nativeChildren(currentModel)[0]?.getAttribute("title") !== name.getAttribute("title")) {
    return isBusy(trigger) ? undefined : invalid();
  }

  const modelLabel = name.getAttribute("title")?.trim();
  const marks: [Element, Marker][] = [[errorMark, "tail"]];
  if (modelLabel) marks.push([name, "name"]);
  if (selected && secondary.textContent === selected.nativeLabel) marks.push([secondary, "hidden"]);
  else marks.push([secondary, "tail"]);
  const open = main.matches(":popover-open");
  if (open) {
    marks.push([main, "card"], [heading, "hidden"], [divider, "hidden"], [openModels, "row"]);
    for (const button of tierButtons.values()) marks.push([button, "hidden"]);
  }
  if (models.matches(":popover-open")) {
    marks.push([models, "card"]);
    for (const button of modelButtons.values()) marks.push([button, "row"]);
    const search = models.querySelector(':scope > div > input[type="search"]');
    const group = models.querySelector(':scope > div > div > [role="presentation"]');
    const header = search?.parentElement;
    if (header && group?.parentElement?.parentElement === header) marks.push([header, "header"]);
    if (search && !search.hasAttribute("hidden")) marks.push([search, "search"]);
    if (group) marks.push([group, "group"]);
  }

  const harnesses = Array.from(document.querySelectorAll<HTMLElement>("[data-codexhost-agent-control]"))
    .filter(control => control.dataset.codexhostAgentControl === composer);
  if (harnesses.length > 1) return invalid();
  const harnessId = harnesses[0]?.querySelector(":scope > button > span[data-agent]")?.getAttribute("data-agent");
  return {
    trigger, chipParent: trigger, modelKey: JSON.stringify([harnessId ?? "", currentModel.dataset.modelId]),
    ...(modelLabel && { modelLabel }), marks,
    tiers: normalizeTiers(options, selected?.id), busy: isBusy(trigger),
    ...(open && { sliderParent: main, focusFrom: [trigger, main, openModels, ...tierButtons.values()] }),
    selectTier(id) {
      const submitted = select(tierButtons.get(id), main, trigger);
      // The Desktop renderer hides its manual popover synchronously before submitting.
      // Keep the same panel on screen in this event, with its native outside/Escape dismissal.
      if (submitted && open && main.isConnected && root.isConnected && root.style.display !== "none" &&
          !main.matches(":popover-open") && document.activeElement === trigger) {
        if (trigger.disabled) main.showPopover?.();
        else trigger.click();
        if (main.matches(":popover-open")) main.querySelector<HTMLElement>(".mtp-track, .mtp-auto, .mtp-static")?.focus({ preventScroll: true });
      }
    },
    selectModel: id => select(modelButtons.get(id), models, trigger),
  };
}

export const readDesktopHarness: PickerProbe = warn => {
  const snapshots: PickerSnapshot[] = [];
  for (const root of document.querySelectorAll<HTMLElement>("div[data-codexhost-model-control]")) {
    if (root.closest(editorSelector)) continue;
    const snapshot = readControl(root, warn);
    if (snapshot) snapshots.push(snapshot);
  }
  return snapshots;
};
