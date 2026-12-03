// Local screenshot harness. Only this development tool starts a browser.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { writeGallery } from "./gallery.mjs";
import { renderRoleComparison } from "./role-compare.mjs";
import { withWaveMotion } from "../../src/core/liquid.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const out = path.join(root, "dist/screenshots");
await mkdir(out, { recursive: true });
const page = path.join(out, "picker.html");
// For visual parity checks, pass the desktop.css extracted from the reference release ZIP.
const baselineCss = process.env.MTP_BASELINE_CSS ? await readFile(process.env.MTP_BASELINE_CSS, "utf8") : undefined;
const roleArgs = process.argv[2] === "--roles" ? process.argv.slice(3) : undefined;
const [bundle, coreStyle, harnessStyle] = roleArgs ? [] : await Promise.all([
  build({
    absWorkingDir: root, entryPoints: ["scripts/screenshots/harness.ts"], bundle: true,
    format: "iife", platform: "browser", target: "es2022", write: false,
  }),
  readFile(path.join(root, "src/core/styles.css"), "utf8").then(withWaveMotion),
  readFile(path.join(root, "scripts/screenshots/harness.css"), "utf8"),
]);
if (bundle) {
  const script = bundle.outputFiles[0].text.replace(/<\/script/giu, "<\\/script");
  await writeFile(page, `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<title>ThinkShift</title><style id="picker-css">${coreStyle}</style><style>${harnessStyle}</style></head>
<body><div id="app"></div><script>${script}</script></body></html>`);
}

function chromePath() {
  const apps = path.join(path.parse(process.execPath).root, "Applications");
  const candidates = [
    process.env.CHROME,
    ...["Google Chrome", "Chromium"].map(app => path.join(apps, app + ".app", "Contents/MacOS", app)),
    ...(process.env.PATH ?? "").split(path.delimiter).flatMap(dir =>
      ["chromium", "chromium-browser", "google-chrome"].map(name => path.join(dir, name))),
  ];
  const found = candidates.find(candidate => candidate && existsSync(candidate));
  if (!found) throw new Error("Set CHROME to a Chrome or Chromium executable.");
  return found;
}

// --remote-debugging-pipe exchanges NUL-delimited JSON on inherited pipes (no listening port).
function protocol(chrome) {
  const pending = new Map();
  const errors = [];
  let sequence = 0;
  let buffer = "";
  const cancel = error => {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };
  chrome.on("error", cancel);
  chrome.once("exit", code => cancel(new Error(`Chrome exited (${code})`)));
  chrome.stdio[3].on("error", cancel);
  chrome.stdio[4].setEncoding("utf8").on("data", chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf("\0")) !== -1) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      const reply = pending.get(message.id);
      if (reply) {
        pending.delete(message.id);
        if (message.error) reply.reject(new Error(message.error.message));
        else reply.resolve(message.result);
      } else if (message.method === "Runtime.exceptionThrown") {
        const detail = message.params.exceptionDetails;
        errors.push(detail.exception?.description ?? detail.text);
      } else if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
        errors.push(message.params.args.map(value => value.description ?? value.value).join(" "));
      }
    }
  });
  function send(method, params = {}, sessionId) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`No response to ${method}`));
      }, 15_000);
      pending.set(id, {
        resolve: value => { clearTimeout(timer); resolve(value); },
        reject: error => { clearTimeout(timer); reject(error); },
      });
      chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
    });
  }
  return { send, errors };
}

function measure() {
  const fixture = document.querySelector(".fixture");
  if (!fixture) throw new Error("Missing screenshot fixture");
  const box = fixture.getBoundingClientRect();
  if (!box.width || !box.height || fixture.scrollWidth > fixture.clientWidth + 1)
    throw new Error("Empty or overflowing fixture");
  const card = fixture.querySelector("[data-mtp-card]");
  const bounds = card?.getBoundingClientRect() ?? box;
  if (card && (card.scrollWidth > card.clientWidth + 1 || bounds.left < box.left - 1 ||
    bounds.right > box.right + 1 || bounds.top < box.top - 1 || bounds.bottom > box.bottom + 1))
    throw new Error("The model card exceeds its screenshot bounds");
  if (fixture.querySelector(".mtp-ticks, .mtp-tick"))
    throw new Error("Tier choices must not occupy a separate row");
  const track = fixture.querySelector(".mtp-track");
  if (track?.getBoundingClientRect().height) {
    const bottom = track.getBoundingClientRect().bottom;
    const copy = fixture.querySelector(".mtp-description");
    const gap = copy.getBoundingClientRect().height
      ? copy.getBoundingClientRect().top - bottom
      : track.parentElement.getBoundingClientRect().bottom - bottom;
    if (gap < -1 || gap > 8) throw new Error("Unexpected space below the track: " + gap);
  }
  return { x: box.left + scrollX, y: box.top + scrollY, width: box.width, height: box.height, scale: 1 };
}

