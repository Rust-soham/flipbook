/**
 * The normal form of a board: how new, old and foreign steps are brought into shape.
 * @module
 */
import { generateKeyBetween } from "fractional-indexing";
import { inked, recolor } from "./colour.ts";
import type { Fresh, StepOptions } from "./language.ts";
import type { Board, El, Step } from "./model.ts";

/** A step with nothing in it. */
export const blankStep = (id: string, scene: string, o: StepOptions = {}): Step => ({
  id,
  scene,
  name: o.name ?? "",
  dur: o.dur ?? 1200,
  order: o.order ?? "sequence",
  bends: {},
  timing: {},
  camera: null,
  elements: [],
});
/** What someone sees the first time: one canvas with one empty step. */
export const newBoard = (fresh: Fresh): Board => {
  const id = fresh.id();
  return {
    folders: [],
    scenes: [{ id, name: "", folder: null }],
    steps: [blankStep(fresh.id(), id)],
    files: {},
    look: "dark",
  };
};
/** Replaces the elements with the same id, and adds the others on top. */
export const put = (elements: El[], changes: El[]) => {
  const news = new Map(changes.map((e) => [e.id, e]));
  const replaced = elements.map((e) => {
    const n = news.get(e.id);
    news.delete(e.id);
    return n ?? e;
  });
  return [...replaced, ...news.values()];
};
/** Stacking order with valid keys, so Excalidraw has nothing to repair (and report as an edit) when a step opens. */
export const tidy = (elements: El[]): El[] => {
  // Elements without a key go last; sorting keeps the order of equals.
  const sorted = elements.toSorted((a, b) => {
    if (a.index && b.index) return a.index < b.index ? -1 : a.index > b.index ? 1 : 0;
    return a.index ? -1 : b.index ? 1 : 0;
  });
  let last: string | null = null;
  return sorted.map((e, i) => {
    let index = e.index;
    if (!index || (last && index <= last)) {
      const next = sorted.slice(i + 1).find((x) => x.index && (!last || x.index > last));
      index = generateKeyBetween(last, next?.index ?? null);
    }
    last = index;
    return index === e.index ? e : { ...e, index };
  });
};
/** Steps follow the order of their canvases. */
export const inOrder = (board: Board): Board => {
  const place = new Map(board.scenes.map((s, i) => [s.id, i]));
  return { ...board, steps: board.steps.toSorted((a, b) => place.get(a.scene)! - place.get(b.scene)!) };
};
/** Bring a step into the form the laws ask for: valid stacking keys, and readable ink. */
export const normalStep = (step: Step, fresh: Fresh): Step => {
  const elements = tidy(step.elements);
  return { ...step, timing: step.timing ?? {}, elements: put(elements, inked(elements, fresh.nonce)) };
};
/** Boards saved by older versions: before canvases existed, before folders, before folders in folders, and before the page was dark. */
export const upgrade = (saved: Partial<Board> & Pick<Board, "steps">, fresh: Fresh): Board => {
  let { scenes = [], steps } = saved;
  if (!scenes.length) {
    const id = fresh.id();
    scenes = [{ id, name: "", folder: null }];
    steps = steps.map((s) => ({ ...s, scene: id }));
  }
  return {
    ...saved,
    files: saved.files ?? {},
    folders: (saved.folders ?? []).map((f) => ({ ...f, parent: f.parent ?? null })),
    scenes: scenes.map((s) => ({ ...s, folder: s.folder ?? null })),
    steps: steps.map((s) =>
      normalStep(saved.look === "dark" ? s : { ...s, elements: recolor(s.elements) }, fresh),
    ),
    look: "dark",
  };
};
