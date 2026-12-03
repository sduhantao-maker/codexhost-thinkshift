import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const readCommand = promisify(execFile);
const tag = "v0.33.0";
const client = "apps/web-ui/packages/client/";
const modelSelection = "ui-model-selection/src/client/";
const conversation = client + "ui-conversation/src/client/skeleton/";
const cssModules = [
  ["InputBar", "ui-conversation/src/client/skeleton/InputBar"],
  ["Model", modelSelection + "ModelSelect"],
  ["Harness", modelSelection + "HarnessSelect"],
  ["Fast", modelSelection + "FastToggle"],
  ["Avatar", "ui-primitives/src/RoleAvatar"],
  ["Menu", "ui-primitives/src/Menu"],
  ["Surface", "ui-primitives/src/MenuSurface"],
  ["Permission", "ui-permission-presets/src/client/PermissionSelect"],
  ["Voice", "ui-codexhost/src/client/VoiceInput"],
];

const shortRole = "总控工程师";
const longRole = "地质光谱数据研究与模型效果评估负责人";
const scenes = [
  { id: "sol", harness: "Codex", fast: true, model: "GPT-6.2-Sol", effort: "Ultra", role: shortRole },
  { id: "astra", harness: "Codex", fast: true, model: "GPT-6.2-Astra", effort: "Ultra", role: shortRole },
  { id: "opus", harness: "Claude Code", model: "claude-opus-5-5", effort: "Extra High", role: shortRole },
  { id: "fable", harness: "Claude Code", model: "Fable 5.2", effort: "High", role: longRole },
  { id: "gemini", harness: "Antigravity CLI", model: "Gemini 4 Neon", effort: "High", role: "前端工程师" },
  { id: "deepseek", harness: "DeepSeek", model: "DeepSeek-V4.1-Flash", effort: "Max", role: "模型分析" },
  { id: "pi", harness: "Pi", model: "openai-codex / gpt-6.2-astra (Fast)", effort: "Ultra", role: "Code Reviewer" },
  { id: "unbound", harness: "Codex", fast: true, model: "GPT-6.2-Sol", effort: "Ultra" },
];
const versions = ["基线", "当前"];
const versionKeys = ["baseline", "current"];
const validLevels = new Set(["stack", "stack-no-chevron", "stack-no-signal", "tier", "signal", "desktop"]);
const roleLevels = {
  none: "无角色",
  full: "原样",
  "no-avatar": "无头像",
  short: "简称",
  "short-ellipsis": "截断简称",
};

function modelLevelLabel(row) {
  if (!row.mounted || row.level === "native") return "宿主原生";
  const sig = row.signal ? "带信号格" : "无信号格";
  const chev = row.chevron ? "带箭头" : "无箭头";
  if (row.level === "signal") return `信号格（${sig}，${chev}）`;
  if (row.level === "tier") return `档位（${sig}，${chev}）`;
  return `叠放（${sig}，${chev}）`;
}

// The upstream styles use CSS Modules. Give each local class the fixture's module prefix.
function scopeCss(css, prefix) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/:global\(([^()]*)\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\.([A-Za-z_][\w-]*)/g,
    (token, global, local) => global ?? (local ? "." + prefix + "_" + local : token));
}
const safeScript = source => source.replace(/<\/script/giu, "<\\/script");
const html = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const asset = (mime, bytes) => "data:image/" + mime + ";base64," + bytes.toString("base64");

function minRolePrefixOk(shown) {
  if (!shown.endsWith("…")) return false;
  const stem = shown.slice(0, -1);
  let score = 0;
  for (const ch of Array.from(stem)) {
    if (/\p{Script=Han}/u.test(ch)) score += 3;
    else if (/[\p{L}\p{N}]/u.test(ch)) score += 2;
  }
  return score >= 6;
}

