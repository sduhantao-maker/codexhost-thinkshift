import { editorSelector as editor, isSessionRow, isWebModelButton, ownSelector, sessionRows } from "./types";

export type Surface = "A" | "B" | "C";
type Scope = "picker" | "trigger" | "identity" | "card";
type Roots = Map<Element, Scope>;
type Deliver = (records: MutationRecord[], beforePaint?: boolean) => void;

const aControl = "[data-codexhost-model-control], [data-codexhost-agent-control]";
const bTrigger = 'button[data-composer-navigation-target="reasoning"]';
const cCard = "[data-composer-card]";
const modelPortal = '[id$="-menu"]';
const discovery = {
  A: aControl + ', [id$="-model-menu"], [id$="-model-submenu"]',
  B: bTrigger,
  C: cCard + ', ' + modelPortal + ', [data-harness-id], [data-row-key^="session:"], [data-row-key^="recent:"], [data-row-key^="linked:"]',
};
const cToggle = 'button[aria-haspopup="menu"]';
const modelLabel = /^(?:Select model(?:$|, current )|选择模型(?:$|，当前 ))/;
const harnessLabel = /^(?:Select Harness(?:$|, current )|选择 Harness(?:$|，当前 ))/;
const cardAttrs = ["aria-haspopup", "aria-label"];
const identityAttrs = ["data-harness-id", "data-row-key", "data-conversation-session", "data-sidebar-group", "role"];
const triggerAttrs = ["aria-expanded", "aria-controls"];
const anchorAttrs: Record<Surface, string[]> = {
  A: ["data-codexhost-model-control", "data-codexhost-agent-control", "id", "lang"],
  B: ["data-composer-navigation-target", "data-codex-composer-root"],
  C: ["data-composer-card", "data-conversation-session", "data-harness-id", "data-row-key", "data-sidebar-group", "id", "lang"],
};
const pickerAttrs = [...triggerAttrs, "aria-checked", "aria-busy", "aria-disabled", "aria-label", "aria-haspopup",
  "hidden", "disabled", "role", "title", "id", "style", "popover", "data-state", "data-agent", "src",
  "data-catalog-signature", "data-thinking-option-id", "data-model-id", "data-codexhost-model-thinking",
  "data-codexhost-retry-models"];

const scopeAttrs = { picker: pickerAttrs, trigger: triggerAttrs, identity: identityAttrs, card: cardAttrs };

// Collect on activation or a structural change, never on each token or keystroke.
function collect(surface: Surface): Roots {
  const roots: Roots = new Map();
  function add(el: Element | null, kind: Scope) {
    if (el && !el.closest(editor)) roots.set(el, kind);
  }
  if (surface === "A") {
    for (const control of document.querySelectorAll(aControl)) {
      if (control.closest(editor)) continue;
      add(control, "picker");
      const id = control.getAttribute("data-codexhost-model-control");
      if (id) for (const suffix of ["-model-menu", "-model-submenu"]) {
        const menu = document.getElementById(id + suffix);
        if (menu?.parentElement === document.body) add(menu, "picker");
      }
    }
  } else if (surface === "B") {
    for (const el of document.querySelectorAll('[data-codex-composer-root] ' + bTrigger)) add(el, "trigger");
  } else {
    for (const card of document.querySelectorAll(cCard)) {
      if (card.closest(editor)) continue;
      // The card also contains the editor, send button and attachment tools.
      // Watch their model/Harness siblings for text; the card only discovers those controls.
      add(card, "card");
      for (const trigger of card.querySelectorAll(cToggle)) {
        if (trigger.closest(editor)) continue;
        const label = trigger.getAttribute("aria-label") ?? "";
        if (harnessLabel.test(label)) { add(trigger, "picker"); continue; }
        if (!isWebModelButton(trigger)) continue;
        add(trigger, "picker");
        add(trigger.parentElement?.nextElementSibling?.querySelector(':scope > button[aria-haspopup="menu"][title]') ?? null, "picker");
        const portal = document.getElementById(trigger.getAttribute("aria-controls") ?? "");
        if (portal?.parentElement === document.body) add(portal, "picker");
      }
      const session = card.closest("[data-conversation-session]");
      add(session, "identity");
      const id = session?.getAttribute("data-conversation-session");
      if (!id) continue;
      for (const row of sessionRows(id)) {
        add(row, "identity");
        if (row.getAttribute("data-row-key")!.startsWith("linked:")) add(row.closest("[data-sidebar-group]"), "identity");
        for (const icon of row.querySelectorAll("[data-harness-id]")) add(icon, "identity");
      }
    }
  }
  return roots;
}

function containsAnchor(nodes: NodeList, selector: string) {
  for (const node of nodes) {
    if (!(node instanceof Element) || node.matches(editor) || node.matches(ownSelector)) continue;
    if (node.matches(selector) || (node.firstElementChild && node.querySelector(selector))) return true;
  }
  return false;
}

