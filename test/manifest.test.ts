import manifest from "../manifest.json" with { type: "json" };
import { describe, expect, it } from "vitest";
import { parseHostExtensionManifest } from "../contracts/shared-contracts.js";


describe("codexhost v0.26.1 manifest", () => {
  it("accepts the extension and declares both host surfaces", () => {
    const result = parseHostExtensionManifest(manifest);
    expect(result).toEqual({ state: "valid", manifest });
    expect(manifest).toMatchObject({
      id: "model-tier-picker",
      manifestVersion: 2,
      desktop: { apiVersion: 1, script: "desktop.js", style: "desktop.css" },
      web: { apiVersion: 1, entry: "web/index.mjs", style: "web/style.css" },
    });
  });
  it("rejects a nonportable entry path", () => {
    const web = { ...manifest.web, entry: "../web/index.mjs" };
    expect(parseHostExtensionManifest({ ...manifest, web }).state).toBe("invalid");
  });
});
