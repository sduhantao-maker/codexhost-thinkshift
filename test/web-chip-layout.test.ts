import { afterEach, describe, expect, it, vi } from "vitest";
import { createTriggerBadge } from "../src/core/trigger-badge";
import {
  choosePhoneToolbarLayout,
  minRoleTruncatedText,
  shortenRoleName,
  type PhoneChipWidths,
  type PhoneRoleWidths,
} from "../src/adapters/web-chip-layout";
import { trackWebChipSize } from "../src/adapters/web-chip-size";
import { webDom } from "../src/adapters/runtime";
import { webHarness } from "./host-fixture";

const astra: PhoneChipWidths = { padding: 0, gap: 4, signal: 15, chevron: 14, name: 52.7, tier: 29.5 };
const pi: PhoneChipWidths = { padding: 0, gap: 4, signal: 15, chevron: 14, name: 90.2, tier: 29.5 };
const masterRole: PhoneRoleWidths = {
  full: 100, noAvatar: 72, short: 36, minTruncated: 36, hasShort: true, canTruncate: false,
};
const reviewerRole: PhoneRoleWidths = {
  full: 100, noAvatar: 72, short: 60, minTruncated: 47, hasShort: true, canTruncate: true,
};
const latinRole: PhoneRoleWidths = {
  full: 126, noAvatar: 98, short: 98, minTruncated: 46, hasShort: false, canTruncate: true,
};

describe("role short name and minimum truncation", () => {
  it("strips full title suffixes first and falls back to trailing 员/师 when >= 2 chars remain", () => {
    expect(shortenRoleName("代码审查员")).toBe("代码审查");
    expect(shortenRoleName("数据分析师")).toBe("数据分析");
    expect(shortenRoleName("总控工程师")).toBe("总控");
    expect(shortenRoleName("前端设计师")).toBe("前端");
    expect(shortenRoleName("地质光谱数据研究与模型效果评估负责人")).toBe("地质光谱数据研究与模型效果评估");
    expect(shortenRoleName("插件开发者")).toBe("插件");
    expect(shortenRoleName("安全专家")).toBe("安全");
    expect(shortenRoleName("写作助手")).toBe("写作");
    expect(shortenRoleName("财务顾问")).toBe("财务");
    expect(shortenRoleName("产品经理")).toBe("产品");
    expect(shortenRoleName("研发主管")).toBe("研发");
    expect(shortenRoleName("算法研究员")).toBe("算法研究");
    expect(shortenRoleName("系统架构师")).toBe("系统架构");
    // Must retain at least two characters; full-suffix matches do not fall through to 师/员.
    expect(shortenRoleName("总工程师")).toBe("总工程师");
    expect(shortenRoleName("工程师")).toBe("工程师");
    expect(shortenRoleName("设计师")).toBe("设计师");
    expect(shortenRoleName("画师")).toBe("画师");
    expect(shortenRoleName("会员")).toBe("会员");
    expect(shortenRoleName("模型分析")).toBe("模型分析");
    expect(shortenRoleName("Code Reviewer")).toBe("Code Reviewer");
  });

  it("keeps at least two Han characters or three Latin letters before the ellipsis", () => {
    expect(minRoleTruncatedText("总控")).toBe("总控");
    expect(minRoleTruncatedText("代码审查")).toBe("代码…");
    expect(minRoleTruncatedText("模型分析")).toBe("模型…");
    expect(minRoleTruncatedText("地质光谱数据研究与模型效果评估")).toBe("地质…");
    expect(minRoleTruncatedText("Code Reviewer")).toBe("Cod…");
    expect(minRoleTruncatedText("AI Ops")).toBe("AI O…");
    expect(minRoleTruncatedText("Dev")).toBe("Dev");
    expect(minRoleTruncatedText("QA")).toBe("QA");
  });
});