// Decode Chrome's compositor output. Canvas is only used by this local verifier.
async function decodeScreenshot(png) {
  const image = new Image();
  image.src = "data:image/png;base64," + png;
  await image.decode();
  const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
  ctx.drawImage(image, 0, 0);
  return { width: image.width, height: image.height, rgba: Array.from(ctx.getImageData(0, 0, image.width, image.height).data) };
}

function pixelDifference(first, second, i) {
  const a = first.rgba, b = second.rgba;
  return Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
}

function changedPixels(first, second) {
  assert.equal(first.rgba.length, second.rgba.length);
  let changed = 0;
  for (let i = 0; i < first.rgba.length; i += 4) if (pixelDifference(first, second, i) > 7) changed++;
  return changed;
}

function checkSpectrum(frame, bareTrack, tier) {
  const hues = new Set();
  let visible = 0, colored = 0;
  for (let i = 0; i < frame.rgba.length; i += 4) {
    if (pixelDifference(frame, bareTrack, i) < 15) continue;
    visible++;
    const r = frame.rgba[i], g = frame.rgba[i + 1], b = frame.rgba[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 25) {
      colored++;
      hues.add(Math.max(r, g, b) === r ? "red" : g >= b ? "green" : "blue");
    }
  }
  assert.ok(visible > 30 && colored > visible * .12 && hues.size >= 2,
    tier + " must expose multicolored dots outside the grip (" + colored + "/" + visible + " pixels, " + hues.size + " hues)");
}

