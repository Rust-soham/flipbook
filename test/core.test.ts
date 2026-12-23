// The rules, by example: given a board, when a command, then this.
import test from "node:test";
import assert from "node:assert/strict";
import { cutPoints, mixColor, moved, schedule } from "../src/domain/anim.ts";
import { poses } from "../src/domain/pose.ts";
import { DARK, LIGHT } from "../src/domain/colour.ts";
import { batchOf, removedBy } from "../src/domain/history.ts";
import type { Board, El } from "../src/domain/model.ts";
import { upgrade } from "../src/domain/normal.ts";
import { prevOf } from "../src/domain/queries.ts";
import { counting, get, has, pick, World } from "./helpers.ts";

/** Two boxes and an arrow between them. */
const setup = () => {
  const w = new World();
  w.edit(w.first.id, {
    create: [
      { id: "a", type: "rectangle", x: 0, y: 0, width: 100, height: 60, text: "A" },
      { id: "b", type: "rectangle", x: 400, y: 0, width: 100, height: 60 },
      { id: "ab", type: "arrow", from: "a", to: "b" },
    ],
  });
  return w;
};
const frame = (...at: Parameters<typeof poses>) => poses(...at).map((p) => p.el);
test("arrow joins box edges and follows a moved box", () => {
  const w = setup();
  assert.equal(get(w.first, "ab").x, 108);
  assert.equal(get(w.first, "ab").points?.[1][0], 284);
  w.edit(w.first.id, { update: [{ id: "b", x: 600 }] });
  assert.equal(get(w.first, "ab").points?.[1][0], 484);
});
test("edits flow into later steps until a step that changed the element", () => {
  const w = setup(),
    s2 = w.addStep(),
    s3 = w.addStep();
  w.edit(s3, { update: [{ id: "a", x: 50 }] });
  w.edit(w.first.id, { update: [{ id: "a", y: 200 }] });
  assert.equal(get(w.step(s2), "a").y, 200);
  assert.equal(get(w.step(s3), "a").y, 0);
  assert.equal(get(w.step(s3), "a").x, 50);
});
test("deleting in a later step leaves earlier steps alone", () => {
  const w = setup(),
    s2 = w.addStep();
  w.edit(s2, { remove: ["a"] });
  assert.ok(has(w.first, "a"));
  assert.ok(!has(w.step(s2), "a"));
  assert.ok(!has(w.step(s2), "a-label"));
});
test("undoing the agent restores the drawing but keeps later human work", () => {
  const w = setup(),
    before = w.board;
  const events = w.edit(w.first.id, {
    update: [
      { id: "a", x: 9 },
      { id: "b", x: 900 },
    ],
  });
  w.do({ type: "draw", stepId: w.first.id, elements: [{ ...get(w.first, "b"), x: 777 }] });
  const back = w.do({ type: "take-back", batch: batchOf(before, events) }).at(-1);
  assert.ok(back?.type === "taken-back" && back.kept > 0);
  assert.equal(get(w.first, "a").x, 0);
  assert.equal(get(w.first, "b").x, 777);
});
test("frames start at the old drawing, end at the new one, and bend", () => {
  const w = setup(),
    s2 = w.addStep();
  w.edit(s2, { update: [{ id: "a", x: 200 }] });
  w.do({ type: "set-step", id: s2, set: { bends: { a: { x: 0, y: -80 } } } });
  const p = w.first.elements,
    at = (t: number) => pick(frame(p, w.step(s2), t), "a");
  assert.equal(at(0).x, 0);
  assert.equal(at(1).x, 200);
  assert.equal(at(0.5).x, 100);
  assert.equal(at(0.5).y, -80);
  const l = pick(frame(p, w.step(s2), 0.5), "a-label");
  assert.ok(Math.abs(l.x - get(w.first, "a-label").x - 100) < 1e-6 && l.y < 0);
  assert.deepEqual(
    moved(p, w.step(s2).elements).map((m) => m.id),
    ["a"],
  );
});
test("arrows draw on and colours mix", () => {
  assert.deepEqual(
    cutPoints(
      [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      0.75,
    ),
    [
      [0, 0],
      [10, 0],
      [10, 5],
    ],
  );
  assert.equal(mixColor("#000000", "#ffffff", 0.5), "#808080ff");
  assert.equal(mixColor("transparent", "#ff0000", 0.5), "#ff000080");
});
test("bad agent input is refused with a reason", () => {
  const w = setup(),
    id = w.first.id;
  assert.throws(() => w.edit(id, { update: [{ id: "nope", x: 1 }] }), /No element "nope"/);
  assert.throws(() => w.edit(id, { create: [{ type: "star" as "text", x: 0, y: 0 }] }), /Unknown type/);
});
test("copying a box and retyping the old one still reads as the labelled box moving", () => {
  const w = setup(),
    s2 = w.addStep();
  w.edit(s2, {
    create: [{ id: "copy", type: "rectangle", x: 0, y: 300, width: 100, height: 60, text: "A" }],
    update: [{ id: "a", text: "new" }],
  });
  const p = w.first.elements;
  assert.deepEqual(
    moved(p, w.step(s2).elements).map((m) => m.id),
    ["copy"],
  );
  const f = frame(p, w.step(s2), 0.05);
  assert.ok(pick(f, "copy").y < 20);
  assert.ok(!f.some((e) => e.id === "a"), "the retyped box appears later");
});
test("a plain copy is new, and a cut and paste is a move", () => {
  const w = setup(),
    s2 = w.addStep();
  w.edit(s2, { create: [{ id: "c", type: "rectangle", x: 0, y: 300, text: "A" }] });
  assert.equal(moved(w.first.elements, w.step(s2).elements).length, 0);
  w.edit(s2, { remove: ["a"] });
  assert.deepEqual(
    moved(w.first.elements, w.step(s2).elements).map((m) => m.id),
    ["c"],
  );
});

test("canvases keep drawings apart, reorder with their steps, and come back after removal", () => {
  const w = setup(),
    first = w.board.scenes[0].id,
    s2 = w.addStep();
  w.do({ type: "add-canvas", afterId: first, set: { name: "Two" } });
  const two = w.board.scenes[1].id,
    order = w.ids("steps");
  w.edit(w.first.id, { create: [{ id: "n", type: "text", x: 0, y: 0, text: "hi" }] });
  assert.ok(has(w.step(s2), "n"));
  assert.equal(w.board.steps[2].elements.length, 0);
  assert.deepEqual(prevOf(w.board.steps, 2), []);
  assert.equal(prevOf(w.board.steps, 1), w.first.elements);
  w.do({ type: "set-canvas", id: two, set: { index: 0 } });
  assert.deepEqual(
    w.board.steps.map((s) => s.scene),
    [two, first, first],
  );
  w.do({ type: "set-canvas", id: two, set: { index: 1 } });
  for (const command of [
    { type: "remove-canvas", id: first },
    { type: "remove-step", id: s2 },
  ] as const) {
    const [what] = removedBy(w.do(command));
    assert.notDeepEqual(w.ids("steps"), order);
    w.do({ type: "restore", what });
    assert.deepEqual(w.ids("steps"), order);
  }
  w.do({ type: "remove-step", id: order[2] });
  assert.equal(w.board.scenes.length, 1);
  assert.throws(() => w.do({ type: "remove-canvas", id: first }), /at least one/);
});
test("old boards become one canvas", () => {
  const saved = {
    steps: [
      { id: "x", elements: [] },
      { id: "y", elements: [] },
    ],
  };
  const w = new World(upgrade(saved as unknown as Board, counting()));
  assert.equal(w.board.scenes.length, 1);
  assert.ok(w.board.steps.every((s) => s.scene === w.board.scenes[0].id));
});
test("timing decides when each change happens; labels and attached arrows follow their shape", () => {
  const w = setup(),
    s2 = w.addStep();
  w.edit(s2, {
    update: [
      { id: "a", y: 100 },
      { id: "b", y: 100 },
    ],
    create: [{ id: "c", type: "rectangle", x: 0, y: 400, text: "C" }],
  });
  const p = w.first.elements;
  assert.deepEqual(
    schedule(p, w.step(s2)).tracks.map((k) => k.id),
    ["a", "b", "c"],
  );
  w.do({
    type: "set-step",
    id: s2,
    set: {
      timing: { a: { at: 0.5, dur: 0.5 }, b: { at: 0, dur: 0.5 }, c: { at: 0, dur: 0.1 } },
    },
  });
  const at = (t: number, id: string) => pick(frame(p, w.step(s2), t), id);
  assert.equal(at(0.5, "a").y, 0);
  assert.equal(at(0.5, "b").y, 100);
  assert.ok(at(0.2, "c-label"));
  assert.equal(at(0.75, "a").y, 50);
  w.do({ type: "set-step", id: s2, set: { timing: null } });
  assert.equal(
    schedule(p, w.step(s2)).tracks.some((k) => k.custom),
    false,
  );
});

test("canvases file into folders, and removing a folder keeps them", () => {
  const w = setup(),
    a = w.board.scenes[0].id;
  w.do({ type: "add-folder", name: "F" });
  const f = w.board.folders[0].id;
  w.do({ type: "add-canvas", afterId: a, set: { folder: f } });
  const b = w.board.scenes[1].id;
  w.do({ type: "add-canvas", afterId: b });
  const c = w.board.scenes[2];
  assert.equal(c.folder, f);
  w.do({ type: "set-canvas", id: a, set: { folder: f, before: c.id } });
  assert.deepEqual(w.ids("scenes"), [b, a, c.id]);
  assert.equal(w.board.steps[1].scene, a);
  assert.throws(() => w.do({ type: "set-canvas", id: a, set: { folder: "nope" } }), /No folder/);
  const [what] = removedBy(w.do({ type: "remove-canvas", id: a }));
  w.do({ type: "remove-folder", id: f });
  w.do({ type: "restore", what });
  assert.equal(w.board.scenes.length, 3);
  assert.ok(w.board.scenes.every((s) => s.folder === null));
});
test("stacking order stays valid, and sending something to the back sticks", () => {
  const w = setup(),
    keys = () => w.first.elements.map((e) => e.index),
    toBack = (id: string) =>
      w.do({ type: "draw", stepId: w.first.id, elements: [{ ...get(w.first, id), index: "Zz" }] });
  assert.ok(keys().every(Boolean));
  assert.deepEqual(keys(), [...new Set(keys())].sort());
  toBack("b");
  assert.equal(w.first.elements[0].id, "b");
  toBack("a");
  assert.deepEqual(keys(), [...new Set(keys())].sort());
});
test("plain ink reads on any fill, chosen colours stay, and undo still works after ink changes", () => {
  const w = setup(),
    before = w.board,
    c = (id: string) => get(w.first, id).strokeColor;
  assert.equal(c("a-label"), LIGHT);
  assert.equal(c("ab"), LIGHT);
  const events = w.edit(w.first.id, {
    update: [{ id: "a", fill: "#ffd43b" }],
    create: [
      { id: "t", type: "text", x: 20, y: 10, text: "on" },
      { id: "red", type: "text", x: 0, y: 500, text: "r", color: "#ff0000" },
    ],
  });
  assert.equal(c("a-label"), DARK);
  assert.equal(c("t"), DARK);
  assert.equal(c("red"), "#ff0000");
  assert.ok(events.some((e) => e.type === "inked" && e.elements.some((x) => x.id === "a-label")));
  const back = w.do({ type: "take-back", batch: batchOf(before, events) }).at(-1);
  assert.deepEqual(back, { type: "taken-back", kept: 0 });
  assert.equal(get(w.first, "a").backgroundColor, "transparent");
  assert.equal(c("a-label"), LIGHT);
});
test("old light boards are recoloured once", () => {
  const { look: _, ...light } = structuredClone(setup().board);
  const paint = (b: Partial<Board> & Pick<Board, "steps">) => {
    pick(b.steps[0].elements as El[], "a").backgroundColor = "#ffec99";
    return upgrade(b, counting(1000));
  };
  const once = paint(light);
  assert.equal(get(once.steps[0], "a").backgroundColor, "#ffd43b");
  assert.equal(get(paint(structuredClone(once)).steps[0], "a").backgroundColor, "#ffec99");
});