describe("unified 3-step phone toolbar allocation", () => {
  it("drops the signal only when needed to preserve the full model name", () => {
    // Full Astra + signal = 71.7; with masterRole min (36), needs 107.7 to keep signal.
    const withSignal = choosePhoneToolbarLayout(108, astra, masterRole);
    expect(withSignal.model).toMatchObject({ level: "stack-no-chevron", showSignal: true, showChevron: false });
    expect(withSignal.role).toEqual({ level: "short", width: 36 });

    // Below 107.7 (e.g. 98 at 393px): drop signal to keep full "6.2 Astra" (52.7) + "总控" (36).
    const droppedSignal = choosePhoneToolbarLayout(98, astra, masterRole);
    expect(droppedSignal.model).toMatchObject({ level: "stack-no-signal", required: 52.7, showSignal: false, showChevron: false });
    expect(droppedSignal.role).toEqual({ level: "short", width: 36 });

    // Below full name without signal (52.7 + 36 = 88.7): clipped name (min 48) without signal.
    const clippedName = choosePhoneToolbarLayout(86, astra, masterRole);
    expect(clippedName.model).toMatchObject({ level: "stack-no-signal", required: 48, showSignal: false, showChevron: false });
    expect(clippedName.role).toEqual({ level: "short", width: 36 });

    // Below clipped name (48 + 36 = 84): tier badge only without signal (29.5 + 36 = 65.5).
    const tierOnly = choosePhoneToolbarLayout(70, astra, masterRole);
    expect(tierOnly.model).toMatchObject({ level: "tier", required: 29.5, showSignal: false, showChevron: false });
    expect(tierOnly.role).toEqual({ level: "short", width: 36 });

    // Below tier badge (65.5, e.g. 65 at 360px): keep clickable 15px signal + "总控" (36).
    const signalFloor = choosePhoneToolbarLayout(65, astra, masterRole);
    expect(signalFloor.model).toMatchObject({ level: "signal", required: 15, showSignal: true, showChevron: false });
    expect(signalFloor.role).toEqual({ level: "short", width: 36 });
  });

  it("allocates the role in order (full -> no-avatar -> short -> short-ellipsis) within budget minus model core", () => {
    // Astra core (full + signal) = 71.7.
    expect(choosePhoneToolbarLayout(172, astra, reviewerRole).role).toEqual({ level: "full", width: 100 });
    expect(choosePhoneToolbarLayout(171, astra, reviewerRole).role).toEqual({ level: "no-avatar", width: 72 });
    expect(choosePhoneToolbarLayout(144, astra, reviewerRole).role).toEqual({ level: "no-avatar", width: 72 });
    expect(choosePhoneToolbarLayout(143, astra, reviewerRole).role).toEqual({ level: "short", width: 60 });
    expect(choosePhoneToolbarLayout(132, astra, reviewerRole).role).toEqual({ level: "short", width: 60 });
    expect(choosePhoneToolbarLayout(131, astra, reviewerRole).role).toEqual({ level: "short-ellipsis", width: 59.3 });
    expect(choosePhoneToolbarLayout(119, astra, reviewerRole).role).toEqual({ level: "short-ellipsis", width: 47.3 });
  });

  it("handles Pi + Latin role at 440px, 393px, and 360px budgets", () => {
    // 440px (budget 187): full Pi + signal (109.2) + truncated "Code Rev…" (77.8).
    const at440 = choosePhoneToolbarLayout(187, pi, latinRole);
    expect(at440.model).toMatchObject({ level: "stack-no-chevron", showSignal: true, showChevron: false });
    expect(at440.role.level).toBe("short-ellipsis");
    expect(at440.role.width).toBeCloseTo(77.8, 1);

    // 393px (budget 140): full Pi without signal (90.2) + truncated "Cod…" (49.8).
    const at393 = choosePhoneToolbarLayout(140, pi, latinRole);
    expect(at393.model).toMatchObject({ level: "stack-no-signal", required: 90.2, showSignal: false, showChevron: false });
    expect(at393.role.level).toBe("short-ellipsis");
    expect(at393.role.width).toBeCloseTo(49.8, 1);

    // 360px (budget 107): clipped Pi without signal (61px available) + min "Cod…" (46).
    const at360 = choosePhoneToolbarLayout(107, pi, latinRole);
    expect(at360.model).toMatchObject({ level: "stack-no-signal", required: 48, available: 61, showSignal: false, showChevron: false });
    expect(at360.role).toEqual({ level: "short-ellipsis", width: 46 });
  });

  it("adds the chevron last only when leftover width fits it after model core and role", () => {
    // Astra core (71.7) + full masterRole (100) = 171.7; chevron needs +18 -> 189.7.
    const noChev = choosePhoneToolbarLayout(189, astra, masterRole);
    expect(noChev.model).toMatchObject({ level: "stack-no-chevron", showSignal: true, showChevron: false });
    expect(noChev.role).toEqual({ level: "full", width: 100 });

    const withChev = choosePhoneToolbarLayout(190, astra, masterRole);
    expect(withChev.model).toMatchObject({ level: "stack", required: 89.7, showSignal: true, showChevron: true });
    expect(withChev.role).toEqual({ level: "full", width: 100 });

    // Opus at 393px (budget 140): core (75) + short role (36) = 111, leftover 29 >= 18 -> adds chevron.
    const opus: PhoneChipWidths = { padding: 0, gap: 4, signal: 15, chevron: 14, name: 52.7, tier: 56 };
    const opus393 = choosePhoneToolbarLayout(140, opus, masterRole);
    expect(opus393.model).toMatchObject({ level: "stack", required: 93, showSignal: true, showChevron: true });
    expect(opus393.role).toEqual({ level: "short", width: 36 });
  });

  it("gives the entire budget to the model when there is no role", () => {
    const sol: PhoneChipWidths = { padding: 0, gap: 4, signal: 15, chevron: 14, name: 40.3, tier: 29.5 };
    // 440px unbound (budget 105): full + signal + chevron (77.3).
    expect(choosePhoneToolbarLayout(105, sol)).toMatchObject({
      model: { level: "stack", showSignal: true, showChevron: true, available: 105 },
      role: { level: "none", width: 0 },
    });
    // 393px unbound (budget 58 < 59.3): drops signal to keep full "6.2 Sol" (40.3).
    expect(choosePhoneToolbarLayout(58, sol)).toMatchObject({
      model: { level: "stack-no-signal", showSignal: false, showChevron: false, available: 58 },
      role: { level: "none", width: 0 },
    });
    // 360px unbound (budget 25 < 29.5): keeps 15px signal.
    expect(choosePhoneToolbarLayout(25, sol)).toMatchObject({
      model: { level: "signal", required: 15, showSignal: true, showChevron: false, available: 25 },
      role: { level: "none", width: 0 },
    });
  });

  it("returns the exact same layout for a given budget from any starting state", () => {
    const budgets = [220, 190, 172, 145, 132, 120, 108, 98, 86, 70, 65, 20, -10];
    for (const target of budgets) {
      const expected = choosePhoneToolbarLayout(target, astra, reviewerRole);
      for (const start of budgets) {
        choosePhoneToolbarLayout(start, astra, reviewerRole);
        expect(choosePhoneToolbarLayout(target, astra, reviewerRole)).toEqual(expected);
      }
    }
  });
});

