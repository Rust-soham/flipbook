/**
 * How the page's code is served. Shared with scripts/prepare.mjs, which does the slow part once, after installing.
 * @module
 */
import type { InlineConfig } from "vite";
import { ROOT } from "./root.ts";

/** Everything the page imports from a package. One that is missing here is only found while the first page loads. */
const PACKAGES = [
  "react",
  "react/jsx-dev-runtime",
  "react-dom/client",
  "@excalidraw/excalidraw",
  "@excalidraw/mermaid-to-excalidraw",
  "mediabunny",
  "fractional-indexing",
  "perfect-freehand",
];
/** The settings for Vite. */
export const VITE = {
  root: ROOT,
  configFile: false,
  appType: "spa",
  logLevel: "warn",
  define: { "process.env.IS_PREACT": '"false"' },
  optimizeDeps: { include: PACKAGES, esbuildOptions: { target: "es2022" } },
} satisfies InlineConfig;
