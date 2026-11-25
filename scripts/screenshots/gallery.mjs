import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";

const references = [
  ["gpt-low", "01-low.png"],
  ["gpt-high", "03-high.png"],
  ["gpt-ultra", "07-ultra-committed.png"],
];

function thumbnail(src, caption, lazy = false) {
  return `<figure><a href="${src}"><img src="${src}" alt="${caption}"${lazy ? ' loading="lazy"' : ""}></a><figcaption>${caption}</figcaption></figure>`;
}

export async function writeGallery(scenes, out) {
  const pairs = new Map();
  for (const scene of scenes) {
    const match = /^(zh-CN|en)\/([a-z0-9-]+)$/.exec(scene);
    if (!match) throw new Error("Invalid screenshot name: " + scene);
    const [, locale, name] = match;
    if (!pairs.has(name)) pairs.set(name, new Map());
    pairs.get(name).set(locale, scene + ".png");
  }

  const comparisons = [];
  for (const [name, file] of references) {
    const mock = pairs.get(name)?.get("zh-CN");
    const original = "../../reference/" + file;
    if (mock && existsSync(path.join(out, original))) {
      comparisons.push(`<article><h3>${name}</h3><div class="pair">` +
        thumbnail(original, "参考帧 " + file) + thumbnail(mock, "插件截图 " + name) + "</div></article>");
    }
  }

  const rows = [];
  for (const [name, files] of pairs) {
    const localized = [];
    for (const [locale, label] of [["zh-CN", "中文"], ["en", "English"]]) {
      const src = files.get(locale);
      if (!src) throw new Error(`Missing ${locale} screenshot for ${name}`);
      localized.push(thumbnail(src, `${label} · ${name}`, true));
    }
    rows.push(`<article id="${name}"><h3>${name}</h3><div class="pair">${localized.join("")}</div></article>`);
  }
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>模型档位选择 · 截图验收</title>
<style>
:root { color-scheme: light dark; font: 15px/1.5 Inter, system-ui, sans-serif; }
body { max-width: 720px; margin: 0 auto; padding: 24px 16px; }
h1 { margin: 0 0 6px; font-size: 1.65rem; }
h2 { margin: 32px 0 8px; font-size: 1.25rem; }
h3 { margin: 0 0 8px; font-size: 1rem; }
article { padding: 14px 0 20px; border-top: 1px solid color-mix(in srgb, currentColor 20%, transparent); }
.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
figure { margin: 0; }
img { display: block; width: 100%; height: auto; }
figcaption { margin-top: 6px; font-size: .85rem; overflow-wrap: anywhere; }
</style></head><body>
<h1>模型档位选择</h1><a href="picker.html#zh-CN/gpt-low">打开交互演示</a>
${comparisons.length ? '<section><h2>参考帧对照</h2>' + comparisons.join("\n") + '</section>' : ""}
<section><h2>中英文截图</h2>${rows.join("\n")}</section></body></html>`;
  await writeFile(path.join(out, "index.html"), html);
}
