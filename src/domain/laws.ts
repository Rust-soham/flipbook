/**
 * What must be true of every board, whatever happened to it. The tests check this after thousands of random changes.
 * @module
 */
import type { Board } from "./model.ts";
import { SHAPES } from "./shapes.ts";

type Law = (board: Board) => boolean;
const unique = (ids: string[]) => new Set(ids).size === ids.length;

/** Each law by the sentence that states it. */
export const LAWS: Record<string, Law> = {
  "there is always a canvas and a step": (b) => b.scenes.length > 0 && b.steps.length > 0,
  "every id is used once": (b) => unique([...b.folders, ...b.scenes, ...b.steps].map((x) => x.id)),
  "every canvas has a step": (b) => b.scenes.every((c) => b.steps.some((s) => s.scene === c.id)),
  "every step is in a canvas": (b) => b.steps.every((s) => b.scenes.some((c) => c.id === s.scene)),
  "a canvas is in a folder that exists, or in none": (b) =>
    b.scenes.every((c) => c.folder === null || b.folders.some((f) => f.id === c.folder)),
  "a folder is in a folder that exists, or in none, and never inside itself": (b) =>
    b.folders.every((f) => {
      const seen = new Set<string>();
      for (let at: string | null = f.id; at;) {
        const here = b.folders.find((x) => x.id === at);
        if (!here || seen.has(at)) return false;
        seen.add(at);
        at = here.parent;
      }
      return true;
    }),
  "steps follow the order of their canvases": (b) => {
    const places = b.steps.map((s) => b.scenes.findIndex((c) => c.id === s.scene));
    return places.every((p, i) => i === 0 || p >= places[i - 1]);
  },
  "elements appear once, stacked by strictly rising keys": (b) =>
    b.steps.every(
      ({ elements: els }) =>
        unique(els.map((e) => e.id)) &&
        els.every((e, i) => !!e.index && (i === 0 || e.index > els[i - 1].index!)),
    ),
  "a label belongs to a shape in the same step": (b) =>
    b.steps.every(({ elements }) =>
      elements.every(
        (e) =>
          e.isDeleted ||
          !e.containerId ||
          elements.some((x) => x.id === e.containerId && (SHAPES.includes(x.type) || x.type === "arrow")),
      ),
    ),
  "steps last between 0.1 and 20 seconds": (b) => b.steps.every((s) => s.dur >= 100 && s.dur <= 20_000),
};
/** The laws this board breaks. Always empty, unless there is a bug. */
export const brokenLaws = (board: Board) =>
  Object.entries(LAWS).flatMap(([name, holds]) => (holds(board) ? [] : [name]));
