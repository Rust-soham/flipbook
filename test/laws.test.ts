// The laws, under fire: long random stories, where only the seed decides what happens.
import test from "node:test";
import assert from "node:assert/strict";
import { decide } from "../src/domain/decide.ts";
import { evolve } from "../src/domain/evolve.ts";
import { batchOf } from "../src/domain/history.ts";
import type { Command, Event } from "../src/domain/language.ts";
import type { Board, Removed } from "../src/domain/model.ts";
import { removedBy } from "../src/domain/history.ts";
import { Problem } from "../src/domain/problem.ts";
import { counting, World } from "./helpers.ts";

/** Repeatable random numbers (mulberry32). */
export const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const anyCommand = (b: Board, roll: () => number, cut: Removed[]): Command => {
  const one = <T>(l: readonly T[]) => l[Math.floor(roll() * l.length)],
    n = (most: number) => Math.round(roll() * most);
  const step = one(b.steps),
    canvas = one(b.scenes).id,
    folder = one([...b.folders.map((f) => f.id), null]),
    other = one([...b.folders.map((f) => f.id), null]),
    drawn = step.elements.filter((e) => !e.isDeleted && !e.containerId),
    el = drawn.length ? one(drawn) : undefined;
  const makers: (() => Command)[] = [
    () => ({
      type: "edit",
      stepId: step.id,
      edits: {
        create: [
          {
            id: `e${n(1e9)}`,
            type: "rectangle",
            x: n(900),
            y: n(900),
            text: one(["", "Hi"]),
            fill: one(["#ffd43b", "#39404f"]),
          },
          { id: `t${n(1e9)}`, type: "text", x: n(900), y: n(900), text: "words" },
        ],
      },
    }),
    () => ({ type: "edit", stepId: step.id, edits: el ? { update: [{ id: el.id, x: n(900) }] } : {} }),
    () => ({ type: "edit", stepId: step.id, edits: el ? { remove: [el.id] } : {} }),
    () => ({
      type: "draw",
      stepId: step.id,
      elements: el ? [{ ...el, y: n(900), index: one([el.index, null]) }] : [],
    }),
    () => ({ type: "add-step", afterId: one([step.id, undefined]), set: { name: "n", dur: n(40_000) } }),
    () => ({
      type: "set-step",
      id: step.id,
      set: {
        dur: n(40_000),
        bends: { [el?.id ?? "x"]: one([null, { x: n(9), y: n(9) }]) },
        timing: one([null, { [el?.id ?? "x"]: { at: roll() * 2, dur: roll() * 2 } }]),
      },
    }),
    () => ({ type: "remove-step", id: step.id }),
    () => ({
      type: "add-canvas",
      afterId: one([canvas, undefined]),
      set: { name: "c", folder: one([folder, undefined]) },
    }),
    () => ({
      type: "set-canvas",
      id: canvas,
      set: one([{ folder }, { before: one(b.scenes).id }, { before: null }, { index: n(9) }]),
    }),
    () => ({ type: "remove-canvas", id: canvas }),
    () => ({ type: "add-folder", name: "f", parent: folder }),
    () =>
      folder
        ? { type: "set-folder", id: folder, set: { parent: other, before: one([other, null, undefined]) } }
        : { type: "add-folder" },
    () =>
      folder ? { type: "remove-folder", id: folder } : { type: "set-canvas", id: canvas, set: { name: "x" } },
    () => ({ type: "restore", what: cut.pop() ?? {} }),
  ];
  return one(makers)();
};
/** Runs until `length` commands were given. Refusals are part of the story. */
const story = (
  seed: number,
  length: number,
  seen?: (w: World, before: Board, events: Event[], c: Command) => void,
) => {
  const roll = dice(seed),
    w = new World(),
    cut: Removed[] = [];
  let done = 0;
  for (let i = 0; i < length; i++) {
    const command = anyCommand(w.board, roll, cut),
      before = w.board;
    try {
      const events = w.do(command); // checks every law, on a frozen board
      if (command.type.startsWith("remove")) cut.push(...removedBy(events));
      done++;
      seen?.(w, before, events, command);
    } catch (e) {
      if (!(e instanceof Problem)) throw e;
      assert.equal(w.board, before, "a refusal changes nothing");
    }
  }
  return { w, done };
};

test("no random story breaks a law or changes a board in place", () => {
  let done = 0;
  for (let seed = 1; seed <= 40; seed++) done += story(seed, 60).done;
  assert.ok(done > 1500, `${done} commands went through`);
});
test("deciding is repeatable, and events survive being written down", () => {
  story(7, 80, (_, before, _events, command) => {
    const again = () => decide(before, command, counting(5000)),
      events = again();
    assert.deepEqual(again(), events);
    const read = JSON.parse(JSON.stringify(events)) as Event[];
    assert.deepEqual(
      JSON.parse(JSON.stringify(read.reduce(evolve, before))),
      JSON.parse(JSON.stringify(events.reduce(evolve, before))),
    );
  });
});
test("taking back an agent's change right away brings the drawing back", () => {
  const drawing = (b: Board) =>
    b.steps.map((s) => [
      s.id,
      s.elements.filter((e) => !e.isDeleted).map((e) => [e.id, e.x, e.y, e.strokeColor, e.text]),
    ]);
  let checked = 0;
  for (let seed = 100; seed < 120; seed++)
    story(seed, 40, (w, before, events, command) => {
      if (!["edit", "add-step", "add-canvas"].includes(command.type)) return;
      const back = new World(w.board);
      back.do({ type: "take-back", batch: batchOf(before, events) });
      assert.deepEqual(drawing(back.board), drawing(before), command.type);
      checked++;
    });
  assert.ok(checked > 100);
});
