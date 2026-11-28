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
  currentIndex: number;
  extreme: boolean;
}

const autoIds = new Set(['auto', 'default', 'provider-default']);
export function isAutoId(id: string): boolean { return autoIds.has(id); }
export function isExtremeId(id: string): boolean { return id === 'ultra' || id === 'ultracode'; }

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
  if (model.triggerLabel && model.extreme) return 4;
  if (model.stops.length === 0) return model.autoOption ? 1 : 0;
  const id = model.stops[index]?.id;
  if (!id || id === 'off' || id === 'none') return 1;
  if (isExtremeId(id)) return 4;
  if (model.stops.length === 1) return 1;
  return 1 + Math.round(index / (model.stops.length - 1) * 3);
}
