import { defineConfig } from "vitest/config";

// The browser tests (run test:browser): the website is started on this computer with a faked
// backend and driven in a real browser. They are kept apart from `run test` because they need
// Microsoft Edge or Chrome installed. See tests/browser/site.mjs.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/browser/*.test.mjs"],
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 90_000,
  },
});
