// How things move: each test is a rule about what the eye should see.
import test from "node:test";
import assert from "node:assert/strict";
import { poses, type Pose } from "../src/domain/pose.ts";
import { schedule } from "../src/domain/anim.ts";
import type { Point } from "../src/domain/model.ts";
import { pointer } from "../src/domain/pointer.ts";
import { build } from "../src/server/script.ts";
import { World } from "./helpers.ts";

const box = (id: string, x: number, more = {}) =>
  ({ id, type: "rectangle", x, y: 0, width: 100, height: 60, ...more }) as const;
/** A board with a first drawing, and a second step made by an edit. */
const change = (first: object[], edit: object) => {
  const w = new World();
  w.edit(w.first.id, { create: first as never });
  const s = w.addStep();
  w.edit(s, edit as never);
  const step = w.step(s),
    prev = w.first.elements,
    plan = schedule(prev, step);
  return (t: number) => poses(prev, step, t, plan);
};
const of = (all: Pose[], id: string) => all.find((p) => p.el.id === id);

test("a change starts and ends exactly on the two drawings", () => {
  const at = change([box("a", 0)], { update: [{ id: "a", x: 300, width: 200 }] });
  assert.deepEqual([of(at(0), "a")!.el.x, of(at(0), "a")!.el.width], [0, 100]);
  const end = of(at(1), "a")!;
  assert.deepEqual([end.el.x, end.el.width, end.mix, end.from], [300, 200, 1, undefined]);
});
test("nothing jumps: from one frame to the next, everything moves and fades only a little", () => {
  const at = change([box("a", 0), box("b", 200), box("sky", 0, { width: 4000, height: 2000 })], {
    update: [{ id: "a", x: 1000, opacity: 40 }],
    remove: ["b"],
    create: [box("c", 500)],
  });
  const FRAMES = 90;
  for (let i = 1; i <= FRAMES; i++) {
    const [was, now] = [at((i - 1) / FRAMES), at(i / FRAMES)];
    for (const id of ["a", "b", "c", "sky"]) {
      const [p, q] = [of(was, id)?.el, of(now, id)?.el];
      assert.ok(Math.abs((p?.opacity ?? 0) - (q?.opacity ?? 0)) < 12, `${id} blinks at ${i}`);
      if (p && q) assert.ok(Math.abs(p.x - q.x) < 45, `${id} jumps at ${i}`);
    }
  }
});
test("a move starts and lands gently", () => {
  const at = change([box("a", 0)], { update: [{ id: "a", x: 1000 }] }),
    x = (t: number) => of(at(t), "a")!.el.x;
  assert.ok(x(0.05) < 5 && x(0.95) > 995);
  assert.ok(Math.abs(x(0.5) - 500) < 1e-6);
});
test("a small box grows into place, and a whole backdrop only fades", () => {
  const at = change([], { create: [box("small", 0), box("sky", 0, { width: 4000, height: 2000 })] });
  const grown = (id: string, full: number) => {
    const first = Array.from({ length: 100 }, (_, i) => of(at(i / 100), id)).find(Boolean)!;
    return full - first.el.width;
  };
  assert.ok(grown("small", 100) > 5);
  assert.ok(grown("sky", 4000) < 41);
});
test("something that leaves fades at its own depth, not from underneath", () => {
  const at = change([box("under", 0), box("gone", 0), box("over", 0)], { remove: ["gone"] });
  assert.deepEqual(
    at(0.1).map((p) => p.el.id),
    ["under", "gone", "over"],
  );
  assert.ok(!of(at(0.9), "gone"));
});
test("new wording is blended with the old, never swapped", () => {
  const at = change([{ id: "t", type: "text", x: 0, y: 0, text: "one" }], {
    update: [{ id: "t", text: "two" }],
  });
  const p = of(at(0.5), "t")!;
  assert.deepEqual([p.from?.text, p.art.text], ["one", "two"]);
  assert.ok(p.mix > 0.4 && p.mix < 0.6);
});
test("lines and loose text appear bit by bit", () => {
  const at = change([], {
    create: [
      {
        id: "l",
        type: "arrow",
        x: 0,
        y: 0,
        points: [
          [0, 0],
          [300, 0],
        ],
      },
      { id: "t", type: "text", x: 0, y: 100, text: "written by hand" },
    ],
  });
  for (const id of ["l", "t"]) {
    const seen = Array.from({ length: 60 }, (_, i) => of(at(i / 60), id)?.reveal ?? 0);
    assert.ok(seen.every((v, i) => !i || v >= seen[i - 1]));
    assert.ok(
      seen.some((v) => v > 0.2 && v < 0.8),
      id,
    );
  }
});
test("one hand does it all: it writes, travels, draws and points, and never jumps", () => {
  const w = new World();
  const { api: a, finish } = build(structuredClone(w.board));
  a.canvas("A");
  a.pointer();
  a.step("1");
  const word = a.text("hello there", { at: [0, 0], size: 40 });
  a.draw(
    [
      [600, 300],
      [900, 300],
    ],
    { seconds: 0.5 },
  );
  a.point(word, "around", { seconds: 0.6 });
  w.do({ type: "run-script", ops: finish() });
  const s = w.board.steps.at(-1)!,
    plan = schedule([], s),
    view = { x: 100, y: 100, z: 1 },
    at = (ms: number) => pointer(s, plan, ms, [500, 700], () => view, [1200, 675])!;
  const line = plan.tracks.find((k) => k.type === "freedraw")!,
    middle = at((line.at + line.dur / 2) * s.dur);
  assert.ok(middle.pen && Math.abs(middle.at[0] - 850) < 5 && Math.abs(middle.at[1] - 400) < 5);
  const glow = at((s.pointer![0].at + s.pointer![0].dur * 0.7) * s.dur);
  assert.ok(!glow.pen && glow.trail.length > 3);
  let was: Point | null = null;
  for (let ms = 0; ms <= s.dur + 2000; ms++) {
    const now = at(ms).at;
    if (was) assert.ok(Math.hypot(now[0] - was[0], now[1] - was[1]) < 20, `it jumps at ${ms}`);
    was = now;
  }
  const away = pointer(s, schedule([], s), 200, [500, 700], () => ({ x: 9000, y: 0, z: 1 }), [1200, 675])!;
  assert.ok(Math.hypot(away.at[0] - 500, away.at[1] - 700) < 5, "it stays put for what is out of sight");
  assert.equal(
    pointer({ ...s, pointer: undefined }, plan, 0, [0, 0], () => view, [1200, 675]),
    null,
  );
});
