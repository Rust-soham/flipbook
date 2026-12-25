// Starts Flipbook with a new board, and checks that the page is served and an agent can draw through its MCP tools.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const PORT = "3997",
  root = path.join(import.meta.dirname, ".."),
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "flipbook-")),
  at = `http://localhost:${PORT}`,
  env = { ...process.env, PORT, FLIPBOOK_URL: "", BOARD: path.join(folder, "main.json") };
const must = (what, ok) => {
  if (!ok) throw new Error(`Not right: ${what}`);
  console.log("ok", what);
};
const server = spawn(process.execPath, ["src/server/main.ts"], { cwd: root, env, stdio: "inherit" });
try {
  for (let i = 0; ; i++) {
    if (
      await fetch(`${at}/api/version`).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    if (i > 120) throw new Error("It did not start.");
    await new Promise((done) => setTimeout(done, 500));
  }
  must("the page", (await (await fetch(at)).text()).includes('id="root"'));
  must("its code", (await fetch(`${at}/src/page/main.tsx`)).ok);
  const agent = new Client({ name: "smoke", version: "1" });
  await agent.connect(
    new StdioClientTransport({ command: process.execPath, args: [path.join(root, "mcp.mjs")], env }),
  );
  const code = 'canvas("Smoke"); step("Two boxes."); const a = box("one"); arrow(a, box("two", {right: a}))';
  const drew = await agent.callTool({ name: "run_code", arguments: { code } });
  must(`an agent draws ${drew.isError ? JSON.stringify(drew.content) : ""}`, !drew.isError);
  await agent.close();
  const board = await (await fetch(`${at}/api/board`)).json();
  must(
    "the first board and the new canvas",
    board.scenes.map((s) => s.name).join() === "Start here,Connect your agent,Smoke",
  );
} finally {
  server.kill();
}
