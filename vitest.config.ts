import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
      // `server-only` throws outside a React Server environment; tests are server code anyway.
      "server-only": path.resolve(__dirname, "tests/stubs/server-only.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/api/**/*.test.ts"],
    exclude: ["tests/e2e/**", "node_modules/**"],
    pool: "threads",
    poolOptions: { threads: { maxThreads: 2, minThreads: 1 } },
    coverage: { provider: "v8", include: ["lib/**"] },
  },
});
