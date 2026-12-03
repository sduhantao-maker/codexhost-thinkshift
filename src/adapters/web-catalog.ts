import { estimateLevel, normalizeTiers, type TierModel, type TierOption } from "../core/tiers";
import { webHarnessButton } from "./types";

export interface VerifiedCatalog {
  models?: string;
  ambiguous: Set<string>;
  tiers: Map<string, TierOption[]>;
}

interface Remembered {
  scope: string;
  harness?: string;
  caption?: string;
  catalog: VerifiedCatalog;
}

export type CatalogStore = Pick<Storage, "getItem" | "setItem">;

const storageKey = "model-tier-picker:web-catalogs";
const storageVersion = 1;
const maxEntries = 128;
const maxStoredChars = 256 * 1024;

function emptyCatalog(): VerifiedCatalog { return { tiers: new Map(), ambiguous: new Set() }; }
function knows(catalog: VerifiedCatalog, model: string) { return catalog.tiers.has(model) || catalog.ambiguous.has(model); }

/**
 * ui-model-selection gives every local session the same model directory and each remote session its Host's.
 * Verified tiers therefore follow the Host, not the conversation that happened to open the menu.
 */
export function catalogScope(session: string, lang: string, locale: string) {
  return JSON.stringify([catalogHost(session), lang, locale]);
}

function catalogHost(session: string) {
  const prefix = "web-remote:";
  if (!session.startsWith(prefix)) return "local";
  // ui-conversation encodes base64url(JSON.stringify([hostId, sessionId])). Remote drafts carry no Host ID.
  try {
    const encoded = session.slice(prefix.length).replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="));
    const pair: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0))));
    if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "string" && pair[0] && typeof pair[1] === "string") {
      return "remote:" + pair[0];
    }
  } catch { /* An undecodable remote session keeps its own scope. */ }
  return "session:" + session;
}

/** Verified provider IDs and display-only Harness captions use separate namespaces. A renamed Harness is a new source. */
export function catalogSource(scope: string, harness: string | undefined, caption: string | undefined) {
  return JSON.stringify(harness ? [scope, "id", harness, caption ?? null] : [scope, "caption", caption ?? null]);
}

function browserStore(): CatalogStore | undefined {
  try { return globalThis.localStorage ?? undefined; } catch { return undefined; }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
const optionalString = (value: unknown): value is string | undefined => value === undefined || typeof value === "string";

function readCatalog(value: unknown): VerifiedCatalog | undefined {
  if (!isRecord(value) || !optionalString(value.models) || !Array.isArray(value.ambiguous) || !Array.isArray(value.tiers) ||
      !value.ambiguous.every(model => typeof model === "string")) return;
  const tiers = new Map<string, TierOption[]>();
  for (const pair of value.tiers as unknown[]) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== "string" || !Array.isArray(pair[1])) return;
    const options: TierOption[] = [];
    for (const option of pair[1] as unknown[]) {
      if (!isRecord(option) || typeof option.id !== "string" || !option.id ||
          typeof option.nativeLabel !== "string" || !option.nativeLabel) return;
      options.push({ id: option.id, nativeLabel: option.nativeLabel });
    }
    tiers.set(pair[0], options);
  }
  return { ...(value.models !== undefined && { models: value.models }), ambiguous: new Set(value.ambiguous as string[]), tiers };
}

function load(store: CatalogStore | null | undefined) {
  const entries = new Map<string, Remembered>();
  try {
    const raw = store?.getItem(storageKey);
    const data: unknown = raw ? JSON.parse(raw) : undefined;
    if (!isRecord(data) || data.version !== storageVersion || !Array.isArray(data.catalogs) || !Array.isArray(data.entries)) return entries;
    const catalogs = (data.catalogs as unknown[]).map(readCatalog);
    for (const item of (data.entries as unknown[]).slice(-maxEntries)) {
      if (!isRecord(item) || typeof item.source !== "string" || typeof item.scope !== "string" ||
          !optionalString(item.harness) || !optionalString(item.caption) || typeof item.catalog !== "number") continue;
      const catalog = catalogs[item.catalog];
      if (!catalog) continue;
      entries.set(item.source, { scope: item.scope, catalog,
        ...(item.harness !== undefined && { harness: item.harness }), ...(item.caption !== undefined && { caption: item.caption }) });
    }
  } catch { entries.clear(); }
  return entries;
}

