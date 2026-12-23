/**
 * Runs one agent script in its own locked-down process: no files, no network, no other programs.
 * @module
 */
import vm from "node:vm";
import { messageOf } from "../domain/problem.ts";
import type { Board, Picture } from "../domain/model.ts";
import type { SandboxResult } from "./run-script.ts";
import type { Stamp } from "../domain/stamp.ts";
import { build } from "./script.ts";

const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

let input = "";
for await (const chunk of process.stdin) input += chunk;
const { doc, code, stamps, pictures } = JSON.parse(input) as {
  doc: Board;
  code: string;
  stamps: Record<string, Stamp>;
  pictures: Record<string, Picture>;
};
const logs: string[] = [];
let out: SandboxResult,
  needs = new Set<string>(),
  wants = new Set<string>();
try {
  const built = build(doc, stamps, pictures),
    { api, finish } = built;
  ({ needs, wants } = built);
  const log = (...a: unknown[]) => {
    if (logs.length < 40) logs.push(a.map(show).join(" ").slice(0, 400));
  };
  vm.runInContext(code, vm.createContext({ ...api, console: { log } }), {
    filename: "script",
    timeout: 4000,
  });
  out = { ops: finish(), logs };
} catch (e) {
  // An error made inside the script belongs to its own world, so `instanceof Error` does not hold for it.
  const { message, stack } = e as { message?: string; stack?: string };
  const at = /script:(\d+)/.exec(stack ?? "")?.[1];
  const where = at ? ` (line ${at}: ${code.split("\n")[Number(at) - 1]?.trim().slice(0, 100)})` : "";
  out = { error: `${message ?? messageOf(e)}${where}`, logs };
}
// Whatever else happened, a script that lacks drawings or pictures has to run again with them.
process.stdout.write(
  JSON.stringify(needs.size || wants.size ? { needs: [...needs], wants: [...wants] } : out),
);
