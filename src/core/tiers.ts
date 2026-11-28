export interface TierOption {
  id: string;
  nativeLabel: string;
  disabled?: boolean;
}

export interface TierModel {
  stops: TierOption[];
  autoOption?: TierOption;
  currentId?: string;
  /** Host caption available before its menu has supplied the ordered stops. */
  triggerLabel?: string;
  /** With triggerLabel only: the label's estimated position, 0–1, until this model's own stops are read. */
  estimate?: number;
  currentIndex: number;
  extreme: boolean;
}

const autoIds = new Set(['auto', 'default', 'provider-default']);
export function isAutoId(id: string): boolean { return autoIds.has(id); }
export function isExtremeId(id: string): boolean { return id === 'ultra' || id === 'ultracode'; }

// Visible strength words across hosts and UI languages. They rank and describe a label for display only;
// a native button is always addressed through the id its own adapter assigned.
const strengthWords = new Map<string, string>([
  ['none', 'none'], ['off', 'off'], ['minimal', 'minimal'], ['low', 'low'], ['medium', 'medium'], ['high', 'high'],
  ['xhigh', 'xhigh'], ['extra high', 'xhigh'], ['max', 'max'], ['ultra', 'ultra'], ['ultracode', 'ultracode'],
  ['无', 'none'], ['关', 'off'], ['最低', 'minimal'], ['低', 'low'], ['中', 'medium'], ['高', 'high'],
  ['超高', 'xhigh'], ['极高', 'xhigh'], ['最大', 'max'], ['极致', 'ultra'],
]);
export function strengthWord(label: string): string | undefined {
  return strengthWords.get(label.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase());
}
const ladder = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'];

/**
 * Where a closed chip's label sits before its model's menu has been read: in the newest list from the
 * same provider that contains it, else on the shared strength ladder. Undefined when the label has no rank.
 */
export function estimateLevel(label: string, siblings: Iterable<readonly TierOption[]> = []): number | undefined {
  for (const options of siblings) {
    const stops = options.filter(option => !isAutoId(option.id));
    const index = stops.findIndex(option => option.nativeLabel === label);
    if (index >= 0) return stops.length === 1 ? 0.5 : index / (stops.length - 1);
  }
  const word = strengthWord(label);
  if (word === undefined) return;
  const index = word === 'ultracode' ? ladder.length - 1 : ladder.indexOf(word);
  return Math.max(0, index) / (ladder.length - 1);
}

/** The caller supplies this model's options in native catalog order. */
export function normalizeTiers(options: readonly TierOption[], currentId?: string): TierModel {
  const stops = options.filter(option => !isAutoId(option.id));
  const automatic = options.filter(option => isAutoId(option.id));
  const autoOption = automatic.find(option => option.id === currentId) ?? automatic[0];
  const currentIndex = stops.findIndex(option => option.id === currentId);
  return {
    stops, currentIndex,
    extreme: currentIndex >= 0 && isExtremeId(stops[currentIndex]!.id),
    ...(autoOption && { autoOption }),
    ...(currentId !== undefined && { currentId }),
  };
}

export function signalBars(model: TierModel, index = model.currentIndex): number {
  if (model.triggerLabel) {
    if (model.extreme) return 4;
    if (model.estimate === undefined) return 0;
    const word = strengthWord(model.triggerLabel);
    return word === 'off' || word === 'none' ? 1 : 1 + Math.round(model.estimate * 3);
  }
  if (model.stops.length === 0) return model.autoOption ? 1 : 0;
  const id = model.stops[index]?.id;
  if (!id || id === 'off' || id === 'none') return 1;
  if (isExtremeId(id)) return 4;
  if (model.stops.length === 1) return 1;
  return 1 + Math.round(index / (model.stops.length - 1) * 3);
}