function serialize(entries: Map<string, Remembered>, skip = 0) {
  // Sources can share one catalog object. Store it once so the link survives a reload.
  const ids = new Map<VerifiedCatalog, number>();
  const catalogs: unknown[] = [];
  const stored: unknown[] = [];
  let index = 0;
  for (const [source, { scope, harness, caption, catalog }] of entries) {
    if (index++ < skip) continue;
    let id = ids.get(catalog);
    if (id === undefined) {
      ids.set(catalog, id = catalogs.length);
      catalogs.push({ ...(catalog.models !== undefined && { models: catalog.models }), ambiguous: [...catalog.ambiguous],
        tiers: [...catalog.tiers].map(([model, options]) => [model, options.map(({ id, nativeLabel }) => ({ id, nativeLabel }))]) });
    }
    stored.push({ source, scope, ...(harness !== undefined && { harness }), ...(caption !== undefined && { caption }), catalog: id });
  }
  return JSON.stringify({ version: storageVersion, catalogs, entries: stored });
}

/**
 * Only verified menu data is kept: never menu nodes or callbacks. It survives composer remounts,
 * new conversations on the same Host and, through the store, reloads and reactivation. Knowledge only
 * grows or is corrected: reading a model's menu replaces that model's stops, and a changed directory
 * drops only the models it no longer lists.
 */
export function createCatalogMemory(store: CatalogStore | null | undefined = browserStore()) {
  const entries = load(store);
  let saved = store ? serialize(entries) : "";
  let dirty = false;
  function read(source: string) { return entries.get(source)?.catalog ?? emptyCatalog(); }
  function remember(source: string, entry: Remembered) {
    entries.delete(source);
    entries.set(source, entry);
    if (entries.size > maxEntries) entries.delete(entries.keys().next().value!);
    dirty = true;
  }
  function observeIdentity(source: string, scope: string, harness: string, caption: string) {
    const known = entries.get(source);
    if (known?.caption !== caption || known.harness !== harness) {
      remember(source, { scope, harness, caption, catalog: known?.catalog ?? emptyCatalog() });
    }
  }
  /** With a model, prefer the newest catalog that verified it. Different Harness IDs behind one caption are ambiguous. */
  function byCaption(scope: string, caption: string | undefined, model?: string) {
    if (!caption) return;
    const matches = [...entries.values()].filter(entry => entry.scope === scope && entry.caption === caption);
    const ids = new Set(matches.flatMap(entry => entry.harness ? [entry.harness] : []));
    if (ids.size > 1) return null;
    const useful = (catalog: VerifiedCatalog) => model === undefined ? catalog.tiers.size > 0 || catalog.ambiguous.size > 0 : knows(catalog, model);
    return { catalog: matches.findLast(entry => useful(entry.catalog))?.catalog, harness: [...ids][0] };
  }
  /** A new conversation can show its Harness name before its ID. Its verified tiers still belong to that ID. */
  function closedCatalog(source: string, scope: string, harness: string | undefined, caption: string | undefined, model: string) {
    const own = harness ? entries.get(source)?.catalog : undefined;
    if (own && knows(own, model)) return own;
    const linked = byCaption(scope, caption, model);
    if (!linked?.catalog || (harness && linked.harness !== harness)) return own;
    return linked.catalog;
  }
  /** Verified stop lists of this provider's other models, newest first, for ranking a model never opened. */
  function ladders(source: string, scope: string, harness: string | undefined, caption: string | undefined) {
    const catalogs: VerifiedCatalog[] = [];
    const own = harness ? entries.get(source)?.catalog : undefined;
    if (own) catalogs.push(own);
    if (caption) {
      const matches = [...entries.values()].filter(entry => entry.scope === scope && entry.caption === caption);
      const ids = new Set(matches.flatMap(entry => entry.harness ? [entry.harness] : []));
      if (ids.size <= 1 && (!harness || ids.size === 0 || ids.has(harness))) {
        for (const entry of matches.reverse()) if (!catalogs.includes(entry.catalog)) catalogs.push(entry.catalog);
      }
    }
    return catalogs.flatMap(catalog => [...catalog.tiers.values()].reverse().filter(options => options.length));
  }
  /** Write after the probe pass. Storage can be unavailable or full; the in-memory catalog keeps working. */
  function persist(changed = false) {
    if (!store || !(changed || dirty)) return;
    dirty = false;
    let skip = 0;
    let text = serialize(entries);
    while (text.length > maxStoredChars && skip < entries.size) text = serialize(entries, ++skip);
    if (text === saved) return;
    try {
      store.setItem(storageKey, text);
      saved = text;
    } catch { /* Keep the in-memory catalog. */ }
  }
  return { read, remember, byCaption, closedCatalog, ladders, observeIdentity, persist };
}

