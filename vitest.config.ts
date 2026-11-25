import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "jsdom",
    // Node's Web Storage must not shadow the simulated window's localStorage.
    execArgv: ["--no-experimental-webstorage"],
  },
});