export async function renderRoleComparison({ send, evaluate, setMedia, errors }, out, args) {
  assert.equal(args.length, 3, "Usage: npm run screenshots -- --roles <codex-host> <baseline build root> <current build root>");
  const [host, baselineRoot, currentRoot] = args.map(arg => path.resolve(arg));
  const target = path.join(out, "roles");
  const cells = path.join(target, "cells");
  await mkdir(cells, { recursive: true });
  const gitShow = async file => (await readCommand("git", ["-C", host, "show", tag + ":" + file], { encoding: "buffer" })).stdout;
  const [hostCss, fixtureCss, observer, portrait, codex, builds] = await Promise.all([
    Promise.all(cssModules.map(async ([prefix, file]) =>
      scopeCss((await gitShow(client + file + ".module.css")).toString(), prefix))).then(sheets => sheets.join("\n")),
    readFile(new URL("./role-fixture.css", import.meta.url), "utf8"),
    gitShow(conversation + "control-row-layout.ts"),
    gitShow("apps/web-ui/apps/web/public/role-avatars/builtin/architect-otter.webp"),
    gitShow("apps/web-ui/apps/web/public/codex.png"),
    Promise.all([baselineRoot, currentRoot].map(root => Promise.all(["web/index.mjs", "web/style.css"]
      .map(file => readFile(path.join(root, file), "utf8"))))),
  ]);
  const assets = { portrait: asset("webp", portrait), codex: asset("png", codex) };
  // Use the host's live toolbar ResizeObserver as well as its styles.
  const bundle = await build({
    stdin: {
      contents: observer.toString() + '\nimport "./role-fixture.ts";\nObject.assign(window.roleFixture, { observe: observeControlRow });',
      resolveDir: path.dirname(fileURLToPath(import.meta.url)), loader: "ts",
    },
    bundle: true, format: "iife", target: "es2022", write: false,
  });
  const pages = await Promise.all(builds.map(async ([entry, css], i) => {
    const filename = path.join(target, "picker-" + versionKeys[i] + ".html");
    await writeFile(filename, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline' data:; img-src data:">
<style>${hostCss}\n${fixtureCss}\n${css}</style></head>
<body><div id="role-fixture"></div><script>${safeScript(bundle.outputFiles[0].text)}</script>
<script type="module">
const url = URL.createObjectURL(new Blob([${safeScript(JSON.stringify(entry))}], { type: "text/javascript" }));
const { activate } = await import(url);
URL.revokeObjectURL(url);
window.showRole = (scene, phone) => window.roleFixture.render(activate, window.roleFixture.observe, scene, ${JSON.stringify(assets)}, phone);
</script></body></html>`);
    return filename;
  }));

  async function openPage(filename, ready) {
    await send("Page.navigate", { url: pathToFileURL(filename).href });
    const deadline = Date.now() + 5_000;
    while (!await evaluate(ready).catch(() => false)) {
      if (errors.length || Date.now() > deadline) throw new Error(errors.join("\n") || "Fixture failed to load");
      await delay(40);
    }
  }
  const metrics = () => evaluate("roleFixture.metrics()");
  const settle = () => evaluate("roleFixture.settled()");
  async function render(scene, phone = true) {
    await evaluate(`showRole(${JSON.stringify(scene)}, ${phone})`);
    await settle();
  }
  const viewport = async (width, phone = true, height = phone ? 850 : 650) => {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
    await send("Emulation.setTouchEmulationEnabled", { enabled: phone, maxTouchPoints: 5 });
  };
  function assertMenuGeometry(report, width) {
    assert.ok(report?.inBounds && Math.abs(report.gap - 8) <= 1, `${width}px menu not anchored: ${JSON.stringify(report)}`);
  }
  async function checkMenu(width, captureMenu = false) {
    await evaluate('document.querySelector(".Model_trigger").click()');
    await settle();
    const root = (await metrics()).menu;
    assertMenuGeometry(root, width);
    assert.ok(root.slider && root.nativeRows === 0, `${width}px should show the slider and conceal native tier rows`);
    if (captureMenu) {
      const clip = await evaluate(`(() => {
        const top = document.querySelector(".Model_menu").getBoundingClientRect().top;
        const card = document.querySelector("[data-composer-card]").getBoundingClientRect();
        return { x: 0, y: Math.floor(top) - 12, width: innerWidth, height: Math.ceil(card.bottom - top) + 24, scale: 1 };
      })()`);
      await capture(path.join(target, "final-phone-393-menu.png"), clip);
    }
    await evaluate('document.querySelector(".Model_cell").click()');
    await settle();
    const nested = (await metrics()).menu;
    assertMenuGeometry(nested, width);
    assert.ok(nested.submenu?.inBounds && nested.submenu.marked && nested.submenu.bottomDiff <= 1,
      `${width}px model panel exceeds its bounds: ${JSON.stringify(nested)}`);
    assert.equal(nested.submenu.position, width <= 640 ? "relative" : "absolute");
    assert.equal(nested.slider, width > 640, "Phone should use the model panel in place of the slider");
    if (width <= 640) await evaluate('document.querySelector(".Model_backButton").click()');
    await settle();
    await evaluate("roleFixture.commit()");
    await settle();
    assert.match(await evaluate('document.querySelector(".Model_trigger").title'), / · Low$/, "Keyboard selection must commit a native row");
    return { width, root, nested };
  }

  async function capture(file, clip) {
    const { data } = await send("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: true });
    await writeFile(file, Buffer.from(data, "base64"));
  }

  const results = [];
  const desktop = [];
  const menus = [];
  const dynamic = [];
  const groups = [[360, "dark"], [393, "dark"], [440, "dark"], [393, "light"]];
  for (let i = 0; i < pages.length; i++) {
    const version = versionKeys[i];
    const isFinal = version === "current";
    await viewport(393);
    await openPage(pages[i], "typeof window.showRole === 'function'");
    for (const [width, theme] of groups) {
      await viewport(width);
      await setMedia("reduce", theme);
      await evaluate(`document.documentElement.dataset.theme = "${theme}"`);
      for (const scene of scenes) {
        await render(scene);
        const report = await metrics();
        const key = `${width}-${theme}-${scene.id}-${version}`;
        assert.equal(report.clip.width, width, key + " viewport mismatch");
        assert.equal(report.middle, width - 151, key + " middle must match the host ruler");
        if (scene.role) {
          assert.equal(report.roleTitle, `${scene.role} · ${scene.harness}`, key + " mutated host role title");
          assert.equal(report.roleAria, `Select Role or Harness, current Role ${scene.role} (${scene.harness})`, key + " mutated host role aria");
        }
        // A baseline build may predate the dynamic phone layout; only the current build must satisfy it.
        if (isFinal) {
          assert.equal(report.mounted, true, key + " should mount ThinkShift");
          assert.ok(validLevels.has(report.level) && Number.isFinite(report.required) && Number.isFinite(report.available),
            key + " has no measured phone layout: " + JSON.stringify(report));
          assert.ok(report.level === "signal" || report.required <= report.available + 0.1,
            key + " selected a level wider than its available space: " + JSON.stringify(report));
          assert.equal(report.chevron, report.level === "stack", key + " chevron does not match the current level");
          assert.ok(report.width >= 15, key + " shrank below clickable 15px minimum: " + JSON.stringify(report));
          assert.ok(report.roleGap >= 5.5, key + " consumed the native gap beside the role button: " + JSON.stringify(report));
          assert.ok(!report.badgeClipped, key + " clips its tier badge");
          assert.ok(!report.clipped || Array.from(report.shown.replace("…", "")).length > 2,
            key + " clips its name to two or fewer characters");
          if (report.level === "stack" && report.fullName) {
            assert.ok(!report.clipped, key + " kept chevron while clipping the model name: " + JSON.stringify(report));
          }
          if (["tier", "signal"].includes(report.level)) {
            assert.ok(report.width <= report.required + 1, key + " keeps space for hidden parts: " + JSON.stringify(report));
          }
          const expectSignal = report.level === "stack" || report.level === "stack-no-chevron" || report.level === "signal";
          assert.equal(report.signal, expectSignal, key + " signal visibility differs from level: " + JSON.stringify(report));
          if (expectSignal) assert.ok(report.signalComplete, key + " clips the signal bars: " + JSON.stringify(report));
          if (scene.role) {
            assert.ok(report.roleLevel in roleLevels && report.roleLevel !== "none", key + " unexpected role level: " + report.roleLevel);
            assert.ok(report.roleShown.length > 0, key + " must keep visible role text");
            assert.equal(report.roleAvatarVisible, report.roleLevel === "full", key + " role avatar visibility mismatch");
            if (report.roleLevel === "short-ellipsis") {
              assert.ok(minRolePrefixOk(report.roleShown), key + " truncated role below minimum prefix: " + report.roleShown);
            }
          } else {
            assert.equal(report.roleLevel, "none", key + " unbound scene should report no role");
          }
        }
        await capture(path.join(cells, key + ".png"), report.clip);
        results.push({ ...report, id: scene.id, version, viewport: width, theme, image: "cells/" + key + ".png" });
      }
    }
    if (isFinal) {
      await setMedia("reduce", "dark");
      await evaluate('document.documentElement.dataset.theme = "dark"');
      for (const width of [1280, 760]) {
        await viewport(width, false);
        await render({ ...scenes[1], role: width === 1280 ? longRole : shortRole }, false);
        const report = await metrics();
        assert.ok(report.singleLine && !report.badgeClipped && report.roleVisible && report.roleAvatarVisible && report.roleLevel === "full",
          `${width}px desktop trigger must stay in one row with native role`);
        const file = `final-desktop-${width}.png`;
        await capture(path.join(target, file), report.clip);
        desktop.push({ ...report, viewport: width, file });
        menus.push(await checkMenu(width));
      }
      await viewport(393);
      await render(scenes[0]);
      menus.push(await checkMenu(393, true));

      await viewport(393);
      await render(scenes[0]);
      async function step(name) {
        await settle();
        const first = await metrics();
        await settle();
        const second = await metrics();
        assert.deepEqual(first, second, `final layout should finish settling at ${name}`);
        dynamic.push({ step: name, ...second });
      }
      await step("short role with Fast");
      await evaluate("roleFixture.fast(false)");
      await step("Fast removed");
      await evaluate(`roleFixture.role(${JSON.stringify(longRole)})`);
      await step("longer role without Fast");
      await evaluate('roleFixture.rebuildRole("代码审查员")');
      await step("rebuilt role button at 393 without Fast");
      await evaluate("roleFixture.fast(true)");
      await step("rebuilt role button at 393 with Fast");
      assert.equal(dynamic.at(-1).roleLevel, "short-ellipsis");
      assert.equal(dynamic.at(-1).roleShown, "代码…");
      await viewport(420);
      await step("rebuilt role button at 420 with Fast");
      assert.equal(dynamic.at(-1).roleLevel, "short");
      assert.equal(dynamic.at(-1).roleShown, "代码审查",
        "Rebuilt 代码审查员 should shorten to 代码审查 at 420px: " + JSON.stringify(dynamic.at(-1)));
      await viewport(360);
      await step("rebuilt role with Fast at 360");
      await evaluate(`roleFixture.role(${JSON.stringify(shortRole)})`);
      await viewport(440, true, 393);
      await step("short role with Fast at 440");
      await evaluate('roleFixture.fast(false); roleFixture.role("策");');
      await step("shortest role without Fast at 440");
      await viewport(500);
      await step("wider phone with shortest role");
      assert.ok(dynamic.at(-1).roleLevel === "full" && dynamic.at(-1).roleAvatarVisible && dynamic.at(-1).level === "stack",
        "Restored space should show the full native role and model stack: " + JSON.stringify(dynamic.at(-1)));
      await viewport(850, false, 393);
      await evaluate("roleFixture.phone(false)");
      await step("rotated to desktop posture");
      assert.ok(dynamic.at(-1).singleLine && dynamic.at(-1).roleLevel === "full" && dynamic.at(-1).roleAvatarVisible,
        "Desktop posture should restore the single-line trigger and native role");
      await evaluate(`roleFixture.phone(true); roleFixture.fast(true); roleFixture.rebuildRole(${JSON.stringify(shortRole)});`);
      await viewport(393);
      await step("restored 393");
      assert.deepEqual(dynamic.at(-1), { ...dynamic[0], step: "restored 393" },
        "final should restore the original measurements after a round trip");
    }
  }
  assert.deepEqual(errors, [], "Browser errors");

  const finalAt = (id, width, theme = "dark") =>
    results.find(row => row.id === id && row.viewport === width && row.version === "current" && row.theme === theme);

  // Verify the key expected cells from the unified 3-step specification.
  assert.equal(finalAt("pi", 440).shown, "6.2 Astra (Fast)");
  assert.equal(finalAt("pi", 440).signal, true);
  assert.equal(finalAt("pi", 440).roleLevel, "short-ellipsis");
  assert.equal(finalAt("sol", 440).roleShown, "总控工程师");
  assert.equal(finalAt("astra", 440).shown, "6.2 Astra");
  assert.equal(finalAt("astra", 440).roleShown, "总控工程师");

  assert.equal(finalAt("sol", 393).shown, "6.2 Sol");
  assert.equal(finalAt("sol", 393).signal, true);
  assert.equal(finalAt("sol", 393).roleShown, "总控");
  assert.equal(finalAt("opus", 393).level, "stack");
  assert.equal(finalAt("opus", 393).roleShown, "总控");
  assert.equal(finalAt("astra", 393).shown, "6.2 Astra");
  assert.equal(finalAt("astra", 393).signal, false);
  assert.equal(finalAt("astra", 393).roleShown, "总控");
  assert.equal(finalAt("pi", 393).shown, "6.2 Astra (Fast)");
  assert.equal(finalAt("pi", 393).signal, false);
  assert.equal(finalAt("pi", 393).roleLevel, "short-ellipsis");

  assert.equal(finalAt("opus", 360).shown, "Opus 5.5");
  assert.equal(finalAt("opus", 360).badge, "Extra High");
  assert.equal(finalAt("opus", 360).signal, false);
  assert.equal(finalAt("opus", 360).roleShown, "总控");
  assert.equal(finalAt("fable", 360).shown, "Fable 5.2");
  assert.equal(finalAt("fable", 360).signal, false);
  assert.equal(finalAt("fable", 360).roleLevel, "short-ellipsis");
  assert.equal(finalAt("deepseek", 360).shown, "V4.1 Flash");
  assert.equal(finalAt("deepseek", 360).signal, false);
  assert.equal(finalAt("deepseek", 360).roleLevel, "short-ellipsis");
  assert.equal(finalAt("sol", 360).level, "signal");
  assert.equal(finalAt("sol", 360).roleShown, "总控");
  assert.equal(finalAt("astra", 360).level, "signal");
  assert.equal(finalAt("astra", 360).roleShown, "总控");
  assert.equal(finalAt("gemini", 360).shown, "4 Neon");
  assert.equal(finalAt("gemini", 360).signal, true);
  assert.equal(finalAt("gemini", 360).roleShown, "前端");

  await writeFile(path.join(target, "measurements.json"), JSON.stringify({ results, desktop, menus, dynamic }, null, 2) + "\n");

  for (const [width, theme] of groups) {
    const section = results.filter(row => row.viewport === width && row.theme === theme);
    const rows = scenes.map(scene => `<article><h2>${html([scene.harness, scene.fast ? "闪电" : "", scene.model, scene.effort].filter(Boolean).join(" · "))} <small>${html(scene.role ?? "无角色")}</small></h2><div class="row">
${section.filter(row => row.id === scene.id).map(row => {
      const roleLine = !row.roleShown || row.roleLevel === "none"
        ? "无角色"
        : `角色「${html(row.roleShown)}」${row.roleLevel ? " · " + html(roleLevels[row.roleLevel] ?? row.roleLevel) : ""}`;
      return `<figure><img src="${row.image}" width="${width}" height="${row.clip.height}" alt="">
<figcaption>${html(row.shown || (row.clipped ? "无完整字符" : "名称收起"))} · 可见宽 ${row.nameWidth}px · ${row.clipped ? "截断" : row.fullName ? "完整" : "不显示"}<br>
模型按钮 ${row.width} × ${row.height}px · ${html(modelLevelLabel(row))}${row.scrollWidth > row.middle ? ` · 中段溢出 ${row.scrollWidth - row.middle}px` : ""}<br>
${Number.isFinite(row.required) && Number.isFinite(row.available) ? `此级需 ${row.required}px · 可用 ${row.available}px` : "无动态宽度阈值"}<br>
${roleLine}</figcaption></figure>`;
    }).join("\n")}
</div></article>`).join("\n");
    const stem = `final-${width}-${theme}`;
    const filename = path.join(target, stem + ".html");
    await writeFile(filename, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;font:14px/1.5 system-ui,sans-serif;color:#ececf0;background:#19191e}
.sheet{width:max-content;padding:28px 28px 22px} h1{font-size:25px;margin:0} p{color:#a5a5b2;margin:4px 0 18px}
.row{display:grid;grid-template-columns:repeat(2,${width}px);gap:12px} .heads{font-size:15px;font-weight:650}
.heads div{padding:8px 10px;background:#303038;border-radius:7px} article{margin-top:12px}
h2{font-size:14px;font-weight:650;margin:0 0 4px} small{font-size:12px;color:#adafbd;margin-left:7px;font-weight:500}
figure{background:#26262e;margin:0;border-radius:8px;overflow:hidden} img{display:block} figcaption{padding:6px 10px 7px;color:#d4d4dd;font-variant-numeric:tabular-nums}
</style></head><body><main class="sheet">
<h1>手机角色按钮适配 · 对照 · ${width}px${width === 440 ? "（约等于用户手机）" : ""} · ${theme === "dark" ? "深色" : "浅色"}</h1>
<p>codexhost 0.33.0 输入框夹具 · Web 构建入口与样式 · 模型按钮尺寸以 CSS 像素计</p>
<div class="row heads">${versions.map(version => `<div>${version}</div>`).join("")}</div>
${rows}</main></body></html>`);
    await viewport(2 * width + 68, false, 1800);
    await openPage(filename, 'document.readyState === "complete" && !!document.querySelector(".sheet")');
    const clip = await evaluate(`(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, image => image.decode()));
      const { width, height } = document.querySelector(".sheet").getBoundingClientRect();
      return { x: 0, y: 0, width, height, scale: 1 };
    })()`);
    await capture(path.join(target, stem + ".png"), clip);
  }
  console.log(`${results.length} mobile cells, ${desktop.length} desktop screenshots, ${menus.length} menu and ${dynamic.length} live-layout checks: ${path.relative(process.cwd(), target)}`);
}
