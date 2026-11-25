export interface TierOption {
  id: string;
  nativeLabel: string;
}

export interface TierModel {
  stops: TierOption[];
  autoOption?: TierOption;
  currentId?: string;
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

export function signalBars(model: TierModel): number {
  if (model.stops.length === 0) return 0;
  if (model.extreme) return 4;
  if (model.currentIndex < 0 || model.stops.length === 1) return 1;
  return 1 + Math.round(model.currentIndex / (model.stops.length - 1) * 3);
}
