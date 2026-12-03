import type { TierModel } from "../core/tiers";

export type Marker = "hidden" | "card" | "row" | "search" | "group" | "tail" | "icon" | "header" | "name";

export interface PickerSnapshot {
  trigger: HTMLButtonElement;
  modelKey: string;
  tiers: TierModel;
  busy: boolean;
  chipParent: HTMLElement;
  /** The host's visible model name. Desktop shows its canonical form and phones show its short form in place of the element marked "name". */
  modelLabel?: string;
  webRoleName?: Element;
  sliderParent?: HTMLElement;
  webPortal?: HTMLElement;
  marks: readonly (readonly [Element, Marker])[];
  selectTier(id: string): boolean | void;
  selectModel?(id: string): void;
  focusFrom?: readonly Element[];
}

export type PickerProbe = (warn: () => void, records?: readonly MutationRecord[]) => PickerSnapshot[];

export const editorSelector = '[contenteditable]:not([contenteditable="false"]), textarea, [role="textbox"]';
export const ownSelector = '[data-mtp-owned], [data-cx-web-ext-mount="model-tier-picker"]';
export function nativeChildren(parent: Element): Element[] {
  return Array.from(parent.children).filter(child => !child.matches(ownSelector));
}

export function webHarnessButton(trigger: Element) {
  return trigger.parentElement?.nextElementSibling?.querySelector(':scope > button[aria-haspopup="menu"]');
}

export function isWebModelButton(button: Element) {
  const aria = button.getAttribute("aria-label") ?? "";
  if (/^(?:Select model(?:$|, current )|选择模型(?:$|，当前 ))/.test(aria)) return true;
  // Other UI languages share the 0.28.1 trigger structure and repeat the native selection in its title and accessible name.
  const parts = nativeChildren(button);
  const model = parts[1]?.textContent;
  const effort = parts.length === 4 ? parts[2]?.textContent : undefined;
  return !!model && parts[0]?.matches("svg") && parts[1]?.matches("span") && parts.at(-1)?.matches("svg") &&
    (parts.length === 3 || (parts.length === 4 && parts[2]?.matches("span"))) &&
    button.getAttribute("title") === (effort ? model + " · " + effort : model) && aria.includes(model) && (!effort || aria.includes(effort));
}

export function isSessionRow(row: Element | null, session: string) {
  if (!row?.matches('[role="treeitem"]')) return false;
  const key = row.getAttribute("data-row-key");
  if (key === "session:" + session || key === "recent:" + session) return true;
  // Group and session identifiers may both contain colons. Verify the full linked key.
  const group = row.closest("[data-sidebar-group]")?.getAttribute("data-sidebar-group");
  return !!group && key === "linked:" + group + ":" + session;
}

export function sessionRows(session: string) {
  const id = CSS.escape(session);
  const candidates = document.querySelectorAll(
    `[data-row-key="session:${id}"], [data-row-key="recent:${id}"], [data-row-key^="linked:"][data-row-key$=":${id}"]`);
  return Array.from(candidates).filter(row => isSessionRow(row, session));
}
