export type PhoneChipLevel = "stack" | "stack-no-chevron" | "stack-no-signal" | "tier" | "signal";
export type PhoneRoleLevel = "none" | "full" | "no-avatar" | "short" | "short-ellipsis";

export interface PhoneChipWidths {
  padding: number;
  gap: number;
  signal: number;
  chevron: number;
  name: number;
  tier: number;
}

export interface PhoneRoleWidths {
  full: number;
  noAvatar: number;
  short: number;
  minTruncated: number;
  hasShort: boolean;
  canTruncate: boolean;
}

export interface PhoneToolbarLayout {
  model: {
    level: PhoneChipLevel;
    required: number;
    available: number;
    showSignal: boolean;
    showChevron: boolean;
  };
  role: {
    level: PhoneRoleLevel;
    width: number;
  };
}

export const MIN_PHONE_NAME_WIDTH = 48;
export const MAX_PHONE_NAME_WIDTH = 100;

const ROLE_TITLE_SUFFIXES = [
  "工程师", "设计师", "负责人", "开发者",
  "专家", "助手", "顾问", "经理", "主管",
] as const;

const HAN_CHAR = /\p{Script=Han}/u;
const WORD_CHAR = /[\p{L}\p{N}]/u;

function graphemes(text: string) {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), part => part.segment);
  }
  return Array.from(text);
}

function rowWidth(padding: number, gap: number, ...parts: number[]) {
  let width = padding;
  let count = 0;
  for (const part of parts) {
    if (part <= 0) continue;
    width += part;
    count++;
  }
  return width + Math.max(0, count - 1) * gap;
}

function roleMinWidth(role: PhoneRoleWidths | undefined) {
  if (!role) return 0;
  if (role.canTruncate && role.minTruncated < role.short) return role.minTruncated;
  if (role.hasShort) return role.short;
  return role.noAvatar;
}

export function shortenRoleName(raw: string): string {
  const name = raw.trim();
  if (!name) return "";
  for (const suffix of ROLE_TITLE_SUFFIXES) {
    if (!name.endsWith(suffix)) continue;
    const stem = name.slice(0, -suffix.length).trim();
    return graphemes(stem).length >= 2 ? stem : name;
  }
  if (name.endsWith("员") || name.endsWith("师")) {
    const stem = name.slice(0, -1).trim();
    if (graphemes(stem).length >= 2) return stem;
  }
  return name;
}

export function minRoleTruncatedText(raw: string): string {
  const text = raw.trim();
  if (!text) return "";
  const parts = graphemes(text);
  let score = 0;
  let end = 0;
  for (let i = 0; i < parts.length; i++) {
    const ch = parts[i]!;
    if (HAN_CHAR.test(ch)) score += 3;
    else if (WORD_CHAR.test(ch)) score += 2;
    end = i + 1;
    if (score >= 6) break;
  }
  if (end >= parts.length) return text;
  const prefix = parts.slice(0, end).join("").trimEnd();
  return prefix.length < text.length ? prefix + "…" : text;
}

export function choosePhoneToolbarLayout(
  budget: number,
  model: PhoneChipWidths,
  role?: PhoneRoleWidths,
): PhoneToolbarLayout {
  const { padding, gap, signal, chevron, name, tier } = model;
  const maxModel = budget - roleMinWidth(role);
  const fullColumn = Math.max(Math.min(MAX_PHONE_NAME_WIDTH, name), tier);
  const minColumn = Math.max(Math.min(MIN_PHONE_NAME_WIDTH, name), tier);

  // Step 1: choose the model's core level assuming the role is at its minimum width.
  let level: PhoneChipLevel;
  let coreWidth: number;
  let required: number;
  let showSignal: boolean;
  let canChevron = false;

  const fullWithSignal = name > 0 ? rowWidth(padding, gap, signal, fullColumn) : Infinity;
  const fullNoSignal = name > 0 && tier > 0 ? rowWidth(padding, gap, fullColumn) : Infinity;
  const minNoSignal = name > 0 && tier > 0 ? rowWidth(padding, gap, minColumn) : Infinity;
  const tierNoSignal = tier > 0 ? rowWidth(padding, gap, tier) : Infinity;

  if (name > 0 && maxModel >= fullWithSignal) {
    level = "stack-no-chevron";
    coreWidth = fullWithSignal;
    required = fullWithSignal;
    showSignal = signal > 0;
    canChevron = true;
  } else if (name > 0 && tier > 0 && maxModel >= fullNoSignal) {
    level = "stack-no-signal";
    coreWidth = fullNoSignal;
    required = fullNoSignal;
    showSignal = false;
  } else if (name > 0 && tier > 0 && maxModel >= minNoSignal) {
    level = "stack-no-signal";
    coreWidth = maxModel;
    required = minNoSignal;
    showSignal = false;
  } else if (tier > 0 && maxModel >= tierNoSignal) {
    level = "tier";
    coreWidth = tierNoSignal;
    required = tierNoSignal;
    showSignal = false;
  } else {
    level = "signal";
    coreWidth = Math.max(0, signal);
    required = coreWidth;
    showSignal = signal > 0;
  }

  // Step 2: allocate the role within (budget - model core width).
  let roleLevel: PhoneRoleLevel = "none";
  let roleWidth = 0;
  if (role) {
    const roleAvail = budget - coreWidth;
    if (roleAvail >= role.full) {
      roleLevel = "full";
      roleWidth = role.full;
    } else if (roleAvail >= role.noAvatar) {
      roleLevel = "no-avatar";
      roleWidth = role.noAvatar;
    } else if (role.hasShort && roleAvail >= role.short) {
      roleLevel = "short";
      roleWidth = role.short;
    } else if (role.canTruncate && role.minTruncated < role.short) {
      roleLevel = "short-ellipsis";
      roleWidth = Math.max(role.minTruncated, Math.min(role.short, roleAvail));
    } else if (role.hasShort) {
      roleLevel = "short";
      roleWidth = role.short;
    } else {
      roleLevel = "no-avatar";
      roleWidth = role.noAvatar;
    }
  }

  // Step 3: add the chevron last when remaining width fits it.
  const modelAvailable = budget - roleWidth;
  const chevronExtra = chevron > 0 ? chevron + (coreWidth > padding ? gap : 0) : 0;
  const showChevron = canChevron && chevron > 0 && modelAvailable - coreWidth >= chevronExtra;
  if (showChevron) {
    level = "stack";
    required = coreWidth + chevronExtra;
  }

  return {
    model: { level, required, available: modelAvailable, showSignal, showChevron },
    role: { level: roleLevel, width: roleWidth },
  };
}
