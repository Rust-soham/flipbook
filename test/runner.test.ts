import assert from "node:assert/strict";
import { test } from "node:test";
import { newBoard } from "../src/domain/normal.ts";
import { nodeRunner } from "../src/server/runner-node.ts";
import { counting } from "./helpers.ts";

const runner = await nodeRunner(),
  doc = newBoard(counting()),
  run = (code: string) => runner({ doc, code, stamps: {}, pictures: {} });

test("a script draws, whichever package manager installed the app", async () => {
  const r = await run(`canvas("new"); step("one"); box("hi", { at: [0, 0] }); console.log("done");`);
  assert.ok("ops" in r, JSON.stringify(r));
  assert.deepEqual(r.logs, ["done"]);
  assert.ok(r.ops.length > 0);
});

test("a mistake in a script names its line", async () => {
  const r = await run(`canvas("new");\nnope();`);
  assert.ok("error" in r);
  assert.match(r.error, /nope is not defined \(line 2: nope\(\);\)/);
});

/** Scripts can climb out of node:vm. This is what they must not find outside it. */
const outside = (what: string) => `
  const { getBuiltinModule: load } = canvas.constructor("return process")();
  let got; try { got = "GOT " + (${what}); } catch (e) { got = "BLOCKED " + e.code; }
  throw new Error(got);`;
for (const [name, what] of Object.entries({
  "read files": `load("fs").readFileSync(${JSON.stringify(import.meta.filename)}, "utf8").length`,
  "write files": `load("fs").writeFileSync(${JSON.stringify(`${import.meta.filename}.tmp`)}, "x")`,
  "run programs": `load("child_process").execFileSync(${JSON.stringify(process.execPath)}, ["-v"])`,
}))
  test(`a script that escapes cannot ${name}`, async () => {
    const r = await run(outside(what));
    assert.ok("error" in r);
    assert.match(r.error, /^BLOCKED ERR_ACCESS_DENIED/);
  });
