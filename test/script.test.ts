import test from "node:test";
import assert from "node:assert/strict";
import { build } from "../src/server/script.ts";
import { schedule } from "../src/domain/anim.ts";
import { check } from "../src/domain/check.ts";
import { fitView, mixView, reel } from "../src/domain/anim.ts";
import type { Edits } from "../src/domain/model.ts";
import { batchOf } from "../src/domain/history.ts";
import type { Draft, View } from "../src/domain/model.ts";
import { get, has, step, World } from "./helpers.ts";
const AXES = ["z", "x", "y"] as const;
type Script = (api: ReturnType<typeof build>["api"]) => void;
const run = (w: World, f: Script) => {
  const { api, finish } = build(structuredClone(w.board)),
    before = w.board;
  f(api);
  return batchOf(before, w.do({ type: "run-script", ops: finish() }));
};
const last = (w: World) => w.board.steps[w.board.steps.length - 1];
test("layouts nest, size boxes to their text, and leave nothing for the checker to report", () => {
  const w = new World();
  run(w, (a) => {
    a.canvas("A", { folder: "F" });
    a.title("Title");
    a.step("s");
    const r = a.row([a.box("One"), a.column([a.box("A much longer label"), a.box("Three")])]);
    const f = a.frame(r, { title: "Group" });
    a.arrow("one", "three");
    a.tree(["Root", "x", ["Y", "p", "q"]], { below: f });
    a.grid(
      [1, 2, 3, 4, 5].map((n) => a.box(`cell ${n}`)),
      3,
    );
  });
  assert.deepEqual(check(last(w)), []);
  assert.equal(w.board.folders[0].name, "F");
  const s = last(w);
  assert.ok(
    s.elements.findIndex((e) => e.id === "group") < s.elements.findIndex((e) => e.id === "one"),
    "frame sits behind",
  );
});
test("changing things in a later step animates them; new ones are just placed", () => {
  const w = new World();
  run(w, (a) => {
    a.canvas("A");
    a.step("1");
    const x = a.box("X"),
      y = a.box("Y", { right: x });
    a.step("2");
    a.move(y, { below: x, bend: 50 });
    a.focus(y);
    a.step("3");
    a.focus();
  });
  const [one, two, three] = w.board.steps.slice(1);
  assert.equal(get(one, "y").y, get(one, "x").y);
  assert.ok(get(two, "y").y > get(one, "y").y);
  assert.ok(two.bends.y && two.timing.y && two.camera);
  assert.equal(three.camera, null);
});
test("an old canvas can be extended, edited in place, replaced and undone", () => {
  const w = new World();
  run(w, (a) => {
    a.canvas("A");
    a.step("1");
    a.box("X");
    a.step("2");
  });
  const n = w.board.steps.length;
  const b = run(w, (a) => {
    a.open("A", 1);
    a.box("Z", { right: "x" });
    a.open("A");
    a.step("3");
    a.set("z", { fill: "yellow" });
  });
  assert.ok(has(w.board.steps[n - 1], "z"));
  assert.equal(get(last(w), "z").backgroundColor, "#ffd43b");
  assert.deepEqual(w.do({ type: "take-back", batch: b }).at(-1), { type: "taken-back", kept: 0 });
  assert.equal(w.board.steps.length, n);
  assert.ok(!has(w.board.steps[n - 1], "z"));
  const c = run(w, (a) => {
    a.canvas("A", { replace: true });
    a.box("New");
  });
  assert.equal(w.board.scenes.filter((s) => s.name === "A").length, 1);
  w.do({ type: "take-back", batch: c });
  assert.ok(w.board.steps.some((s) => has(s, "x")));
});
test("mistakes are explained", () => {
  const w = new World(),
    bad = (f: Script, m: RegExp) => assert.throws(() => run(w, f), m);
  bad((a) => a.box("x"), /Start with canvas/);
  bad((a) => {
    a.canvas("c");
    a.box("x", { fill: "mauve" });
  }, /Unknown colour/);
  bad((a) => {
    a.canvas("c");
    a.move("y", { dx: 1 });
  }, /not in this step/);
  bad((a) => a.open("zz"), /No canvas called/);
  assert.equal(w.board.scenes.length, 1);
});
test("the checker finds what a person would", () => {
  const put = (create: Edits["create"]) => {
      const w = new World();
      w.edit(w.first.id, { create });
      return check(w.first).join(" ");
    },
    box = (id: string, x: number, y: number, o?: Partial<Draft>): Draft => ({
      id,
      type: "rectangle",
      x,
      y,
      width: 120,
      height: 60,
      text: id,
      ...o,
    });
  assert.match(put([box("a", 0, 0), box("b", 60, 20)]), /overlap/);
  assert.match(put([box("a", 0, 0, { text: "far too long to fit in here" })]), /does not fit/);
  assert.match(
    put([{ id: "t", type: "text", x: 0, y: 0, text: "Heading", fontSize: 40 }, box("mat", 80, 20)]),
    /runs into/,
  );
  assert.match(
    put([
      box("a", 0, 0),
      box("m", 200, 0),
      box("b", 400, 0),
      { id: "ar", type: "arrow", from: "a", to: "b" },
    ]),
    /passes through/,
  );
  assert.match(put([box("a", 0, 0), box("b", 9000, 0)]), /tiny/);
  assert.equal(put([box("a", 0, 0), box("b", 200, 0), { id: "ar", type: "arrow", from: "a", to: "b" }]), "");
});
test("the camera starts and ends exactly where it should", () => {
  const a = fitView({ x: 0, y: 0, width: 1000, height: 500 }, 1920, 1080),
    b = fitView({ x: 700, y: 200, width: 200, height: 100 }, 1920, 1080),
    near = (p: View, q: View) => AXES.forEach((k) => assert.ok(Math.abs(p[k] - q[k]) < 1e-6));
  near(mixView(a, b, 0, 1920, 1080), a);
  near(mixView(a, b, 1, 1920, 1080), b);
  const box = { x: 0, y: 0, width: 9, height: 9 },
    r = reel([step("1"), step("2", box), step("3", { ...box })], {
      s: { x: 0, y: 0, width: 99, height: 99 },
    });
  assert.deepEqual(
    r.map((x) => x.pan),
    [false, true, false],
  );
});

