import assert from "node:assert/strict";
import { test } from "node:test";
import { INDENT, landingOf, type Kind, type Row } from "../src/page/landing.ts";

/** Rows of 20, from the top: "a", or "a.b" for b inside a. Canvases are in capitals. */
const rows = (names: string, own = ""): Row[] =>
  names.split(" ").map((path, i) => {
    const way = path.split("."),
      id = way.at(-1)!;
    return {
      kind: id === id.toUpperCase() ? "scene" : "folder",
      id,
      parent: way.at(-2) ?? null,
      depth: way.length - 1,
      top: i * 20,
      bottom: i * 20 + 20,
      own: !!own && way.includes(own),
    };
  });
const land = (list: Row[], y: number, kind: Kind, depth = 0, levels = 0) => {
  const l = landingOf(list, { kind, depth, shift: levels * INDENT }, y);
  return l && [l.parent, l.before, "folder" in l.mark ? "inside" : l.mark.depth];
};

test("a folder goes inside only when aimed at a name; the edges are gaps on its own level", () => {
  const l = rows("one two three", "three");
  assert.deepEqual(land(l, 10, "folder"), ["one", null, "inside"]);
  assert.deepEqual(land(l, 2, "folder"), [null, "one", 0]);
  assert.deepEqual(land(l, 18, "folder"), [null, "two", 0]);
  assert.deepEqual(land(l, 22, "folder"), [null, "two", 0]);
});
test("a gap at the end of a folder keeps the level, until the pointer moves sideways", () => {
  // course holds x and y; "last" is being moved, and "z" is next to the course.
  const l = rows("course course.x course.y z last", "last");
  assert.deepEqual(land(l, 58, "folder", 0), [null, "z", 0]);
  assert.deepEqual(land(l, 58, "folder", 0, 1), ["course", null, 1]);
  assert.deepEqual(land(l, 58, "folder", 0, 5), ["course", null, 1]);
  // Between x and y there is only one level.
  assert.deepEqual(land(l, 39, "folder", 0), ["course", "y", 1]);
});
test("a chapter leaves its course by moving left, from where it is", () => {
  const l = rows("course course.x course.y", "y");
  assert.deepEqual(land(l, 50, "folder", 1), ["course", "y", 1]);
  assert.deepEqual(land(l, 50, "folder", 1, -1), [null, null, 0]);
});
test("an only child stays where it is until it is moved", () => {
  const l = rows("one one.in two", "in");
  assert.deepEqual(land(l, 30, "folder", 1), ["one", "in", 1]);
  assert.deepEqual(land(l, 30, "folder", 1, -1), [null, "two", 0]);
});
test("nothing lands in itself, and far below everything is the top level", () => {
  const l = rows("one one.in two", "one");
  assert.deepEqual(land(l, 30, "folder"), [null, "one", 0]); // in front of itself: it stays
  assert.deepEqual(land(l, 100, "folder", 1), [null, null, 0]);
  assert.equal(land(rows("one", "one"), 5, "folder"), null);
});
test("a canvas goes before or after another, or into the folder it is over", () => {
  const l = rows("A f f.B f.C g D", "D");
  assert.deepEqual(land(l, 5, "scene"), [null, "A", 0]);
  assert.deepEqual(land(l, 15, "scene"), [null, null, 0]);
  assert.deepEqual(land(l, 30, "scene"), ["f", "B", "inside"]);
  assert.deepEqual(land(l, 55, "scene"), ["f", "C", 1]);
  assert.deepEqual(land(l, 75, "scene"), ["f", null, 1]);
  assert.deepEqual(land(l, 90, "scene"), ["g", null, "inside"]);
  assert.deepEqual(land(l, 200, "scene"), [null, null, 0]);
});
