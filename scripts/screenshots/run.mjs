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

const root = fileURLToPath(new URL("../..", import.meta.url));
const out = path.join(root, "dist/screenshots");
await mkdir(out, { recursive: true });
const page = path.join(out, "picker.html");
const [bundle, coreStyle, harnessStyle] = await Promise.all([
  build({
    absWorkingDir: root, entryPoints: ["scripts/screenshots/harness.ts"], bundle: true,
    format: "iife", platform: "browser", target: "es2022", write: false,
  }),
  readFile(path.join(root, "src/core/styles.css"), "utf8"),
  readFile(path.join(root, "scripts/screenshots/harness.css"), "utf8"),
]);
const script = bundle.outputFiles[0].text.replace(/<\/script/giu, "<\\/script");
await writeFile(page, `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<title>Model Tier Picker</title><style>${coreStyle}\n${harnessStyle}</style></head>
<body><div id="app"></div><script>${script}</script></body></html>`);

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

// Measure the rendered text too: equal-width tick buttons can fit while their labels overlap.
function measure(name) {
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
  const visible = [];
  for (const tick of fixture.querySelectorAll(".mtp-tick")) {
    const range = document.createRange();
    range.selectNodeContents(tick);
    const text = range.getBoundingClientRect();
    if (!text.width) continue;
    const collision = visible.find(other =>
      text.left < other.text.right - 1 && text.right > other.text.left + 1 &&
      text.top < other.text.bottom - 1 && text.bottom > other.text.top + 1);
    if (text.left < bounds.left - 1 || text.right > bounds.right + 1 || collision ||
      text.width > tick.getBoundingClientRect().width + 1) {
      throw new Error(`Clipped or overlapping tick ${tick.textContent} (${text.left.toFixed(1)}–${text.right.toFixed(1)}, button ${tick.clientWidth}px, card ${bounds.left}–${bounds.right}${collision ? ", overlaps " + collision.label : ""})`);
    }
    visible.push({ text, top: tick.getBoundingClientRect().top, label: tick.textContent });
  }
  const rows = new Set(visible.map(tick => tick.top)).size;
  const needsTwoRows = visible.some((tick, i) => i > 0 && visible[i - 1].text.right > tick.text.left);
  if (rows > 1 && !needsTwoRows) throw new Error("A second tick row was used without a text collision");
  if (name === "zh-CN/pi-7" && (visible.length !== 7 || rows !== 1))
    throw new Error("The seven Chinese Pi labels should fit on one row");
  return { x: box.left + scrollX, y: box.top + scrollY, width: box.width, height: box.height, scale: 1 };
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
  const render = name => evaluate(`(async () => {
    await window.picker.render(${JSON.stringify(name)});
    await document.fonts.ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  })()`);
  await send("Page.enable");
  await send("Runtime.enable");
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
    const clip = await evaluate(`(${measure.toString()})(${JSON.stringify(name)})`);
    const { data } = await send("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: true });
    const target = path.join(out, name + ".png");
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, Buffer.from(data, "base64"));
  }
  const sceneErrors = [];
  for (const scene of scenes) {
    assert.match(scene, /^(?:zh-CN|en)\/[a-z0-9-]+$/u);
    try {
      await setMedia("reduce", scene.includes("light") ? "light" : "dark");
      await render(scene);
      await capture(scene);
    } catch (error) {
      sceneErrors.push(scene + ": " + error.message.split("\n")[0]);
    }
  }

  if (sceneErrors.length) throw new Error(sceneErrors.join("\n"));

  const animations = () => evaluate(`document.querySelector(".fixture .mtp-slider").getAnimations({ subtree: true })
    .filter(anim => anim instanceof CSSAnimation && anim.playState === "running").length`);
  await setMedia("no-preference");
  await render("zh-CN/gpt-low");
  assert.equal(await animations(), 0, "Ordinary tiers must be still");
  await render("zh-CN/gpt-ultra");
  assert.equal(await animations(), 2, "The Ultra dots and their glow should animate together");
  const visual = await evaluate(`(() => {
    const card = document.querySelector("[data-mtp-card]");
    const fill = card.querySelector(".mtp-fill");
    const glow = getComputedStyle(fill, "::before");
    const dots = getComputedStyle(fill, "::after");
    const row = getComputedStyle(card.querySelector('[data-mtp-row][aria-checked="false"]'));
    const selected = getComputedStyle(card.querySelector('[data-mtp-row][aria-checked="true"]'));
    return [getComputedStyle(card).backgroundColor, row.fontSize, row.fontWeight, selected.fontWeight,
      dots.maskSize, glow.filter, glow.opacity, glow.backgroundImage === dots.backgroundImage];
  })()`);
  assert.deepEqual(visual, ["rgba(58, 58, 61, 0.94)", "14px", "500", "600",
    "3px 3px, 100% 100%", "blur(6px)", "0.35", true]);
  await setMedia("reduce");
  await render("zh-CN/gpt-ultra");
  assert.equal(await animations(), 0, "Reduced motion must stop the animation");

  for (const locale of ["zh-CN", "en"]) {
    await render(locale + "/gpt-low");
    const { start, end, y } = await evaluate(`(() => {
      const rail = document.querySelector(".fixture .mtp-rail").getBoundingClientRect();
      return { start: rail.left, end: rail.right, y: rail.top + rail.height / 2 };
    })()`);
    const mouse = (type, x, button, buttons) => send("Input.dispatchMouseEvent", {
      type, x, y, button, buttons, clickCount: type === "mouseMoved" ? 0 : 1,
    });
    await mouse("mousePressed", start, "left", 1);
    await mouse("mouseMoved", end, "none", 1);
    const badge = () => evaluate('document.querySelector(".fixture .mtp-trigger-badge").textContent');
    assert.equal(await evaluate('document.querySelector(".fixture .mtp-tier-badge").textContent'), "ultra", "Drag preview");
    assert.match(await badge(), /low/u, "Committed tier must stay low while dragging");
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".fixture .mtp-track")).outlineStyle'),
      "none", "Pointer drag should hide the keyboard focus ring");
    const name = locale + "/gpt-ultra-dragging";
    await capture(name);
    scenes.push(name);
    await mouse("mouseReleased", end, "left", 0);
    assert.equal(await badge(), "ultra", "Release commits Ultra");
  }
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "End", code: "End", windowsVirtualKeyCode: 35 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "End", code: "End", windowsVirtualKeyCode: 35 });
  assert.ok(await evaluate(`(() => {
    const track = document.querySelector(".fixture .mtp-track");
    return track.matches(":focus-visible") && getComputedStyle(track).outlineStyle !== "none";
  })()`), "Keyboard navigation should show the focus ring");
  assert.deepEqual(cdp.errors, [], "Browser errors");
  await writeGallery(scenes, out);
  console.log(`${scenes.length} screenshots; layout, motion and pointer checks passed`);
} finally {
  if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill();
  const forceQuit = setTimeout(() => chrome.kill("SIGKILL"), 5000);
  await closed;
  clearTimeout(forceQuit);
  await rm(work, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
}
