// SPDX-License-Identifier: LGPL-3.0-only
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32 } from "node:zlib";
import { build } from "esbuild";
import { parseHostExtensionManifest } from "../contracts/shared-contracts.ts";
import { withWaveMotion } from "../src/core/liquid.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const parsed = parseHostExtensionManifest(JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8")));
if (parsed.state !== "valid") throw new Error(parsed.error);
const { desktop, web, id, icon, screenshots } = parsed.manifest;
if (!desktop?.style || !web?.entry || !web.style) throw new Error("Expected Desktop and Web scripts and styles");
const preview = process.argv.includes("--web-preview");
const outputRoot = preview ? path.join(root, "dist", "role-preview") : root;

const entries = [
  [web.entry, "src/web/entry.ts", "esm"],
];
if (!preview) entries.unshift([desktop.script, "src/desktop/entry.ts", "iife"]);
for (const [file, source, format] of entries) {
  await build({
    absWorkingDir: root,
    entryPoints: [source],
    outfile: path.join(outputRoot, file),
    format,
    bundle: true,
    platform: "browser",
    target: "es2022",
    legalComments: "inline",
  });
}
const css = withWaveMotion(await readFile(path.join(root, "src/core/styles.css"), "utf8"));
for (const file of preview ? [web.style] : [desktop.style, web.style]) await writeFile(path.join(outputRoot, file), css);
if (preview) process.exit(0);

const resources = [
  ["manifest.json", 128],
  [desktop.script, 2048], [desktop.style, 256],
  [web.entry, 2048], [web.style, 256],
  ["LICENSE", 64], ["COPYING.txt", 64],
  ...(icon ? [[icon, 128]] : []),
  ...(screenshots ?? []).map(file => [file, 512]),
];
const files = [];
for (const [name, limitKiB] of resources) {
  const bytes = await readFile(path.join(root, name));
  if (bytes.length > limitKiB * 1024) throw new Error(`${name} exceeds ${limitKiB} KiB`);
  files.push([name, bytes]);
}

if (process.argv.includes("--zip")) {
  const output = path.join(root, "dist", `${id}.zip`);
  await mkdir(path.dirname(output), { recursive: true });
  files.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  await writeFile(output, zip(files));
  console.log(path.relative(root, output));
}
/** A stored (uncompressed) ZIP dated 2026-01-01, like codexhost's own seed packages. */
function zip(entries) {
  const date = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const fileName = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(0o100644 * 0x10000, 38);
    central.writeUInt32LE(offset, 42);
    parts.push(local, fileName, data);
    directory.push(central, fileName);
    offset += local.length + fileName.length + data.length;
  }
  const centralDirectory = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, centralDirectory, end]);
}
