import type { createTriggerBadge } from "../core/trigger-badge";
import type { HostApi, HostMount, Mounted } from "./runtime";
import {
  choosePhoneToolbarLayout,
  minRoleTruncatedText,
  shortenRoleName,
  type PhoneChipWidths,
  type PhoneRoleLevel,
  type PhoneRoleWidths,
} from "./web-chip-layout";

const SYMMETRIC_ROLE_PADDING = 12;
const DEFAULT_SIGNAL_WIDTH = 15;

function horizontalPadding(style: CSSStyleDeclaration) {
  return (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
}

function horizontalBorder(style: CSSStyleDeclaration) {
  return (parseFloat(style.borderLeftWidth) || 0) + (parseFloat(style.borderRightWidth) || 0);
}

function horizontalMargin(style: CSSStyleDeclaration) {
  return (parseFloat(style.marginLeft) || 0) + (parseFloat(style.marginRight) || 0);
}

function roundTenths(px: number) {
  return Math.round(px * 10) / 10;
}

function setDataset(el: HTMLElement, key: string, value: string | undefined) {
  if (value === undefined) {
    if (key in el.dataset) delete el.dataset[key];
  } else if (el.dataset[key] !== value) {
    el.dataset[key] = value;
  }
}

function collectFlowChildren(parent: Element, out: Element[], includeHidden: boolean) {
  for (const child of parent.children) {
    const style = getComputedStyle(child);
    if (style.display === "contents") {
      collectFlowChildren(child, out, includeHidden);
      continue;
    }
    if (style.position === "absolute" || style.position === "fixed") continue;
    if (!includeHidden && style.display === "none") continue;
    out.push(child);
  }
}

// CodexHost 0.52 pins the Harness seat at the end of the phone toolbar, outside its flow, and shows
// the role avatar alone. Such a role takes no width from the model and is left to the host.
function outOfFlow(el: Element, stop: Element | null) {
  for (let node: Element | null = el; node && node !== stop; node = node.parentElement) {
    const { position } = getComputedStyle(node);
    if (position === "absolute" || position === "fixed") return true;
  }
  return false;
}

function availableTriggerWidth(trigger: HTMLElement, scrollport: HTMLElement) {
  const scrollStyle = getComputedStyle(scrollport);
  if (scrollStyle.display === "none" || scrollStyle.display === "contents") return undefined;
  let available = scrollport.clientWidth - horizontalPadding(scrollStyle);
  const watched = new Set<Element>([scrollport]);
  let branch: Element = trigger;
  for (let parent = trigger.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (style.display === "contents") {
      if (parent === scrollport) break;
      continue;
    }
    const isFlex = style.display === "flex" || style.display === "inline-flex";
    if (isFlex) {
      watched.add(parent);
      const all: Element[] = [];
      collectFlowChildren(parent, all, true);
      const visible: Element[] = [];
      for (const item of all) {
        if (item !== branch && !item.contains(branch)) watched.add(item);
        if (getComputedStyle(item).display !== "none") visible.push(item);
      }
      const gap = parseFloat(style.columnGap) || 0;
      let others = Math.max(0, visible.length - 1) * gap;
      for (const item of visible) {
        if (item === branch || item.contains(branch)) continue;
        others += item.getBoundingClientRect().width + horizontalMargin(getComputedStyle(item));
      }
      available -= others;
    }
    available -= horizontalMargin(getComputedStyle(branch));
    if (parent === scrollport) break;
    available -= horizontalPadding(style) + horizontalBorder(style);
    branch = parent;
  }
  return { available, watched };
}

export function trackWebChipSize(
  trigger: HTMLButtonElement,
  chip: ReturnType<typeof createTriggerBadge>,
  api: HostApi,
  mount?: HostMount,
) {
  if (typeof ResizeObserver === "undefined") return;
  let textContext: CanvasRenderingContext2D | null | undefined;
  let frame: number | undefined;
  let roleName: Element | undefined;
  let roleButton: HTMLElement | null | undefined;
  let roleAvatar: Element | null | undefined;
  let roleExpandedPadding: number | undefined;
  let roleAvatarWidth = 0;
  let signalWidth = DEFAULT_SIGNAL_WIDTH;
  let chevronWidth = 0;
  let roleLevel: PhoneRoleLevel = "none";
  let roleHiddenAvatar = false;
  let roleHiddenName = false;
  let roleMount: Mounted | undefined;
  let roleShortEl: HTMLSpanElement | undefined;
  const observed = new Set<Element>();

  function textMeasurer() {
    if (textContext === undefined) {
      try { textContext = document.createElement("canvas").getContext("2d"); } catch { textContext = null; }
    }
    return textContext;
  }

  // Canvas widths do not depend on whether the measured element is currently shown.
  function measureTextString(text: string, el: Element) {
    const context = textMeasurer();
    if (!text || !context) return 0;
    const style = getComputedStyle(el);
    context.font = style.font || `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    return context.measureText(text).width;
  }

  function measureText(el: Element) {
    return measureTextString(el.textContent ?? "", el);
  }

  function syncObserved(targets: Set<Element>) {
    for (const node of observed) {
      if (!targets.has(node)) {
        observer.unobserve(node);
        observed.delete(node);
      }
    }
    for (const node of targets) {
      if (!observed.has(node)) {
        observer.observe(node);
        observed.add(node);
      }
    }
  }

  function clearPhoneLayout() {
    const { group } = chip;
    setDataset(group, "mtpPhoneLayout", undefined);
    setDataset(group, "mtpPhoneAvailable", undefined);
    setDataset(group, "mtpPhoneRequired", undefined);
    setDataset(group, "mtpPhoneRole", undefined);
  }

  function setRoleMark(el: Element | null | undefined, name: string, active: boolean, current: boolean) {
    if (!el || active === current) return current;
    if (!api.signal.aborted) {
      if (active) api.dom.mark(el, name);
      else api.dom.unmark(el, name);
    }
    return active;
  }

  function applyRole(level: PhoneRoleLevel, shortText: string, textMaxWidth?: number) {
    const hideAvatar = level !== "none" && level !== "full";
    const useShortEl = level === "short" || level === "short-ellipsis";
    roleHiddenAvatar = setRoleMark(roleAvatar, "role-hidden", hideAvatar, roleHiddenAvatar);
    roleHiddenName = setRoleMark(roleName, "role-hidden", useShortEl, roleHiddenName);
    if (useShortEl && roleButton && mount) {
      if (!roleShortEl) {
        roleShortEl = document.createElement("span");
        roleShortEl.className = "mtp-role-name";
        roleShortEl.setAttribute("aria-hidden", "true");
      }
      if (!roleMount || roleMount.root.parentElement !== roleButton || roleShortEl.parentElement !== roleMount.root) {
        roleMount?.dispose();
        roleMount = mount(roleShortEl, roleButton, "append");
      }
      if (roleShortEl.textContent !== shortText) roleShortEl.textContent = shortText;
      if (roleShortEl.hidden) roleShortEl.hidden = false;
      const nextMax = textMaxWidth !== undefined ? `${roundTenths(Math.max(0, textMaxWidth))}px` : "";
      if (roleShortEl.style.maxWidth !== nextMax) roleShortEl.style.maxWidth = nextMax;
    } else {
      if (roleShortEl) {
        roleShortEl.hidden = true;
        roleShortEl.style.maxWidth = "";
      }
      roleMount?.dispose();
      roleMount = undefined;
    }
    roleLevel = level;
  }

  function resetRole() {
    applyRole(roleName ? "full" : "none", "");
  }

  function refresh() {
    frame = undefined;
    const row = trigger.closest<HTMLElement>("[data-composer-toolbar]");
    const scrollport = trigger.closest<HTMLElement>("[data-toolbar-scroll]");
    if (!trigger.closest("[data-phone]")) {
      clearPhoneLayout();
      resetRole();
      const targets = new Set<Element>();
      if (row) targets.add(row);
      if (scrollport) targets.add(scrollport);
      syncObserved(targets);
      return;
    }
    // Hidden parts measure 0 in layout, so without Canvas the levels could not be chosen
    // independently of the current one. Keep the static stacked layout and leave the role alone.
    if (!textMeasurer()) {
      clearPhoneLayout();
      resetRole();
      return;
    }
    if (!scrollport) return;
    const measured = availableTriggerWidth(trigger, scrollport);
    if (!measured) return;
    if (row) measured.watched.add(row);
    if (roleButton) measured.watched.add(roleButton);
    syncObserved(measured.watched);

    const { group, shortName, badge, signal } = chip;
    const triggerStyle = getComputedStyle(trigger);
    const currentLayout = group.dataset.mtpPhoneLayout;
    if (!signal.hidden && currentLayout !== "stack-no-signal" && currentLayout !== "tier") {
      const liveSignal = signal.getBoundingClientRect().width;
      if (liveSignal > 0) signalWidth = liveSignal;
    }
    const chevron = trigger.querySelector(":scope > [data-cx-ext-model-tier-picker-tail]");
    const liveChevron = chevron?.getBoundingClientRect().width ?? 0;
    if (liveChevron > 0) {
      chevronWidth = liveChevron;
    } else if (!chevron) {
      chevronWidth = 0;
    } else if (!chevronWidth) {
      const fallback = parseFloat(chevron.getAttribute("width") ?? "") || parseFloat(getComputedStyle(chevron).width) || 0;
      if (fallback > 0) chevronWidth = fallback;
    }

    const name = shortName.hidden ? 0 : measureText(shortName);
    const badgeStyle = getComputedStyle(badge);
    const tier = badge.hidden ? 0 : measureText(badge) + horizontalPadding(badgeStyle) + horizontalBorder(badgeStyle);
    const widths: PhoneChipWidths = {
      padding: horizontalPadding(triggerStyle) + horizontalBorder(triggerStyle),
      gap: parseFloat(triggerStyle.columnGap) || 0,
      signal: signal.hidden ? 0 : signalWidth,
      chevron: chevron ? chevronWidth : 0,
      name,
      tier,
    };

    let budget = measured.available;
    let roleWidths: PhoneRoleWidths | undefined;
    let roleBorder = 0;
    let shortText = "";
    if (roleName && roleButton && outOfFlow(roleButton, row)) resetRole();
    else if (roleName && roleButton) {
      const roleStyle = getComputedStyle(roleButton);
      roleBorder = horizontalBorder(roleStyle);
      const currentRoleWidth = roleButton.getBoundingClientRect().width;
      if (roleLevel === "full" || roleLevel === "none") {
        roleExpandedPadding = horizontalPadding(roleStyle);
        const liveAvatar = roleAvatar?.getBoundingClientRect().width ?? 0;
        if (liveAvatar > 0) roleAvatarWidth = liveAvatar;
      }
      // Before the first layout the avatar can measure 0; fall back to its declared width.
      if (!roleAvatarWidth && roleAvatar) roleAvatarWidth = parseFloat(getComputedStyle(roleAvatar).width) || 0;
      const roleGap = parseFloat(roleStyle.columnGap) || 0;
      const roleMax = parseFloat(roleStyle.maxWidth);
      const cap = (px: number) => Number.isFinite(roleMax) ? Math.min(roleMax, px) : px;
      // The host renders the name with white-space: nowrap, which collapses runs of CSS white space
      // (spaces, tabs and line breaks) and trims them at both ends. Ideographic and no-break spaces stay.
      const fullText = (roleName.textContent ?? "").replace(/[ \t\n\r\f]+/g, " ").replace(/^ | $/g, "");
      shortText = shortenRoleName(fullText);
      const minText = minRoleTruncatedText(shortText);
      // Every role width comes from the same text measurement in every state, so the decision for
      // one budget never depends on the level currently shown. Only the truncated prefix rounds up.
      const fullTextW = measureTextString(fullText, roleName);
      const shortTextW = shortText === fullText ? fullTextW : measureTextString(shortText, roleName);
      const minTextW = minText === shortText ? shortTextW : Math.ceil(measureTextString(minText, roleName));
      const fullWidth = cap((roleExpandedPadding ?? horizontalPadding(roleStyle)) + roleBorder +
        roleAvatarWidth + (roleAvatarWidth > 0 ? roleGap : 0) + fullTextW);
      const noAvatarWidth = cap(SYMMETRIC_ROLE_PADDING + roleBorder + fullTextW);
      const shortWidth = cap(SYMMETRIC_ROLE_PADDING + roleBorder + shortTextW);
      const minTruncatedWidth = Math.min(shortWidth, SYMMETRIC_ROLE_PADDING + roleBorder + minTextW);
      roleWidths = {
        full: fullWidth,
        noAvatar: noAvatarWidth,
        short: shortWidth,
        minTruncated: minTruncatedWidth,
        hasShort: shortText !== fullText,
        canTruncate: minText !== shortText,
      };
      budget = measured.available + currentRoleWidth;
    }

    const decision = choosePhoneToolbarLayout(budget, widths, roleWidths);
    if (roleWidths) {
      const textMax = decision.role.level === "short-ellipsis"
        ? Math.max(0, decision.role.width - SYMMETRIC_ROLE_PADDING - roleBorder)
        : undefined;
      applyRole(decision.role.level, shortText, textMax);
    }

    setDataset(group, "mtpPhoneLayout", decision.model.level);
    setDataset(group, "mtpPhoneAvailable", String(roundTenths(Math.max(0, decision.model.available))));
    setDataset(group, "mtpPhoneRequired", String(roundTenths(decision.model.required)));
    setDataset(group, "mtpPhoneRole", roleWidths ? decision.role.level : undefined);
  }

  function schedule() {
    if (frame === undefined) frame = requestAnimationFrame(refresh);
  }

  const observer = new ResizeObserver(schedule);
  const initialTargets = new Set<Element>();
  const initialRow = trigger.closest("[data-composer-toolbar]");
  const initialScroll = trigger.closest("[data-toolbar-scroll]");
  if (initialRow) initialTargets.add(initialRow);
  if (initialScroll) initialTargets.add(initialScroll);
  syncObserved(initialTargets);
  document.fonts?.addEventListener?.("loadingdone", schedule);

  return {
    update(nextRoleName: Element | undefined) {
      const nextButton = nextRoleName?.parentElement instanceof HTMLElement ? nextRoleName.parentElement : null;
      const nextAvatar = nextButton?.querySelector(":scope > [data-role-avatar]") ?? null;
      if (roleName !== nextRoleName || roleButton !== nextButton || roleAvatar !== nextAvatar) {
        applyRole("none", "");
        roleExpandedPadding = undefined;
        roleAvatarWidth = 0;
        roleName = nextRoleName;
        roleButton = nextButton;
        roleAvatar = nextAvatar;
      } else if (roleMount && roleMount.root.parentElement !== roleButton) {
        roleMount.dispose();
        roleMount = undefined;
      }
      schedule();
    },
    dispose() {
      observer.disconnect();
      observed.clear();
      document.fonts?.removeEventListener?.("loadingdone", schedule);
      if (frame !== undefined) cancelAnimationFrame(frame);
      clearPhoneLayout();
      applyRole("none", "");
      roleShortEl?.remove();
    },
  };
}
