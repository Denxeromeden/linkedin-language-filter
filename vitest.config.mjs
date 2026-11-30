import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "happy-dom",
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["entry.js", "src/**/*.js"],
      exclude: ["src/**/*.test.js"],
      thresholds: {
        statements: 64,
        branches: 52,
        functions: 60,
        lines: 67,
      },
    },
  },
});