test("a long camera trip pulls back on the way and gets more time", () => {
  const box = (x: number) => ({ x, y: 0, width: 1000, height: 560 }),
    a = fitView(box(0), 1920, 1080),
    far = fitView(box(6000), 1920, 1080),
    near = fitView(box(300), 1920, 1080);
  assert.ok(mixView(a, far, 0.5, 1920, 1080).z < a.z * 0.6);
  assert.ok(Math.abs(mixView(a, near, 0.5, 1920, 1080).z - a.z) < 1e-6);
  for (const [t, v] of [
    [0.0001, a],
    [0.9999, far],
  ] as const) {
    const m = mixView(a, far, t, 1920, 1080);
    for (const k of AXES) assert.ok(Math.abs(m[k] - v[k]) < 1, k);
  }
  const r = reel([step("1", box(0)), step("2", box(300)), step("3", box(9000))], {});
  assert.ok(r[2].cam > r[1].cam);
  assert.equal(r[2].total, r[2].cam);
});
test("a picture is part of the drawing: it is fetched first, keeps its shape, and can be drawn over", () => {
  const w = new World(),
    url = "https://example.com/cat.png",
    script: Script = (a) => {
      a.canvas("A");
      a.step("1");
      const cat = a.picture(url, { w: 400, h: 400, tilt: 90 });
      a.mark(cat, "circle", { color: "pen" });
      a.focus({ at: [10, 20], w: 300, h: 200 });
      a.at(3);
      a.text("late");
    };
  const first = build(structuredClone(w.board));
  script(first.api);
  assert.deepEqual([...first.wants], [url]);
  const { api, finish } = build(
    structuredClone(w.board),
    {},
    { [url]: { file: "cat.png", type: "image/png", w: 1000, h: 500 } },
  );
  script(api);
  w.do({ type: "run-script", ops: finish() });
  const s = last(w),
    cat = s.elements.find((e) => e.type === "image")!;
  assert.deepEqual([cat.width, cat.height, cat.fileId, cat.angle], [400, 200, "cat.png", Math.PI / 2]);
  assert.ok(s.elements.indexOf(cat) < s.elements.findIndex((e) => e.type === "freedraw"));
  assert.deepEqual(s.camera, { x: 10, y: 20, width: 300, height: 200 });
  assert.equal(Math.round(s.timing.late.at * s.dur), 3000);
  assert.deepEqual(check(s), []);
});

test("new words in a box appear at the time the script says", () => {
  const w = new World();
  const { api: a, finish } = build(structuredClone(w.board));
  a.canvas("A");
  a.step("1");
  const cash = a.box("$100", { at: [0, 0], w: 140, h: 64, id: "cash" });
  a.step("2");
  a.wait(1);
  a.circle("x", { at: [400, 0], w: 90, h: 90 });
  a.set(cash, { text: "$40" });
  w.do({ type: "run-script", ops: finish() });
  const [before, after] = w.board.steps.slice(-2);
  const label = schedule(before.elements, after).tracks.find((k) => k.kind === "move")!;
  assert.ok(label.at > 0.4, `it changes at ${label.at}`);
});
