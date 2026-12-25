/**
 * One process: serves the page, holds the board, and relays live edits between the browser and agents.
 * @module
 */
import fs from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { createServer as createVite } from "vite";
import type { Path } from "../wire/api.ts";
import { messageOf, Problem } from "../domain/problem.ts";
import { receive, serve } from "./media.ts";
import { Pages } from "./pages.ts";
import { ROOT } from "./root.ts";
import { makeRoutes } from "./routes.ts";
import { nodeRunner } from "./runner-node.ts";
import { Store } from "./store.ts";

const PORT = Number(process.env.PORT || 3220),
  MAX_BODY = 40e6;

/** Changes when the page's own code does, so a tab left open across an update knows to reload. */
const buildId = () => {
  const src = path.join(ROOT, "src"),
    files = fs.readdirSync(src, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  return files.map((f) => fs.statSync(path.join(f.parentPath, f.name)).mtimeMs).join();
};

const store = new Store(path.resolve(process.env.BOARD || path.join(ROOT, "boards/main.json"))),
  pages = new Pages(buildId()),
  { routes, summary } = makeRoutes(store, pages, await nodeRunner());

for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    store.flush();
    process.exit(0);
  });

/** Only this computer may talk to the board, and only from its own pages. */
const isLocal = (host: string | undefined) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host ?? "");
const allowed = ({ headers }: IncomingMessage) =>
  isLocal(headers.host) && (!headers.origin || isLocal(URL.parse(headers.origin)?.host));

const readJson = async (req: IncomingMessage) => {
  if (!/^application\/json/.test(req.headers["content-type"] ?? "")) throw new Problem("JSON only", 415);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Problem("Too large", 413);
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString() || "{}");
};

/**
 * The board for a page that is opening. With `?step=`, only what is on screen first comes with its drawing: the canvas
 * that step is in, and the last step of the canvases in `near`. The page asks for the rest later (`/api/steps?ids=`).
 */
const boardFor = (query: URLSearchParams) => {
  const step = query.get("step");
  if (step === null) return store.json();
  const { steps } = store.board,
    open = (steps.find((s) => s.id === step) ?? steps[0])?.scene,
    near = new Set(query.get("near")?.split(",")),
    last = new Map(steps.map((s) => [s.scene, s]));
  return store.json((s) => s.scene === open || (near.has(s.scene) && last.get(s.scene) === s));
};

const answer = async (req: IncomingMessage, res: ServerResponse, name: string): Promise<unknown> => {
  if (req.method === "GET") {
    if (name === "version") return store.version;
    if (name === "agent/board") return summary();
  }
  if (req.method === "POST") {
    if (name === "media") return { file: await receive(req, store.media) };
    if (Object.hasOwn(routes, name)) return routes[name as Path]((await readJson(req)) as never);
  }
  throw new Problem("Not found", 404);
};

const web = http.createServer(async (req, res) => {
  const [url, query] = (req.url ?? "/").split("?");
  if (!url.startsWith("/api/")) return vite.middlewares(req, res);
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (!allowed(req)) return send(403, { error: "Local requests only." });
  const name = url.slice("/api/".length);
  if (name === "events") return pages.connect(res, new URLSearchParams(query).get("v") === "2");
  if (name === "board" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json", "x-version": store.version });
    return res.end(boardFor(new URLSearchParams(query)));
  }
  if (name === "steps" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(store.stepsJson(new Set(new URLSearchParams(query).get("ids")?.split(","))));
  }
  if (name.startsWith("media/") && req.method !== "POST" && serve(req, res, store.media, name)) return;
  try {
    send(200, await answer(req, res, name));
  } catch (e) {
    send(e instanceof Problem ? e.status : 500, { error: messageOf(e) });
  }
});

const vite = await createVite({
  root: ROOT,
  appType: "spa",
  logLevel: "warn",
  server: { middlewareMode: true, hmr: { server: web }, watch: { ignored: ["**/boards/**"] } },
  define: { "process.env.IS_PREACT": '"false"' },
  optimizeDeps: {
    include: [
      "react",
      "react-dom/client",
      "@excalidraw/excalidraw",
      "@excalidraw/mermaid-to-excalidraw",
      "mediabunny",
      "fractional-indexing",
    ],
    esbuildOptions: { target: "es2022" },
  },
});
web.listen(PORT, "127.0.0.1", () => {
  console.log(`Flipbook: http://localhost:${PORT}`);
  store.json(); // so the first page does not have to wait for it
});