describe("trackWebChipSize role measurement invariance", () => {
  const originalResizeObserver = globalThis.ResizeObserver;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancelRaf = globalThis.cancelAnimationFrame;

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    globalThis.ResizeObserver = originalResizeObserver;
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancelRaf;
  });

  function setupPhoneToolbar(options: {
    canvasRoleWidth: number;
    domFullRoleWidth: number;
    domNoAvatarRoleWidth: number;
    avatarLayoutWidth?: number;
    roleText?: string;
    noCanvas?: boolean;
    roleSeatOutOfFlow?: boolean;
  }) {
    const {
      canvasRoleWidth,
      domFullRoleWidth,
      domNoAvatarRoleWidth,
      avatarLayoutWidth = 24,
      roleText = "Code Reviewer",
      noCanvas = false,
      roleSeatOutOfFlow = false,
    } = options;
    const measured: string[] = [];
    let pendingFrame: FrameRequestCallback | undefined;
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    globalThis.requestAnimationFrame = cb => { pendingFrame = cb; return 1; };
    globalThis.cancelAnimationFrame = () => { pendingFrame = undefined; };

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(noCanvas ? null : {
      font: "",
      measureText(text: string) {
        measured.push(text);
        if (text === "Opus 5.5") return { width: 53 };
        if (text === "High") return { width: 22 };
        if (text === roleText.trim()) return { width: canvasRoleWidth };
        if (text === "Cod…") return { width: 34 };
        return { width: text.length * 8 };
      },
    } as unknown as CanvasRenderingContext2D);

    const rect = (width: number) => ({
      x: 0, y: 0, top: 0, left: 0, right: width, bottom: 28, width, height: 28, toJSON() {},
    });

    const root = document.createElement("div");
    root.setAttribute("data-phone", "");
    root.innerHTML = `<div data-composer-toolbar>
      <div data-toolbar-scroll style="display:flex; column-gap:4px">
        <div class="controls" style="display:inline-flex; column-gap:6px">
          <div class="model-root">
            <button type="button" class="model-trigger" style="display:flex; column-gap:4px; padding:0">
              <svg width="14" data-cx-ext-model-tier-picker-tail></svg>
            </button>
          </div>
          <span class="menu-root">
            <button type="button" class="role-trigger" style="display:inline-flex; column-gap:6px; padding:0 8px 0 2px; max-width:168px">
              <span data-role-avatar style="width:24px; height:24px"></span>
              <span class="role-name" style="font:500 12px/16px system-ui"></span>
            </button>
          </span>
        </div>
      </div>
    </div>`;
    document.body.append(root);

    const scrollport = root.querySelector<HTMLElement>("[data-toolbar-scroll]")!;
    const trigger = root.querySelector<HTMLButtonElement>(".model-trigger")!;
    const menuRoot = root.querySelector<HTMLElement>(".menu-root")!;
    const roleButton = root.querySelector<HTMLButtonElement>(".role-trigger")!;
    const roleAvatar = root.querySelector<HTMLElement>("[data-role-avatar]")!;
    const roleName = root.querySelector<HTMLElement>(".role-name")!;
    roleName.textContent = roleText;
    // CodexHost 0.52 pins the Harness seat at the end of the phone toolbar and hides the role name.
    if (roleSeatOutOfFlow) menuRoot.style.position = "absolute";

    const harness = webHarness();
    const dom = webDom(harness.api);
    const chip = createTriggerBadge({
      stops: [{ id: "high", nativeLabel: "High" }],
      currentId: "high",
      currentIndex: 0,
      extreme: false,
    });
    chip.setModelName("claude-opus-5-5");
    chip.badge.style.paddingLeft = "3px";
    chip.badge.style.paddingRight = "3px";
    dom.mount(chip.signal, trigger, "prepend");
    dom.mount(chip.group, trigger, "append");

    let currentBudget = 200;
    Object.defineProperty(scrollport, "clientWidth", {
      configurable: true,
      get: () => currentBudget + 6,
    });
    const currentRoleWidth = () =>
      roleAvatar.hasAttribute("data-cx-ext-model-tier-picker-role-hidden")
        ? domNoAvatarRoleWidth
        : domFullRoleWidth;
    // Simulate CSS padding-inline: 6px when role-hidden is active on avatar.
    const originalMark = harness.api.dom.mark;
    const originalUnmark = harness.api.dom.unmark;
    harness.api.dom.mark = (el, name) => {
      originalMark(el, name);
      if (el === roleAvatar && name === "role-hidden") roleButton.style.padding = "0 6px";
    };
    harness.api.dom.unmark = (el, name) => {
      originalUnmark(el, name);
      if (el === roleAvatar && name === "role-hidden") roleButton.style.padding = "0 8px 0 2px";
    };

    chip.signal.getBoundingClientRect = () => rect(15);
    trigger.querySelector("[data-cx-ext-model-tier-picker-tail]")!.getBoundingClientRect = () => rect(14);
    roleAvatar.getBoundingClientRect = () => rect(avatarLayoutWidth);
    roleButton.getBoundingClientRect = () => rect(currentRoleWidth());
    menuRoot.getBoundingClientRect = () => rect(currentRoleWidth());

    const tracker = trackWebChipSize(trigger, chip, harness.api, dom.mount)!;
    const runAt = (budget: number) => {
      currentBudget = budget;
      tracker.update(roleName);
      pendingFrame?.(0);
      return {
        modelLevel: chip.group.dataset.mtpPhoneLayout,
        roleLevel: chip.group.dataset.mtpPhoneRole,
      };
    };
    const hidden = "data-cx-ext-model-tier-picker-role-hidden";
    return {
      runAt,
      measured,
      roleTouched: () => roleAvatar.hasAttribute(hidden) || roleName.hasAttribute(hidden) || !!roleButton.querySelector(".mtp-role-name:not([hidden])"),
      dispose() { tracker.dispose(); harness.reclaim(); },
    };
  }

  it("does not oscillate when DOM role width is wider than Canvas width", () => {
    // Model core (Opus 5.5 + signal) = 15 + 4 + 53 = 72.
    // Canvas formula fullWidth = 10 + 24 + 6 + 86.15 = 126.15; DOM full width = 128.
    // At budget 199.5, roleAvail = 127.5 sits between Canvas (126.15) and DOM (128).
    const fromFull = setupPhoneToolbar({ canvasRoleWidth: 86.15, domFullRoleWidth: 128, domNoAvatarRoleWidth: 99 });
    const first = fromFull.runAt(199.5);
    const second = fromFull.runAt(199.5);
    const third = fromFull.runAt(199.5);
    expect(second).toEqual(first);
    expect(third).toEqual(first);

    // Starting from no-avatar (compressed first) and returning to the exact same budget yields the same level.
    const fromNoAvatar = setupPhoneToolbar({ canvasRoleWidth: 86.15, domFullRoleWidth: 128, domNoAvatarRoleWidth: 99 });
    expect(fromNoAvatar.runAt(175).roleLevel).toBe("no-avatar");
    expect(fromNoAvatar.runAt(199.5)).toEqual(first);
    fromFull.dispose();
    fromNoAvatar.dispose();
  });

  it("picks the same role level from full and no-avatar when DOM role width is narrower than Canvas width", () => {
    // Canvas formula fullWidth = 126.15; DOM full width = 125.
    // At budget 198, roleAvail = 126 sits between DOM (125) and Canvas (126.15).
    const fromFull = setupPhoneToolbar({ canvasRoleWidth: 86.15, domFullRoleWidth: 125, domNoAvatarRoleWidth: 99 });
    const resultFromFull = fromFull.runAt(198);
    expect(fromFull.runAt(198)).toEqual(resultFromFull);

    const fromNoAvatar = setupPhoneToolbar({ canvasRoleWidth: 86.15, domFullRoleWidth: 125, domNoAvatarRoleWidth: 99 });
    expect(fromNoAvatar.runAt(175).roleLevel).toBe("no-avatar");
    const resultFromNoAvatar = fromNoAvatar.runAt(198);
    expect(resultFromNoAvatar).toEqual(resultFromFull);
    expect(resultFromFull.roleLevel).toBe("no-avatar");
    fromFull.dispose();
    fromNoAvatar.dispose();
  });

  it("reads the CSS avatar width on the first frame even when layout width is still 0", () => {
    // Avatar layout width is 0 on frame 1, CSS width is 24px -> fullWidth = 10 + 24 + 6 + 86.15 = 126.15.
    // At budget 185 (roleAvail = 113 < 126.15, >= 98.15), role must step down to no-avatar instead of assuming avatar=0 (96.15px).
    const firstFrame = setupPhoneToolbar({
      canvasRoleWidth: 86.15,
      domFullRoleWidth: 127,
      domNoAvatarRoleWidth: 99,
      avatarLayoutWidth: 0,
    });
    expect(firstFrame.runAt(185).roleLevel).toBe("no-avatar");
    firstFrame.dispose();
  });

  it("leaves the role and the stacked layout alone when Canvas text measurement is unavailable", () => {
    const toolbar = setupPhoneToolbar({ canvasRoleWidth: 86.15, domFullRoleWidth: 128, domNoAvatarRoleWidth: 99, noCanvas: true });
    for (const budget of [128, 128, 175, 128]) {
      expect(toolbar.runAt(budget)).toEqual({ modelLevel: undefined, roleLevel: undefined });
      expect(toolbar.roleTouched()).toBe(false);
    }
    toolbar.dispose();
  });

  it("measures role names with runs of spaces collapsed, as the host renders them", () => {
    const toolbar = setupPhoneToolbar({ canvasRoleWidth: 86.15, domFullRoleWidth: 126.15, domNoAvatarRoleWidth: 98.15, roleText: "Code  Reviewer" });
    toolbar.runAt(240);
    expect(toolbar.measured).toContain("Code Reviewer");
    expect(toolbar.measured).not.toContain("Code  Reviewer");
    toolbar.dispose();
  });

  it("keeps ideographic and no-break spaces that the host does not collapse", () => {
    const toolbar = setupPhoneToolbar({ canvasRoleWidth: 86.15, domFullRoleWidth: 126.15, domNoAvatarRoleWidth: 98.15, roleText: "代码\u3000审查员" });
    toolbar.runAt(240);
    expect(toolbar.measured).toContain("代码\u3000审查员");
    expect(toolbar.measured).toContain("代码\u3000审查");
    expect(toolbar.measured.some(text => text.includes("代码 审查"))).toBe(false);
    toolbar.dispose();
  });

  it("leaves a role seat that the host pins outside the toolbar flow to the host", () => {
    const toolbar = setupPhoneToolbar({ canvasRoleWidth: 86.15, domFullRoleWidth: 44, domNoAvatarRoleWidth: 44, roleSeatOutOfFlow: true });
    for (const budget of [120, 240, 120]) {
      expect(toolbar.runAt(budget).roleLevel).toBeUndefined();
      expect(toolbar.roleTouched()).toBe(false);
    }
    toolbar.dispose();
  });
});
