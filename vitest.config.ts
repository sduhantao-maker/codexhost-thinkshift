import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "jsdom",
    setupFiles: ["test/setup.ts"],
    coverage: {
      provider: "v8",
      include: ["src/core/tiers.ts"],
      reporter: ["text", "json-summary"],
      reportsDirectory: "dist/coverage-tiers",
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
    // Node's Web Storage must not shadow the simulated window's localStorage.
    execArgv: ["--no-experimental-webstorage"],
  },
});
