import assert from "node:assert/strict";
import { test } from "node:test";
import { batchOf } from "../src/domain/history.ts";
import { upgrade } from "../src/domain/normal.ts";
import { pathOf, stepsInFolder } from "../src/domain/queries.ts";
import type { Command } from "../src/domain/language.ts";
import { newsOf } from "../src/server/news.ts";
import { build } from "../src/server/script.ts";
import { counting, World } from "./helpers.ts";

/** A course with two chapters, the second made first. Each folder holds a canvas named after it. */
const course = () => {
  const w = new World(),
    add = (name: string, parent: string | null) => {
      w.do({ type: "add-folder", name, parent });
      const { id } = w.board.folders.at(-1)!;
      w.do({ type: "add-canvas", set: { name, folder: id } });
      return id;
    };
  const top = add("Course", null),
    two = add("Two", top),
    one = add("One", top);
  return { w, top, one, two };
};
const plays = (w: World, folder: string) =>
  stepsInFolder(w.board, folder).map((s) => w.board.scenes.find((c) => c.id === s.scene)!.name);

test("a folder plays its own canvases, then its folders in order", () => {
  const { w, top, one, two } = course();
  assert.deepEqual(plays(w, top), ["Course", "Two", "One"]);
  w.do({ type: "set-folder", id: one, set: { before: two } });
  assert.deepEqual(plays(w, top), ["Course", "One", "Two"]);
  assert.deepEqual(plays(w, one), ["One"]);
});
test("a folder cannot go inside itself, or inside one that is not there", () => {
  const { w, top, one } = course();
  for (const parent of [top, one])
    assert.throws(() => w.do({ type: "set-folder", id: top, set: { parent } }), /inside itself/);
  assert.throws(() => w.do({ type: "set-folder", id: one, set: { parent: "nope" } }), /No folder/);
});
test("removing a folder moves what is in it up one level", () => {
  const { w, top, one } = course();
  w.do({ type: "add-folder", name: "Part", parent: one });
  const part = w.board.folders.at(-1)!.id;
  w.do({ type: "remove-folder", id: one });
  assert.deepEqual(
    pathOf(w.board, part).map((f) => f.name),
    ["Course", "Part"],
  );
  assert.equal(w.board.scenes.find((s) => s.name === "One")?.folder, top);
});
test("a script files a canvas by path, reuses the folders, and can be taken back", () => {
  const { w, one } = course(),
    before = w.board,
    { api, finish } = build(w.board) as { api: any; finish: () => any[] };
  for (const [name, folder] of [
    ["a", ["Course", "One"]],
    ["b", ["Course", "Three", "Part"]],
    ["c", ["Course", "Three", "Part"]],
    ["d", "One"],
  ] as const) {
    api.canvas(name, { folder });
    api.step("s");
    api.box(name);
  }
  const events = w.do({ type: "run-script", ops: finish() }),
    home = (name: string) => w.board.scenes.find((s) => s.name === name)!.folder;
  assert.equal(home("a"), one);
  assert.equal(home("d"), one);
  assert.equal(home("b"), home("c"));
  assert.deepEqual(
    pathOf(w.board, home("b")).map((f) => f.name),
    ["Course", "Three", "Part"],
  );
  w.do({ type: "take-back", batch: batchOf(before, events) });
  assert.deepEqual(w.board.folders, before.folders);
});
test("folders saved before they could be nested are at the top", () => {
  const { w } = course(),
    old = { ...w.board, folders: [{ id: "f", name: "Old" }], scenes: [], steps: [w.first] };
  assert.equal(upgrade(old as any, counting()).folders[0].parent, null);
});
test("pages get changed steps in full, and only the names of the others", () => {
  const { w, one } = course(),
    before = w.board,
    news = (command: Command) => {
      const [n] = newsOf(w.do(command), w.board);
      assert.ok(n.type === "steps");
      return n.steps;
    };
  assert.deepEqual(news({ type: "set-folder", id: one, set: { name: "1" } }), w.ids("steps"));
  const id = before.steps[1].id,
    full = news({ type: "set-step", id, set: { name: "new" } }).filter((s) => typeof s !== "string");
  assert.deepEqual(full, [w.step(id)]);
  const added = news({ type: "add-step", afterId: id });
  assert.equal(added.length, before.steps.length + 1);
  assert.equal(added.filter((s) => typeof s !== "string").length, 1);
});
