import assert from "node:assert/strict";
import { decide } from "../src/domain/decide.ts";
import { evolve } from "../src/domain/evolve.ts";
import type { Command, Event, Fresh } from "../src/domain/language.ts";
import { brokenLaws } from "../src/domain/laws.ts";
import type { Board, Box, Edits, El, Step } from "../src/domain/model.ts";
import { newBoard } from "../src/domain/normal.ts";

/** Ids and marks that repeat exactly, so a decision can be compared with itself. */
export const counting = (from = 0): Fresh => {
  let n = from;
  return { id: () => `id${++n}`, nonce: () => ++n, now: () => 0 };
};
/** Any change to it, at any depth, is an error. */
export const frozen = <T>(v: T): T => {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v)) frozen(x);
  }
  return v;
};
/** A board to give commands to. Boards are frozen and the laws are checked after every one. */
export class World {
  readonly fresh = counting();
  board: Board;
  constructor(board?: Board) {
    this.board = frozen(board ?? newBoard(this.fresh));
  }
  do(command: Command): Event[] {
    const events = decide(this.board, command, this.fresh);
    this.board = frozen(events.reduce(evolve, this.board));
    assert.deepEqual(brokenLaws(this.board), [], `after ${command.type}`);
    return events;
  }
  edit(stepId: string, edits: Edits) {
    return this.do({ type: "edit", stepId, edits });
  }
  /** Adds a copy of the last step and returns its id. */
  addStep() {
    const e = this.do({ type: "add-step" }).find((x) => x.type === "step-added");
    assert.ok(e);
    return e.step.id;
  }
  step(id: string) {
    const s = this.board.steps.find((x) => x.id === id);
    assert.ok(s, `no step "${id}"`);
    return s;
  }
  get first() {
    return this.board.steps[0];
  }
  ids(what: "steps" | "scenes") {
    return this.board[what].map((x) => x.id);
  }
}

/** The element with this id; the test fails when there is none. */
export const pick = (els: El[], id: string): El => {
  const e = els.find((x) => x.id === id && !x.isDeleted);
  assert.ok(e, `no element "${id}"`);
  return e;
};
export const get = (s: Step, id: string) => pick(s.elements, id);
export const has = (s: Step, id: string) => s.elements.some((x) => x.id === id && !x.isDeleted);
export const step = (id: string, camera: Box | null = null): Step => ({
  id,
  scene: "s",
  name: "",
  dur: 500,
  order: "sequence",
  bends: {},
  timing: {},
  camera,
  elements: [],
});