const binary = chromePath();
const work = await mkdtemp(path.join(root, "dist/chrome-"));
const temp = path.join(work, "tmp");
await mkdir(temp);
const chrome = spawn(binary, [
  "--headless=new", "--remote-debugging-pipe", "--disable-breakpad", "--disable-crash-reporter",
  "--disable-background-networking", "--disable-component-update", "--disable-default-apps",
  "--disable-extensions", "--disable-sync", "--no-first-run", "--no-default-browser-check",
  "--use-mock-keychain", "--password-store=basic", "--hide-scrollbars", "--force-color-profile=srgb",
  `--user-data-dir=${path.join(work, "profile")}`, `--disk-cache-dir=${path.join(work, "cache")}`,
  `--crash-dumps-dir=${path.join(work, "crashes")}`, "about:blank",
], {
  cwd: work,
  env: {
    PATH: process.env.PATH, HOME: work, CFFIXED_USER_HOME: work, TMPDIR: temp, TMP: temp, TEMP: temp,
    XDG_CACHE_HOME: path.join(work, "cache"), XDG_CONFIG_HOME: path.join(work, "config"),
    XDG_DATA_HOME: path.join(work, "data"),
  },
  stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
});
const closed = new Promise(resolve => chrome.once("close", resolve));
const cdp = protocol(chrome);
try {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => cdp.send(method, params, sessionId);
  const evaluate = async expression => {
    const { result, exceptionDetails: err } = await send("Runtime.evaluate", {
      expression, awaitPromise: true, returnByValue: true,
    });
    if (err) throw new Error(err.exception?.description ?? err.text);
    return result.value;
  };
  const setMedia = (motion, scheme = "dark") => send("Emulation.setEmulatedMedia", { features: [
    { name: "prefers-reduced-motion", value: motion }, { name: "prefers-color-scheme", value: scheme },
  ] });
  await send("Page.enable");
  await send("Runtime.enable");
  if (roleArgs) {
    await renderRoleComparison({ send, evaluate, setMedia, errors: cdp.errors }, out, roleArgs);
  } else {
    await renderLegacyScreenshots({ send, evaluate, setMedia });
  }
} finally {
  if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill();
  const forceQuit = setTimeout(() => chrome.kill("SIGKILL"), 5000);
  await closed;
  clearTimeout(forceQuit);
  await rm(work, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
}

async function renderLegacyScreenshots({ send, evaluate, setMedia }) {
  const render = name => evaluate(`(async () => {
    await window.picker.render(${JSON.stringify(name)});
    await document.fonts.ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  })()`);
  await send("Emulation.setDeviceMetricsOverride", { width: 960, height: 1000, deviceScaleFactor: 2, mobile: false });
  await setMedia("reduce");
  await send("Page.navigate", { url: pathToFileURL(page).href });
  const deadline = Date.now() + 10_000;
  while (!await evaluate("Boolean(window.picker?.scenes?.length)")) {
    if (cdp.errors.length || Date.now() > deadline) throw new Error(cdp.errors.join("\n") || "The fixture failed to load");
    await delay(50);
  }
  const scenes = await evaluate("window.picker.scenes");
  assert.equal(new Set(scenes).size, scenes.length, "Duplicate screenshot name");
  async function capture(name) {
    const clip = await evaluate(`(${measure.toString()})()`);
    const { data } = await send("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: true });
    const target = path.join(out, name + ".png");
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, Buffer.from(data, "base64"));
    return { data, clip };
  }
  const setSheet = text => evaluate(`document.getElementById("picker-css").textContent = ${JSON.stringify(text)}; true`);
  // The visible band and the first stop's position changed. Compare the rest of the menu separately.
  const hideTrack = () => evaluate('document.querySelector(".fixture .mtp-track")?.style.setProperty("visibility", "hidden"); true');
  async function differingPixels(a, b) {
    if (a === b) return 0;
    return evaluate(`(async () => {
      const decode = ${decodeScreenshot.toString()};
      const [a, b] = await Promise.all([${JSON.stringify(a)}, ${JSON.stringify(b)}].map(decode));
      if (a.width !== b.width || a.height !== b.height) throw new Error("Different image dimensions");
      let count = 0;
      for (let i = 0; i < a.rgba.length; i += 4) {
        // Consecutive identical Chrome screenshots can differ by one channel level at blurred edges.
        const delta = Math.max(Math.abs(a.rgba[i] - b.rgba[i]), Math.abs(a.rgba[i+1] - b.rgba[i+1]), Math.abs(a.rgba[i+2] - b.rgba[i+2]));
        if (delta > 1) count++;
      }
      return count;
    })()`);
  }
  let matchedScenes = 0;
  const sceneErrors = [];
  for (const scene of scenes) {
    assert.match(scene, /^(?:zh-CN|en)\/[a-z0-9-]+$/u);
    try {
      await setMedia("reduce", scene.includes("light") ? "light" : "dark");
      await render(scene);
      const current = await capture(scene);
      if (baselineCss) {
        await hideTrack();
        const comparable = (await send("Page.captureScreenshot", { format: "png", clip: current.clip, captureBeyondViewport: true })).data;
        await setSheet(baselineCss);
        try {
          await evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))");
          const original = await send("Page.captureScreenshot", { format: "png", clip: current.clip, captureBeyondViewport: true });
          const difference = await differingPixels(original.data, comparable);
          assert.equal(difference, 0, scene + ": reduced-motion pixels differing by more than one RGB level: " + difference);
          matchedScenes++;
        } finally { await setSheet(coreStyle); }
      }
    } catch (error) {
      sceneErrors.push(scene + ": " + error.message.split("\n")[0]);
    }
  }

  if (sceneErrors.length) throw new Error(sceneErrors.join("\n"));

  async function railPointer() {
    const rail = await evaluate(`(() => {
      const rect = document.querySelector(".fixture .mtp-rail").getBoundingClientRect();
      return { left: rect.left, width: rect.width, y: rect.top + rect.height / 2 };
    })()`);
    return (type, fraction) => send("Input.dispatchMouseEvent", {
      type, x: rail.left + rail.width * fraction, y: rail.y, button: type === "mouseMoved" ? "none" : "left",
      buttons: type === "mouseReleased" ? 0 : 1, clickCount: type === "mouseMoved" ? 0 : 1,
    });
  }

  for (const [scene, widths, titles] of [
    ["en/team-7", [255, 440], ["Off", "Minimal", "Low", "Medium", "High", "Extra High", "Max"]],
    ["zh-CN/claude-8", [250, 440], ["Off", "Low", "Medium", "High", "Xhigh", "Max", "Ultracode"]],
  ]) {
    for (const width of widths) {
      await render(scene);
      await evaluate(`(() => {
        document.querySelector(".fixture").style.width = "${width + 32}px";
        document.querySelector("[data-mtp-card]").style.width = "${width}px";
        (${measure.toString()})();
      })()`);
      assert.equal(await evaluate('document.querySelector(".mtp-copy-area").hidden'), false);
      const mouse = await railPointer();
      const committed = () => evaluate('document.querySelector(".fixture .mtp-trigger-badge").textContent');
      const before = await committed();
      const max = titles.length - 1;
      await mouse("mousePressed", 0);
      for (const index of [...titles.keys(), 3]) {
        await mouse("mouseMoved", index / max);
        const state = await evaluate(`(() => {
          const track = document.querySelector('[role="slider"]');
          return { title: document.querySelector(".mtp-tier-badge").textContent,
            now: track.getAttribute("aria-valuenow"), max: track.getAttribute("aria-valuemax"),
            text: track.getAttribute("aria-valuetext") };
        })()`);
        assert.equal(state.title, titles[index], scene + " should preview each stop during the drag");
        assert.equal(state.now, String(index));
        assert.equal(state.max, String(max));
        assert.ok(state.text?.trim(), "The focused slider should announce the previewed tier");
        assert.equal(await committed(), before, "Dragging should not commit the preview");
      }
      await mouse("mouseReleased", 3 / max);
      assert.equal(await committed(), titles[3]);
    }
  }

  async function screenshotPixels(clip) {
    const { data } = await send("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: true });
    return evaluate(`(${decodeScreenshot.toString()})(${JSON.stringify(data)})`);
  }
  // Sample through the straight sides of all four lit bars, away from rounded corners.
  await setMedia("reduce", "light");
  for (const scale of [1, 2]) {
    await send("Emulation.setDeviceMetricsOverride", { width: 960, height: 1000, deviceScaleFactor: scale, mobile: false });
    await render("zh-CN/gpt-ultra-light");
    const strip = await evaluate(`(() => {
      const { left, right, bottom } = document.querySelector(".fixture .mtp-signal").getBoundingClientRect();
      return { x: Math.floor(left) - 1, y: Math.floor(bottom) - 2, width: Math.ceil(right - left) + 3, height: 1, scale: 1 };
    })()`);
    const lit = await screenshotPixels(strip);
    await evaluate('document.querySelector(".fixture .mtp-signal").style.visibility = "hidden"');
    const bare = await screenshotPixels(strip);
    const row = Array.from({ length: lit.width }, (_, x) => pixelDifference(lit, bare, x * 4) > 12 ? "#" : ".").join("");
    const gaps = row.replace(/^\.+|\.+$/g, "").match(/\.+/g) ?? [];
    assert.deepEqual(gaps.map(gap => gap.length), [scale, scale, scale], "Uneven rendered signal gaps: " + row);
  }
  const bandSamples = [];
  let matchedMenus = 0;
  if (baselineCss) {
    // Compare menu content at the same animation phase as the reference.
    async function menuPicture(scene) {
      await render(scene);
      await hideTrack();
      await evaluate(`(() => {
        for (const animation of document.getAnimations()) {
          animation.pause(); animation.currentTime = 700;
        }
      })()`);
      const clip = await evaluate(`(${measure.toString()})()`);
      return (await send("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: true })).data;
    }
    for (const scene of ["zh-CN/gpt-medium", "zh-CN/gpt-ultra", "en/gpt-ultra-light"]) {
      await setMedia("no-preference", scene.endsWith("light") ? "light" : "dark");
      const actual = await menuPicture(scene);
      await setSheet(baselineCss);
      try {
        const difference = await differingPixels(actual, await menuPicture(scene));
        assert.equal(difference, 0, scene + ": pixels differing outside the slider track by more than one RGB level: " + difference);
        matchedMenus++;
      } finally { await setSheet(coreStyle); }
    }
  }
  async function sampleBand(motion) {
    const { tier, clip } = await evaluate(`(() => {
      const fill = document.querySelector(".fixture .mtp-fill").getBoundingClientRect();
      const grip = document.querySelector(".fixture .mtp-thumb").getBoundingClientRect();
      const x = Math.ceil(fill.left) + 1;
      return { tier: document.querySelector(".fixture .mtp-tier-badge").textContent,
        clip: { x, y: Math.ceil(fill.top) + 2, width: Math.floor(Math.min(fill.right, grip.left)) - 1 - x,
          height: Math.floor(fill.height) - 4, scale: 1 } };
    })()`);
    assert.ok(clip.width >= 6, tier + " must leave a visible band to the left of the grip");
    const fill = 'document.querySelector(".fixture .mtp-fill")';
    await evaluate(fill + '.style.visibility = "hidden"');
    const baseline = await screenshotPixels(clip);
    await evaluate(fill + '.style.removeProperty("visibility")');
    const first = await screenshotPixels(clip);
    checkSpectrum(first, baseline, tier);
    await delay(450);
    const second = await screenshotPixels(clip);
    checkSpectrum(second, baseline, tier);
    const changed = changedPixels(first, second);
    if (motion) assert.ok(changed > 12, tier + " rainbow must flow with the pointer stationary");
    else assert.equal(changed, 0, "Reduced motion must leave the rendered dots still");
    bandSamples.push(`${tier}/${motion ? "moving" : "reduced"} ${changed}/${first.width * first.height}px`);
  }
  const lamp = () => evaluate(`(() => {
    const signal = document.querySelector(".fixture .mtp-signal");
    const style = getComputedStyle(signal);
    return { color: style.color, animation: style.animationName, level: signal.style.getPropertyValue("--mtp-tier-level") };
  })()`);
  await setMedia("no-preference");
  const colors = new Set();
  for (const id of ["low", "medium", "high", "xhigh", "max", "ultra"]) {
    await render("zh-CN/gpt-" + id);
    const signal = await lamp();
    assert.equal(signal.animation, "mtp-breathe", id + " should breathe");
    colors.add(signal.color);
    await sampleBand(true);
  }
  assert.equal(colors.size, 6, "Adjacent native tiers must have distinct signal colors even if the bar count is the same");
  await render("zh-CN/gpt-ultra");
  const visual = await evaluate(`(() => {
    const card = document.querySelector("[data-mtp-card]");
    const row = getComputedStyle(card.querySelector('[data-mtp-row][aria-checked="false"]'));
    const selected = getComputedStyle(card.querySelector('[data-mtp-row][aria-checked="true"]'));
    return [getComputedStyle(card).backgroundColor, row.fontSize, row.fontWeight, selected.fontWeight];
  })()`);
  assert.deepEqual(visual, ["rgba(58, 58, 61, 0.94)", "14px", "500", "600"]);
  const chipName = await evaluate(`(() => {
    const chip = document.querySelector(".fixture .model-chip");
    const host = chip.querySelector(".model-name");
    const own = chip.querySelector(".mtp-model-name");
    const short = chip.querySelector(".mtp-model-name-short");
    const menuRow = document.querySelector('[data-mtp-row][aria-checked="true"]');
    return {
      title: chip.title, menu: menuRow.textContent,
      hostText: host.textContent, hostMarked: host.hasAttribute("data-cx-ext-model-tier-picker-name"),
      hostDisplay: getComputedStyle(host).display,
      ownText: own.textContent, ownDisplay: getComputedStyle(own).display,
      shortDisplay: getComputedStyle(short).display,
    };
  })()`);
  assert.deepEqual(chipName, {
    title: "GPT-6.2-Astra", menu: "GPT-6.2-Astra",
    hostText: "GPT-6.2-Astra", hostMarked: true, hostDisplay: "none",
    ownText: "GPT-6.2 Astra", ownDisplay: "block", shortDisplay: "none",
  });
  const ultraInk = () => evaluate(`(() => {
    const fill = document.querySelector(".fixture .mtp-fill");
    const glow = getComputedStyle(fill, "::before");
    const dots = getComputedStyle(fill.querySelector(".mtp-spectrum"));
    function colorFlow(style) {
      const index = style.animationName.split(", ").indexOf("mtp-flow");
      return index < 0 ? "" : style.animationDuration.split(", ")[index % style.animationDuration.split(", ").length];
    }
    return [glow.filter, glow.opacity, dots.filter, dots.opacity, colorFlow(glow), colorFlow(dots),
      glow.backgroundSize, dots.backgroundSize, glow.backgroundImage, dots.backgroundImage];
  })()`);
  const palette = await ultraInk();
  assert.deepEqual(palette.slice(0, 8), ["blur(6px)", "0.35", "saturate(0.82)", "1", "6s", "6s", "200% 100%", "200% 100%"]);
  assert.equal(palette[8], palette[9], "Ultra dots and halo must share the same spectrum");
  if (baselineCss) {
    await setSheet(baselineCss);
    // Older releases gate their Ultra colors on this marker.
    await evaluate('document.querySelector(".mtp-fill").setAttribute("data-highest-tier", "")');
    try { assert.deepEqual(palette, await ultraInk(), "Ultra colors or glow differ from the reference"); }
    finally {
      await setSheet(coreStyle);
      await render("zh-CN/gpt-ultra");
    }
  }
  await setMedia("reduce");
  await render("zh-CN/gpt-ultra");
  await sampleBand(false);
  assert.equal((await lamp()).animation, "none", "Reduce Motion must also stop the composer signal");

  await render("zh-CN/claude-8");
  await evaluate('document.querySelector(".mtp-auto").click()');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".mtp-fill")).visibility'), "hidden",
    "Auto is outside the rail and must not show a ranked fill");

  await render("en/deepseek-4");
  await sampleBand(false);
  const deepseek = await railPointer();
  await deepseek("mousePressed", 0);
  await deepseek("mouseReleased", 0);
  await sampleBand(false);
  await deepseek("mousePressed", 1);
  await deepseek("mouseReleased", 1);
  await sampleBand(false);

  for (const scene of ["zh-CN/gpt-max-light", "zh-CN/gpt-ultra-light"]) {
    await setMedia("no-preference", "light");
    await render(scene);
    await sampleBand(true);
    await setMedia("reduce", "light");
    await render(scene);
    await sampleBand(false);
  }

  for (const locale of ["zh-CN", "en"]) {
    await setMedia(locale === "zh-CN" ? "no-preference" : "reduce");
    await render(locale + "/gpt-low");
    const { start, end, y } = await evaluate(`(() => {
      const rail = document.querySelector(".fixture .mtp-rail").getBoundingClientRect();
      return { start: rail.left, end: rail.right, y: rail.top + rail.height / 2 };
    })()`);
    const mouse = (type, x, button, buttons) => send("Input.dispatchMouseEvent", {
      type, x, y, button, buttons, clickCount: type === "mouseMoved" ? 0 : 1,
    });
    await mouse("mousePressed", start, "left", 1);
    const thumbX = () => evaluate(`(() => {
      const bounds = document.querySelector(".fixture .mtp-thumb").getBoundingClientRect();
      return bounds.left + bounds.width / 2;
    })()`);
    const notch = start + (end - start) / 5;
    for (const x of [start + (end - start) * .12, notch - 2, notch + 2, notch + 14]) {
      await mouse("mouseMoved", x, "none", 1);
      const expected = Math.abs(x - notch) <= 2.1 ? notch : x;
      assert.ok(Math.abs(await thumbX() - expected) < 1.5, "Notches should catch the thumb while the open rail stays one-to-one");
      assert.equal(await evaluate('document.querySelector(".fixture .mtp-track").getAttribute("aria-valuenow")'), "1");
    }
    const grid = () => evaluate(`(() => {
      const fill = document.querySelector(".fixture .mtp-fill");
      const dots = getComputedStyle(fill, "::after");
      return { pitch: dots.maskSize, mask: dots.maskImage };
    })()`);
    const medium = await grid();
    assert.match(medium.pitch.split(",")[0], /^3px(?: 3px)?$/);
    assert.match(medium.mask, /radial-gradient/);
    await mouse("mouseMoved", start + (end - start) * .65, "none", 1);
    const deeper = await grid();
    assert.equal(deeper.pitch, medium.pitch, "Stretching the fill must leave the dot pitch fixed");
    const dragOutline = () => evaluate(`(async () => {
      await new Promise(requestAnimationFrame);
      const fill = document.querySelector(".fixture .mtp-fill");
      const layer = fill.querySelector(".mtp-drag-material");
      return {
        active: fill.hasAttribute("data-wave-drag"),
        path: fill.querySelector("clipPath path")?.getAttribute("d"),
        opacity: Number(getComputedStyle(layer).opacity),
        clip: getComputedStyle(layer, "::before").clipPath,
        width: fill.getBoundingClientRect().width
      };
    })()`);
    const outward = await dragOutline();
    if (locale === "zh-CN") {
      assert.ok(outward.active && outward.path && outward.opacity > 0 && outward.clip.includes("url("),
        "Dragging must expose the pointer-driven outline on the existing dot grid");
      for (const fraction of [.72, .78, .74, .70, .65]) await mouse("mouseMoved", start + (end - start) * fraction, "none", 1);
      const returning = await dragOutline();
      assert.equal(returning.width, outward.width);
      assert.ok(returning.active && returning.path !== outward.path,
        "At the same fill width, reversing the pointer must change the gesture outline");
    } else {
      assert.ok(!outward.active && outward.opacity === 0, "Reduced motion must skip the gesture wave");
    }
    await sampleBand(locale === "zh-CN");
    await mouse("mouseMoved", start + (end - start) * .23, "none", 1);
    await mouse("mouseReleased", start + (end - start) * .23, "left", 0);
    await evaluate('Promise.all(document.querySelector(".fixture .mtp-thumb").getAnimations().map(a => a.finished))');
    assert.ok(Math.abs(await thumbX() - (start + (end - start) / 5)) < 1.5, "Release should settle on Medium");
    await render(locale + "/gpt-low");
    await mouse("mousePressed", start, "left", 1);
    await mouse("mouseMoved", end, "none", 1);
    const badge = () => evaluate('document.querySelector(".fixture .mtp-trigger-badge").textContent');
    assert.equal(await evaluate('document.querySelector(".fixture .mtp-tier-badge").textContent'), "Ultra", "Drag preview");
    assert.equal((await lamp()).level, "1", "The composer signal must follow the pointer before release");
    assert.equal(await badge(), "Low", "Committed tier must stay low while dragging");
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".fixture .mtp-track")).outlineStyle'),
      "none", "Pointer drag should hide the keyboard focus ring");
    const name = locale + "/gpt-ultra-dragging";
    await capture(name);
    scenes.push(name);
    await mouse("mouseReleased", end, "left", 0);
    assert.equal(await badge(), "Ultra", "Release commits Ultra");
  }
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "End", code: "End", windowsVirtualKeyCode: 35 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "End", code: "End", windowsVirtualKeyCode: 35 });
  assert.ok(await evaluate(`(() => {
    const track = document.querySelector(".fixture .mtp-track");
    return track.matches(":focus-visible") && getComputedStyle(track).outlineStyle !== "none";
  })()`), "Keyboard navigation should show the focus ring");
  for (const [locale, width] of [["zh-CN", 211], ["en", 197]]) {
    await render(locale + "/gpt-low");
    const sizes = await evaluate(`(() => {
      const card = document.querySelector(".fixture [data-mtp-card]");
      card.style.width = "${width}px";
      const copy = card.querySelector(".mtp-description");
      const slider = card.querySelector('[role="slider"]');
      return Array.from({ length: Number(slider.getAttribute("aria-valuemax")) + 1 }, (_, i) => {
        for (const key of [i ? "ArrowRight" : "Home", "Enter"]) {
          slider.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        }
        const range = document.createRange();
        range.selectNodeContents(copy);
        return { height: card.offsetHeight, rows: range.getClientRects().length,
          box: copy.getBoundingClientRect().height, line: parseFloat(getComputedStyle(copy).lineHeight) };
      });
    })()`);
    assert.ok(sizes.some(s => s.rows > 1), "The test must actually wrap a tier description");
    assert.ok(sizes.every(s => s.height === sizes[0].height && s.box >= s.line * s.rows - 1),
      "Every tier should keep the same panel height and display its entire description");
  }
  assert.deepEqual(cdp.errors, [], "Browser errors");
  await writeGallery(scenes, out);
  const parity = baselineCss ? ` Reference matches: ${matchedScenes} static scenes, ${matchedMenus} animated menus outside the slider track.` : "";
  console.log(`${scenes.length} screenshots; layout, motion and pointer checks passed.${parity} Changed band pixels: ${bandSamples.join(", ")}`);
}
