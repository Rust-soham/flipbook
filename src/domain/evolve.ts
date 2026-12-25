/**
 * What has happened to a board, applied to it. Never refuses and never changes the board it is given.
 * @module
 */
import type { Event } from "./language.ts";
import type { Board, Step } from "./model.ts";
import { inOrder, put, tidy } from "./normal.ts";

const change = <T extends { id: string }>(list: T[], id: string, by: (x: T) => T) =>
  list.map((x) => (x.id === id ? by(x) : x));
const without = <T extends { id: string }>(list: T[], id: string) => list.filter((x) => x.id !== id);

/**
 * Apply one event.
 *
 * @returns The next board. Parts the event does not touch are the same objects as before.
 */
export const evolve = (board: Board, e: Event): Board => {
  switch (e.type) {
    case "drawn":
    case "inked": {
      const draw = (s: Step): Step => ({ ...s, elements: tidy(put(s.elements, e.elements)) });
      return { ...board, steps: change(board.steps, e.stepId, draw) };
    }
    case "step-added":
      return inOrder({ ...board, steps: board.steps.toSpliced(e.at, 0, e.step) });
    case "step-changed":
      return { ...board, steps: change(board.steps, e.id, (s) => ({ ...s, ...e.change })) };
    case "step-removed":
      return { ...board, steps: without(board.steps, e.step.id) };
    case "canvas-added":
      return { ...board, scenes: board.scenes.toSpliced(e.at, 0, e.canvas) };
    case "canvas-changed":
      return { ...board, scenes: change(board.scenes, e.id, (s) => ({ ...s, ...e.change })) };
    case "canvas-moved": {
      const moving = board.scenes.filter((s) => s.id === e.id);
      return inOrder({ ...board, scenes: without(board.scenes, e.id).toSpliced(e.at, 0, ...moving) });
    }
    case "canvas-removed":
      return {
        ...board,
        scenes: without(board.scenes, e.canvas.id),
        steps: board.steps.filter((s) => s.scene !== e.canvas.id),
      };
    case "folder-added":
      return { ...board, folders: [...board.folders, e.folder] };
    case "folder-changed":
      return { ...board, folders: change(board.folders, e.id, (f) => ({ ...f, ...e.change })) };
    case "folder-moved": {
      const moving = board.folders.filter((f) => f.id === e.id);
      return { ...board, folders: without(board.folders, e.id).toSpliced(e.at, 0, ...moving) };
    }
    case "folder-removed": {
      const up = <T extends object>(x: T, key: keyof T) =>
        x[key] === e.folder.id ? { ...x, [key]: e.folder.parent } : x;
      return {
        ...board,
        folders: without(board.folders, e.folder.id).map((f) => up(f, "parent")),
        scenes: board.scenes.map((s) => up(s, "folder")),
      };
    }
    case "files-added":
      return { ...board, files: { ...board.files, ...e.files } };
    case "take-changed": {
      const { [e.key]: _, ...takes } = board.takes ?? {};
      return { ...board, takes: e.take ? { ...takes, [e.key]: e.take } : takes };
    }
    case "taken-back":
      return board;
    default:
      return e satisfies never;
  }
};