const roleAria = [
  { prefix: "Select Role or Harness, current Role ", open: " (", close: ")" },
  { prefix: "选择角色或 Harness，当前角色 ", open: "（", close: "）" },
];

export interface WebHarnessControl {
  button: Element;
  title: string;
  caption: string;
  role?: string;
  roleName?: Element;
}

export function readWebHarness(trigger: Element): WebHarnessControl | null | undefined {
  const button = webHarnessButton(trigger);
  if (!button) return;
  const title = button.getAttribute("title");
  const aria = button.getAttribute("aria-label") ?? "";
  const format = roleAria.find(({ prefix }) => aria.startsWith(prefix));
  const avatar = button.querySelector(":scope > [data-role-avatar]");
  if (!format) {
    if (avatar) return null;
    if (title === null) return;
    return title && aria.includes(title) ? { button, title, caption: title } : null;
  }
  // Match both templates at the same boundary even when either name contains punctuation from them.
  const separator = " · ";
  for (let i = title?.indexOf(separator) ?? -1; title && i !== -1; i = title.indexOf(separator, i + 1)) {
    const role = title.slice(0, i);
    const caption = title.slice(i + separator.length);
    if (!role.trim() || !caption.trim() || aria !== format.prefix + role + format.open + caption + format.close) continue;
    const name = avatar?.nextElementSibling;
    return { button, title, caption, role, ...(name?.matches("span") && name.textContent === role && { roleName: name }) };
  }
  return null;
}

export function closedTiers(catalog: VerifiedCatalog | undefined, model: string, label: string, codex: boolean,
  siblings: readonly (readonly TierOption[])[] = []): TierModel | undefined {
  const ambiguous = catalog?.ambiguous.has(model);
  const options = catalog?.tiers.get(model);
  if (options?.length === 0) return;
  const current = options?.find(option => option.nativeLabel === label);
  if (!ambiguous && current && options) return normalizeTiers(options, current.id);
  // The visible Codex + Ultra pair establishes the highest effort, even before the menu supplies its stops.
  const ultra = !ambiguous && !options && codex && (label === "Ultra" || label === "极致");
  if (ultra) return { stops: [], currentIndex: -1, extreme: true, triggerLabel: "ultra", currentId: "ultra" };
  // Until this model's own stops are read, rank its label like the provider's other models, or on the
  // shared strength ladder. The estimate colors the chip; it never authorizes a selection.
  const estimate = estimateLevel(label, siblings);
  return { stops: [], currentIndex: -1, extreme: false, triggerLabel: label, ...(estimate !== undefined && { estimate }) };
}
