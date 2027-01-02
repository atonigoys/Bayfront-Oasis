import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { prerenderPages } from "./scripts/prerender.ts";

// The site's backend is Neon (see neon/README.md). The earlier Google Sheets
// backend in backend/ is kept for reference only and no longer runs here.
export default defineConfig({
  // prerenderPages writes an HTML file for each public page at the end of a build (scripts/prerender.ts).
  plugins: [react(), tailwindcss(), prerenderPages()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: { port: 5173, strictPort: false },
  preview: { port: 4173 },
  build: {
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        // Keep long-lived libraries in their own files so a change to the site
        // does not make visitors download them again, and so the charting and
        // export libraries load only on the dashboard pages that use them.
        codeSplitting: {
          groups: [
            { name: "react", test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/, priority: 40 },
            { name: "charts", test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor|internmap|decimal\.js-light|es-toolkit|immer|reselect|@reduxjs|redux|react-redux|use-sync-external-store)[\\/]/, priority: 30 },
            { name: "forms", test: /node_modules[\\/](react-hook-form|@hookform|zod)[\\/]/, priority: 30 },
            { name: "ui", test: /node_modules[\\/](radix-ui|@radix-ui|@floating-ui|lucide-react|sonner|class-variance-authority|clsx|tailwind-merge|aria-hidden|react-remove-scroll[^\\/]*|react-style-singleton|use-callback-ref|use-sidecar|get-nonce|tslib)[\\/]/, priority: 20 },
          ],
        },
      },
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "tests/*.test.mjs", "neon/tests/**/*.test.mjs", "archive/supabase/tests/database.test.mjs"],
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
