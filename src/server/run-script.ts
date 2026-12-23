/**
 * Runs an agent's script in a process of its own (sandbox.ts). Node's permission model leaves it nothing but its own source.
 * @module
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { messageOf, Problem } from "../domain/problem.ts";
import type { Op } from "../domain/language.ts";
import type { Board, Files, Picture } from "../domain/model.ts";
import type { Stamp } from "../domain/stamp.ts";
import type { Library } from "./library.ts";
import { pictureFrom } from "./media.ts";
import { ROOT } from "./root.ts";

const TIME_LIMIT = 8_000,
  MEMORY_MB = 512;
/** A script may ask for more drawings after it got some, but not forever. */
const ROUNDS = 4,
  MAX_STAMPS = 40,
  MAX_PICTURES = 40;
/** What sandbox.ts prints: a list of changes, or what went wrong. */
export type SandboxResult = { ops: Op[]; logs: string[] } | { error: string; logs: string[] };

const allow = (file: string) => `--allow-fs-read=${path.join(ROOT, file)}`;

const sandbox = (input: string) =>
  new Promise<SandboxResult | { needs: string[]; wants: string[] }>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        "--permission",
        allow("src"),
        allow("node_modules/fractional-indexing"),
        allow("package.json"),
        `--max-old-space-size=${MEMORY_MB}`,
        "--no-warnings",
        path.join(ROOT, "src/server/sandbox.ts"),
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
    child.stdin.end(input);
  });

/**
 * Run a script against a copy of the board. It cannot fetch anything, so when it asks for library drawings
 * or pictures,
 * those are found here and the script runs again from the start.
 *
 * @param media The folder where pictures are kept.
 * @returns What the script wants to change. Nothing has been changed yet.
 * @throws Problem with the script's own error and the line it is on.
 */
export const runScript = async (doc: Board, code: string, library: Library, media: string) => {
  const { folders, scenes, steps } = doc,
    stamps: Record<string, Stamp> = {},
    pictures: Record<string, Picture> = {},
    credits = new Set<string>();
  const run = () => sandbox(JSON.stringify({ doc: { folders, scenes, steps }, code, stamps, pictures }));
  let result = await run();
  for (let i = 0; "needs" in result; i++) {
    if (Object.keys(pictures).length + result.wants.length > MAX_PICTURES)
      throw new Problem(`Use at most ${MAX_PICTURES} pictures in one script. Nothing was changed.`);
    if (i === ROUNDS || Object.keys(stamps).length + result.needs.length > MAX_STAMPS)
      throw new Problem(
        `The script uses too many library drawings (at most ${MAX_STAMPS}). Nothing was changed.`,
      );
    for (const name of result.needs) {
      const { stamp, credit } = await library.find(name);
      stamps[name] = stamp;
      credits.add(credit);
    }
    await Promise.all(
      result.wants.map(async (link) => {
        try {
          pictures[link] = await pictureFrom(link, media);
        } catch (e) {
          throw new Problem(`${link}: ${messageOf(e)} Nothing was changed.`);
        }
      }),
    );
    result = await run();
  }
  if ("error" in result) {
    const log = result.logs.length ? `\nLog:\n${result.logs.join("\n")}` : "";
    throw new Problem(`${result.error} Nothing was changed.${log}`);
  }
  if (credits.size) result.logs.push(`Library drawings: ${[...credits].join("; ")}`);
  // Excalidraw keeps pictures apart from the drawing. Ours stay files: only their address goes on the board.
  const files: Files = Object.fromEntries(
    Object.values(pictures).map(({ file, type }) => [
      file,
      { id: file, mimeType: type, dataURL: `/api/media/${file}`, created: Date.now() },
    ]),
  );
  return { ...result, files };
};