function mayChangeRoots(s: Surface, roots: Roots, r: MutationRecord, el: Element) {
  if (r.type === "childList") {
    const selector = s === "C" && el.closest(cCard)
      ? discovery.C + ", " + cToggle : discovery[s];
    return containsAnchor(r.addedNodes, selector) || containsAnchor(r.removedNodes, selector);
  }
  const attr = r.attributeName;
  if (!attr) return false;
  if (s === "A") return attr === "data-codexhost-model-control" || attr === "data-codexhost-agent-control" ||
    (attr === "id" && (/-model-(sub)?menu$/.test(el.id) || /-model-(sub)?menu$/.test(r.oldValue ?? "")));
  if (s === "B") return attr === "data-composer-navigation-target" || attr === "data-codex-composer-root";
  if ((attr === "aria-controls" || cardAttrs.includes(attr)) && el.matches("button") && el.closest(cCard)) {
    const label = el.getAttribute("aria-label") ?? "";
    const old = attr === "aria-label" ? r.oldValue ?? "" : "";
    return roots.has(el) || isWebModelButton(el) || harnessLabel.test(label) || modelLabel.test(old) || harnessLabel.test(old);
  }
  if (attr === "data-harness-id" || attr === "data-row-key") {
    const row = el.closest("[data-row-key]");
    if (roots.has(el) || (row && roots.has(row))) return true;
    if (attr !== "data-row-key") return false;
    for (const [node, scope] of roots) if (scope === "identity" && node.hasAttribute("data-conversation-session") &&
      isSessionRow(el, node.getAttribute("data-conversation-session")!)) return true;
    return false;
  }
  if (attr === "data-sidebar-group") return roots.has(el) || !!el.querySelector('[data-row-key^="linked:"]');
  return attr === "data-composer-card" || (attr === "data-conversation-session" && (roots.has(el) || !!el.querySelector(cCard))) ||
    (attr === "id" && (el.id.endsWith("-menu") || r.oldValue?.endsWith("-menu")));
}

function inScope(roots: Roots, r: MutationRecord, target: Element) {
  const kind = roots.get(target);
  if (r.type === "attributes") {
    if (kind === "card") return false;
    if (kind === "identity") return identityAttrs.includes(r.attributeName!);
    if (kind === "trigger") return triggerAttrs.includes(r.attributeName!);
  }
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (roots.get(el) !== "picker") continue;
    const own = target.closest(ownSelector);
    if (own) return r.type === "childList" && target.matches(".mtp-mount, .mtp-slot") && !!r.removedNodes.length;
    if (r.type === "childList") {
      // Ignore our inserts and editor replacements. A removed mount still needs repair.
      for (const node of r.removedNodes) if (!(node instanceof Element) || !node.matches(editor)) return true;
      for (const node of r.addedNodes) if (!(node instanceof Element) || !node.matches(ownSelector + ", " + editor)) return true;
      return false;
    }
    return r.type === "characterData" || pickerAttrs.includes(r.attributeName!);
  }
  return false;
}

interface Subscription { surface: Surface; roots: Roots; deliver: Deliver }

export function createPickerObserver() {
  const subscriptions = new Set<Subscription>();
  const observer = new MutationObserver(dispatch);

  function dispatch(records: MutationRecord[]) {
    let rebind = false;
    for (const sub of subscriptions) {
      const selected: MutationRecord[] = [];
      let refresh = false;
      for (const r of records) {
        const el = r.target instanceof Element ? r.target : r.target.parentElement;
        if (!el || el.closest(editor)) continue;
        if (inScope(sub.roots, r, el) || (sub.surface !== "B" && r.target === document.documentElement && r.attributeName === "lang")) selected.push(r);
        if (!refresh && !el.closest(ownSelector) && mayChangeRoots(sub.surface, sub.roots, r, el)) refresh = true;
      }
      const ready = sub.surface === "C" && selected.some(r => r.attributeName === "aria-busy" &&
        r.oldValue === "true" && r.target instanceof Element && r.target.parentElement === document.body &&
        r.target.matches(modelPortal) && r.target.getAttribute("aria-busy") === "false");
      if (refresh) {
        const next = collect(sub.surface);
        if (next.size !== sub.roots.size || [...next].some(([el, kind]) => sub.roots.get(el) !== kind)) {
          // The first Web portal can arrive with no previously observed trigger records.
          const opening = sub.surface === "C" && [...next].some(([el, kind]) =>
            kind === "picker" && el.parentElement === document.body && el.matches(modelPortal) && !sub.roots.has(el));
          sub.roots = next;
          rebind = true;
          // A new anchor (or its removal) alone is enough to reconcile.
          sub.deliver(selected, opening || ready);
          continue;
        }
      }
      if (selected.length) sub.deliver(selected, ready);
    }
    if (rebind) bind();
  }

  function bind() {
    observer.disconnect();
    if (!subscriptions.size) return;
    // Document discovery observes structural changes, never document-wide text. Limit
    // attributes here to those that can turn an existing element into/out of an anchor.
    const attrs = new Set<string>();
    for (const { surface } of subscriptions) {
      for (const name of anchorAttrs[surface]) attrs.add(name);
    }
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true,
      attributeFilter: [...attrs], attributeOldValue: true });
    for (const { roots } of subscriptions) for (const [el, kind] of roots) {
      const picker = kind === "picker";
      observer.observe(el, { childList: picker, subtree: picker || kind === "card", characterData: picker,
        attributes: true, attributeFilter: scopeAttrs[kind], attributeOldValue: true });
    }
  }

  return (surface: Surface, deliver: Deliver) => {
    dispatch(observer.takeRecords());
    const sub = { surface, deliver, roots: collect(surface) };
    subscriptions.add(sub); bind();
    return () => {
      subscriptions.delete(sub);
      dispatch(observer.takeRecords());
      bind();
    };
  };
}
