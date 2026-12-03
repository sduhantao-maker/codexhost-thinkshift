import { webHarness, pressSliderKeys } from "../../test/host-fixture";
import type { WebApi } from "../../src/adapters/runtime";

interface Scene {
  harness: string;
  model: string;
  role?: string;
  effort: string;
  fast?: boolean;
}
interface Assets { portrait: string; codex: string }
type Activate = (api: WebApi) => () => void;
type Observe = (toolbar: HTMLElement) => () => void;

const icons = {
  plus: "M8 3v10M3 8h10",
  send: "M8 13V3M4 7l4-4 4 4",
  data: "M3 4.5C3 3 5 2 8 2s5 1 5 2.5S11 7 8 7 3 6 3 4.5Zm0 0V11c0 1.5 2 2.5 5 2.5s5-1 5-2.5V4.5M3 8c0 1.5 2 2.5 5 2.5s5-1 5-2.5",
  down: "m4 6 4 4 4-4",
  right: "m6 4 4 4-4 4",
  back: "m10 4-4 4 4 4",
  shield: "m8 1.7 5 2v3.4c0 2.5-1.7 4.5-5 6.7-3.3-2.2-5-4.2-5-6.7V3.7l5-2Zm-2 6 1.3 1.3L10 6.3",
  bolt: "M9.6 1.5 3.5 9h4L6.8 14.5 12.8 7H9L9.6 1.5Z",
  mic: "M6 4a2 2 0 1 1 4 0v4a2 2 0 1 1-4 0V4ZM4 7v1a4 4 0 0 0 8 0V7m-4 5v2m-2 0h4",
  camera: "M2.5 5h3l1-1.5h3L10.5 5h3v7h-11V5Z M10.2 8.5a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0Z",
};
function svg(name: keyof typeof icons, size = 14, classes = "") {
  return `<svg class="${classes}" width="${size}" height="${size}" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
}

const fixture = document.querySelector<HTMLElement>("#role-fixture")!;
let dispose: (() => void) | undefined;
let activeRole: (role: string) => void;
let rebuildRole: (role: string) => void;
let toggleFast: (fast: boolean) => void;
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
async function settled() {
  await document.fonts.ready;
  for (let i = 0; i < 4; i++) await frame();
}

function render(activate: Activate, observe: Observe, scene: Scene, assets: Assets, phone: boolean) {
  dispose?.();
  fixture.toggleAttribute("data-phone", phone);
  fixture.innerHTML = `<div data-conversation-session="fixture:draft" class="shot-column">
    <div class="InputBar_root"><div class="InputBar_cardStack"><div class="InputBar_card" data-composer-card>
      <div class="InputBar_grow"><div class="InputBar_input" contenteditable="true"></div>
        <div class="InputBar_placeholder">发送消息</div></div>
      <div class="InputBar_row" data-composer-toolbar>
        <div class="InputBar_controlScroll" data-toolbar-scroll>
          <div class="InputBar_tools" data-composer-tools>
            <div class="InputBar_addSeat" data-toolbar-fixed="start">
              <button class="InputBar_add" aria-label="添加">${svg("plus")}</button>
            </div>
            <div class="InputBar_modes">
              <button class="Permission_trigger" aria-label="绕过权限">
                <span class="Permission_triggerIcon">${svg("shield")}</span>
                <span class="Permission_triggerLabel">绕过权限</span>${svg("down", 14, "Permission_chevron")}
              </button>
            </div>
          </div>
          <div class="InputBar_trailing">
            <div class="InputBar_standardControls">
              <div data-slot="conversation.input.right">
                <button data-composer-overflow-action class="Voice_icon" aria-label="桌面截图">${svg("camera")}</button>
                <span class="Voice_entry" data-composer-tray="stacked">
                  <button class="Voice_icon" aria-label="语音输入">${svg("mic")}</button>
                </span>
              </div>
              <div data-slot="conversation.input.model">
                <div class="Harness_controls">
                  <button type="button" class="Fast_toggle" aria-label="Fast" aria-pressed="false">${svg("bolt")}</button>
                  <div class="Model_root">
                    <button type="button" class="Model_trigger" aria-haspopup="menu" aria-expanded="false" aria-busy="false">
                      ${svg("data", 16, "Model_triggerIcon")}
                      <span class="Model_triggerLabel"></span><span class="Model_triggerEffort"></span>
                      ${svg("down", 14, "Model_chevron")}
                    </button>
                  </div>
                  <span class="Menu_root">
                    <button type="button" class="Harness_trigger" aria-haspopup="menu" aria-expanded="false" aria-busy="false"></button>
                  </span>
                </div>
              </div>
            </div>
            <div class="InputBar_activity" data-slot="conversation.input.activity"></div>
            <div class="InputBar_submitSeat" data-toolbar-fixed="end">
              <button class="InputBar_primary" aria-label="发送" disabled>${svg("send")}</button>
            </div>
          </div>
        </div>
      </div>
    </div></div></div>
  </div>`;
  const modelButton = fixture.querySelector<HTMLButtonElement>(".Model_trigger")!;
  const harnessButton = fixture.querySelector<HTMLButtonElement>(".Harness_trigger")!;
  const fastButton = fixture.querySelector<HTMLButtonElement>(".Fast_toggle")!;
  const toolbar = fixture.querySelector<HTMLElement>("[data-composer-toolbar]")!;
  let selected = scene.effort;

  function setModelCaption() {
    modelButton.title = scene.model + " · " + selected;
    modelButton.setAttribute("aria-label", "Select model, current " + scene.model + ", reasoning effort " + selected);
    modelButton.querySelector(".Model_triggerLabel")!.textContent = scene.model;
    modelButton.querySelector(".Model_triggerEffort")!.textContent = selected;
  }
  setModelCaption();
  toggleFast = fast => { fastButton.hidden = !fast; };
  toggleFast(!!scene.fast);
  function mountRoleButton(target: HTMLButtonElement, role: string) {
    target.classList.add("Harness_roleTrigger");
    target.innerHTML = `<span data-role-avatar aria-hidden="true" class="Avatar_avatar" style="width:24px;height:24px;--role-avatar-ring:#7b9cc5"><img src="${assets.portrait}" alt="" width="24" height="24" draggable="false" loading="lazy" decoding="async"></span><span class="Harness_roleTriggerName"></span>`;
    activeRole = next => {
      target.title = next + " · " + scene.harness;
      target.setAttribute("aria-label", `Select Role or Harness, current Role ${next} (${scene.harness})`);
      target.querySelector(".Harness_roleTriggerName")!.textContent = next;
    };
    activeRole(role);
  }
  if (scene.role) {
    mountRoleButton(harnessButton, scene.role);
    rebuildRole = next => {
      const current = fixture.querySelector<HTMLButtonElement>(".Harness_trigger")!;
      const fresh = document.createElement("button");
      fresh.type = "button";
      fresh.className = "Harness_trigger";
      fresh.setAttribute("aria-haspopup", "menu");
      fresh.setAttribute("aria-expanded", "false");
      fresh.setAttribute("aria-busy", "false");
      mountRoleButton(fresh, next);
      current.replaceWith(fresh);
    };
  } else {
    harnessButton.title = scene.harness;
    harnessButton.setAttribute("aria-label", "Select Harness, current " + scene.harness);
    harnessButton.innerHTML = `<img class="Harness_icon" src="/harness-icons/codex" srcset="${assets.codex} 1x" alt="" width="16" height="16">`;
    rebuildRole = () => {};
  }

  const portalId = "fixture-menu";
  let portal: HTMLDivElement | undefined;
  const place = () => {
    if (!portal) return;
    const anchor = modelButton.getBoundingClientRect();
    const margin = 12;
    const gap = 8;
    const width = portal.offsetWidth;
    const height = Math.min(portal.offsetHeight, Math.max(0, anchor.top - gap - margin));
    const x = Math.min(Math.max(anchor.right - width, margin), innerWidth - width - margin);
    const y = Math.max(margin, anchor.top - gap - height);
    const left = x - gap - margin, right = innerWidth - margin - x - width - gap;
    const replace = innerWidth <= 640 || Math.max(left, right) < 264;
    const onRight = !replace && right > left;
    if (portal.classList.contains("Model_modelOpen")) {
      portal.classList.toggle("Model_modelReplace", replace);
      portal.classList.toggle("Model_modelRight", onRight);
    }
    Object.assign(portal.style, { left: x + "px", top: y + "px" });
    portal.style.setProperty("--ch-model-panel-max-width", (replace ? width : onRight ? right : left) + "px");
    portal.style.setProperty("--ch-model-menu-max-height", Math.max(0, y + height - margin) + "px");
  };
  function close() {
    portal?.remove();
    portal = undefined;
    modelButton.setAttribute("aria-expanded", "false");
    modelButton.removeAttribute("aria-controls");
  }
  function open() {
    if (portal) { close(); return; }
    modelButton.setAttribute("aria-expanded", "true");
    modelButton.setAttribute("aria-controls", portalId);
    portal = document.createElement("div");
    portal.id = portalId;
    portal.className = "Model_menu";
    portal.setAttribute("aria-label", "Model and reasoning effort");
    portal.setAttribute("aria-busy", "false");
    portal.innerHTML = `<div class="Surface_surface Model_panel Model_thinkingPanel" role="menu"
      aria-label="Thinking" data-menu-material="translucent">
      <div class="Surface_material" aria-hidden="true"></div>
      <div class="Model_panelHeader">Thinking</div><div class="Model_thinkingOptions"></div>
      <div class="Model_modelCellWrap"><button class="Model_cell" role="menuitem" aria-expanded="false">
        <span class="Model_cellValue"></span>${svg("right", 12, "Model_cellChevron")}
      </button></div>
    </div>`;
    const rootPanel = portal.firstElementChild!;
    const options = rootPanel.querySelector(".Model_thinkingOptions")!;
    const opener = rootPanel.querySelector("button")!;
    opener.firstElementChild!.textContent = scene.model;
    for (const item of ["Low", "Medium", "High", "Extra High", "Max", "Ultra"]) {
      const row = document.createElement("button");
      row.className = "Model_option";
      row.setAttribute("role", "menuitemradio");
      row.setAttribute("aria-checked", String(item === selected));
      row.innerHTML = `<span class="Model_optionCopy"><span class="Model_modelName">${item}</span></span><span class="Model_check"></span>`;
      row.onclick = () => { selected = item; setModelCaption(); close(); };
      options.append(row);
    }
    opener.onclick = () => {
      if (!portal || portal.querySelector(".Model_modelPanel")) return;
      const group = document.createElement("div");
      group.className = "Surface_surface Model_panel Model_modelPanel";
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "Model");
      group.setAttribute("data-menu-material", "translucent");
      group.innerHTML = `<div class="Surface_material" aria-hidden="true"></div>
        <div class="Model_panelHeader"><button class="Model_backButton" aria-label="Back">${svg("back")}</button><span>Model</span></div>
        <div class="Model_searchRow"><input class="Model_search" role="searchbox" aria-controls="fixture-models" placeholder="Search models"></div>
        <div class="Model_groups" role="menu" id="fixture-models"></div>`;
      const list = group.querySelector("[role=menu]")!;
      for (const name of [scene.model, ...Array.from({ length: 12 }, (_, i) => "Alternative model " + (i + 1))]) {
        const row = document.createElement("div");
        row.className = "Model_modelRow";
        row.setAttribute("role", "none");
        row.innerHTML = '<button class="Model_option Model_modelOption" role="menuitemradio"></button><button class="Model_favorite" role="menuitem" aria-label="Favorite">☆</button>';
        const choice = row.querySelector("button")!;
        choice.textContent = choice.title = name;
        choice.setAttribute("aria-checked", String(name === scene.model));
        list.append(row);
      }
      group.querySelector("button")!.onclick = () => {
        group.remove();
        opener.setAttribute("aria-expanded", "false");
        opener.removeAttribute("aria-controls");
        portal?.classList.remove("Model_modelOpen", "Model_modelReplace", "Model_modelRight");
        place();
      };
      opener.setAttribute("aria-expanded", "true");
      opener.setAttribute("aria-controls", "fixture-models");
      portal.classList.add("Model_modelOpen");
      portal.prepend(group);
      place();
    };
    document.body.append(portal);
    place();
    opener.focus({ preventScroll: true });
  }
  modelButton.onclick = open;
  window.addEventListener("scroll", place, true);
  window.addEventListener("resize", place);
  const unobserve = observe(toolbar);
  const host = webHarness();
  activate(host.api);
  dispose = () => {
    unobserve();
    close();
    window.removeEventListener("scroll", place, true);
    window.removeEventListener("resize", place);
    host.reclaim();
  };
}

function metrics() {
  const toolbar = fixture.querySelector<HTMLElement>("[data-composer-toolbar]")!;
  const middle = fixture.querySelector<HTMLElement>("[data-toolbar-scroll]")!;
  const trigger = fixture.querySelector<HTMLButtonElement>(".Model_trigger")!;
  const role = fixture.querySelector<HTMLButtonElement>(".Harness_trigger")!;
  const group = trigger.querySelector<HTMLElement>(".mtp-trigger-group");
  const badge = group?.querySelector<HTMLElement>(".mtp-trigger-badge");
  const chevron = trigger.querySelector<SVGElement>(".Model_chevron")!;
  const visible = (item: HTMLElement | null | undefined): item is HTMLElement =>
    !!item && !!item.offsetWidth && getComputedStyle(item).visibility !== "hidden";
  const modelNames = trigger.querySelectorAll<HTMLElement>(".Model_triggerLabel, .mtp-model-name, .mtp-model-name-short");
  const name = Array.from(modelNames).find(visible);
  const measureText = document.createElement("canvas").getContext("2d")!;
  const width = (item: Element) => Math.round(item.getBoundingClientRect().width * 10) / 10;
  function readText(el: HTMLElement | undefined) {
    const full = el?.textContent ?? "";
    const px = el ? width(el) : 0;
    const isClipped = !!el && el.scrollWidth > el.clientWidth;
    let shownText = full;
    if (isClipped && el) {
      measureText.font = getComputedStyle(el).font;
      const chars = Array.from(new Intl.Segmenter().segment(full), part => part.segment);
      const ellipsis = measureText.measureText("…").width <= px ? "…" : "";
      shownText = "";
      for (const char of chars) {
        if (measureText.measureText(shownText + char + ellipsis).width > px) break;
        shownText += char;
      }
      shownText += ellipsis;
    }
    return { full, px, clipped: isClipped, shown: shownText };
  }
  const { full: fullName, px: nameWidth, clipped, shown } = readText(name);
  const roleTextEl = Array.from(role.querySelectorAll<HTMLElement>(".Harness_roleTriggerName, .mtp-role-name")).find(visible);
  const roleRead = readText(roleTextEl);
  const roleAvatarEl = role.querySelector<HTMLElement>("[data-role-avatar]");
  const roleAvatarVisible = visible(roleAvatarEl);
  const signal = trigger.querySelector<HTMLElement>(".mtp-signal");
  const triggerRect = trigger.getBoundingClientRect();
  const triggerStyle = getComputedStyle(trigger);
  const phone = fixture.hasAttribute("data-phone");
  const budget = (size: string | undefined) => {
    const px = parseFloat(size ?? "");
    return Number.isFinite(px) ? Math.round(px * 10) / 10 : undefined;
  };
  const clipMargin = parseFloat(triggerStyle.getPropertyValue("overflow-clip-margin")) || 0;
  const avatar = roleAvatarVisible ? roleAvatarEl.getBoundingClientRect() : undefined;
  const badgeRect = visible(badge) ? badge.getBoundingClientRect() : undefined;
  const bars = Array.from(signal?.querySelectorAll("i") ?? []);
  const signalComplete = visible(signal) && bars.every(bar => {
    const box = bar.getBoundingClientRect();
    return box.width > 0 && (!avatar || box.right <= avatar.left + 0.5) && (triggerStyle.overflowX === "visible" ||
      box.left >= triggerRect.left - clipMargin - 0.5 && box.right <= triggerRect.right + clipMargin + 0.5);
  });
  const card = fixture.querySelector<HTMLElement>("[data-composer-card]")!.getBoundingClientRect();
  const portal = document.querySelector<HTMLElement>("#fixture-menu");
  const panel = portal?.querySelector<HTMLElement>(".Model_modelPanel");
  const inBounds = (element: HTMLElement) => {
    const r = element.getBoundingClientRect();
    return r.left >= 11 && r.right <= innerWidth - 11 && r.top >= 11 && r.bottom <= innerHeight - 11;
  };
  const hasRole = !!roleAvatarEl;
  const roleLevel = !hasRole
    ? "none"
    : phone
      ? group?.dataset.mtpPhoneRole || "full"
      : "full";
  return {
    shown, fullName, nameWidth, clipped,
    width: width(trigger), height: trigger.offsetHeight, toolbarHeight: toolbar.offsetHeight,
    scrollWidth: middle.scrollWidth, middle: middle.clientWidth,
    cameraVisible: visible(fixture.querySelector<HTMLElement>("[data-composer-overflow-action]")),
    roleWidth: width(role), roleVisible: visible(role.querySelector<HTMLElement>(".Harness_roleTriggerName")),
    roleAvatarVisible, roleShown: roleRead.shown, roleClipped: roleRead.clipped, roleLevel,
    roleGap: Math.round((role.getBoundingClientRect().left - triggerRect.right) * 10) / 10,
    roleTitle: role.title, roleAria: role.getAttribute("aria-label"),
    mounted: !!group, signal: visible(signal), signalComplete, badge: visible(badge) ? badge.textContent : "",
    chevron: !!chevron.getBoundingClientRect().width && getComputedStyle(chevron).visibility !== "hidden",
    badgeClipped: visible(badge) && (badge.scrollWidth > badge.clientWidth + 1 ||
      !!badgeRect && (badgeRect.right > triggerRect.right + 1 || badgeRect.left < triggerRect.left - 1)),
    singleLine: !!name && visible(badge) && Math.abs(
      name.getBoundingClientRect().top + name.offsetHeight / 2 - badge.getBoundingClientRect().top - badge.offsetHeight / 2,
    ) <= 1,
    level: phone
      ? group?.dataset.mtpPhoneLayout || (visible(signal) ? "stack" : "native")
      : visible(signal) ? "desktop" : "native",
    available: phone ? budget(group?.dataset.mtpPhoneAvailable) : undefined,
    required: phone ? budget(group?.dataset.mtpPhoneRequired) : undefined,
    clip: { x: 0, y: Math.floor(card.top) - 8, width: innerWidth, height: Math.ceil(card.height) + 16, scale: 1 },
    menu: portal && {
      gap: trigger.getBoundingClientRect().top - portal.getBoundingClientRect().bottom,
      nativeRows: portal.querySelector<HTMLElement>(".Model_thinkingOptions [role=menuitemradio]")?.offsetHeight,
      slider: visible(portal.querySelector<HTMLElement>("[role=slider]")),
      inBounds: inBounds(portal),
      submenu: panel && {
        inBounds: inBounds(panel), bottomDiff: Math.abs(panel.getBoundingClientRect().bottom - portal.getBoundingClientRect().bottom),
        position: getComputedStyle(panel).position,
        marked: panel.hasAttribute("data-cx-ext-model-tier-picker-card"),
      },
    },
  };
}

Object.assign(window, {
  roleFixture: { render, metrics, settled,
    role: (name: string) => activeRole(name),
    rebuildRole: (name: string) => rebuildRole(name),
    fast: (show: boolean) => toggleFast(show),
    camera: (show: boolean) => { fixture.querySelector<HTMLElement>("[data-composer-overflow-action]")!.hidden = !show; },
    phone: (phone: boolean) => fixture.toggleAttribute("data-phone", phone),
    commit: () => pressSliderKeys(document, "Home", "Enter"),
  },
});
