/**
 * Runs scripts in a Node process of their own (sandbox.ts). Node's permission model leaves it one readable file: itself.
 * That file is packed when the server starts, so it does not matter how a package manager lays out node_modules.
 * @module
 */
import { build } from "esbuild";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { messageOf, Problem } from "../domain/problem.ts";
import { ROOT } from "./root.ts";
import type { Answer, Runner } from "./runner.ts";

const TIME_LIMIT = 8_000,
  MEMORY_MB = 512;

const pack = async () => {
  const { outputFiles } = await build({
    entryPoints: [path.join(ROOT, "src/server/sandbox.ts")],
    absWorkingDir: ROOT,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    write: false,
    logLevel: "silent",
  });
  return outputFiles[0].contents;
};

/** Named after what is in it, so two servers in one folder can share it. The real path, because that is what Node checks. */
const save = (program: Uint8Array) => {
  const dir = path.join(ROOT, "node_modules/.flipbook"),
    name = `sandbox-${createHash("sha256").update(program).digest("hex").slice(0, 12)}.mjs`;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(fs.realpathSync(dir), name);
  if (!fs.existsSync(file)) {
    fs.writeFileSync(`${file}.${process.pid}`, program);
    fs.renameSync(`${file}.${process.pid}`, file);
  }
  return file;
};

/**
 * @returns A runner that is ready to use.
 * @throws Problem when this is not Node: Bun, for one, ignores the permission flags, so scripts would not be locked in.
 */
export const nodeRunner = async (): Promise<Runner> => {
  if (process.versions.bun)
    throw new Problem("Run Flipbook with Node. Bun can install it, but cannot lock in agents' scripts.", 500);
  const program = await pack();
  return (job) =>
    new Promise<Answer>((resolve, reject) => {
      const file = save(program); // again if a reinstall removed it
      const child = spawn(
        process.execPath,
        [
          "--permission",
          `--allow-fs-read=${file}`,
          `--max-old-space-size=${MEMORY_MB}`,
          "--no-warnings",
          file,
        ],
        { env: {}, stdio: ["pipe", "pipe", "pipe"] },
      );
      const timer = setTimeout(() => child.kill("SIGKILL"), TIME_LIMIT);
      let out = "",
        complaint = "";
      child.stdout.on("data", (d: Buffer) => (out += d));
      child.stderr.on("data", (d: Buffer) => (complaint += d));
      child.stdin.on("error", () => {}); // it may be gone before it has read everything
      child.on("error", (e) => reject(new Problem(`The script could not start. ${messageOf(e)}`, 500)));
      child.on("close", () => {
        clearTimeout(timer);
        try {
          resolve(JSON.parse(out));
        } catch {
          reject(new Problem(`The script stopped unexpectedly. ${complaint.slice(0, 300)}`));
        }
      });
      child.stdin.end(JSON.stringify(job));
    });
};
