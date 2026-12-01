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
        statements: 93,
        branches: 81,
        functions: 92,
        lines: 95,
        "src/background.js": {
          statements: 96,
          branches: 86,
          functions: 95,
          lines: 97,
        },
        "src/jobCardManager.js": {
          statements: 93,
          branches: 82,
          functions: 94,
          lines: 94,
        },
        "src/uiInjector.js": {
          statements: 92,
          branches: 75,
          functions: 89,
          lines: 96,
        },
      },
    },
  },
});
