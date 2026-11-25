import type { TierModel } from "../core/tiers";

export type Marker = "hidden" | "card" | "row" | "search" | "group" | "tail" | "icon" | "header";

export interface PickerSnapshot {
  trigger: HTMLButtonElement;
  modelKey: string;
  tiers: TierModel;
  busy: boolean;
  chipParent: HTMLElement;
  sliderParent?: HTMLElement;
  marks: readonly (readonly [Element, Marker])[];
  selectTier(id: string): void;
  selectModel?(id: string): void;
  focusFrom?: readonly Element[];
}

export type PickerProbe = (warn: () => void, records?: readonly MutationRecord[]) => PickerSnapshot[];

export const editorSelector = '[contenteditable]:not([contenteditable="false"]), textarea, [role="textbox"]';
export const ownSelector = '[data-mtp-owned], [data-cx-web-ext-mount="model-tier-picker"]';
export function nativeChildren(parent: Element): Element[] {
  return Array.from(parent.children).filter(child => !child.matches(ownSelector));
}
