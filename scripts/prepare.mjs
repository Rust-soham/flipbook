// Runs after every install, so that the first page opens as fast as the next ones: copies Excalidraw's fonts out of its
// package, and packs the page's packages for the browser.
import { cpSync } from "node:fs";
const at = (p) => new URL(`../${p}`, import.meta.url);
cpSync(at("node_modules/@excalidraw/excalidraw/dist/prod/fonts"), at("public/fonts"), { recursive: true });

try {
  const { createServer } = await import("vite"),
    { VITE } = await import("../src/server/vite.ts");
  const vite = await createServer({ ...VITE, server: { middlewareMode: true, ws: false, watch: null } });
  const { depsOptimizer } = vite.environments.client;
  await depsOptimizer?.scanProcessing;
  await Promise.all(Object.values(depsOptimizer?.metadata.discovered ?? {}).map((d) => d.processing));
  await vite.close();
} catch (e) {
  // Not needed to run: the first page then takes a few seconds longer.
  console.warn(`Could not prepare the page: ${e.message}`);
}
