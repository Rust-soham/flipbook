// Questions about a board. None of them change it.
import { fail } from "./problem.ts";
import type { Board, El, Step } from "./model.ts";

export const stepOf = (board: Board, id: string) =>
  board.steps.find((s) => s.id === id) ??
  fail(`No step "${id}". Steps: ${board.steps.map((s) => s.id).join(", ")}`);
export const canvasOf = (board: Board, id: string) =>
  board.scenes.find((s) => s.id === id) ??
  fail(`No scene "${id}". Scenes: ${board.scenes.map((s) => s.id).join(", ")}`);
export const folderOf = (board: Board, id: string) =>
  board.folders.find((f) => f.id === id) ??
  fail(`No folder "${id}". Folders: ${board.folders.map((f) => f.id).join(", ") || "none"}`);
export const stepsIn = (board: Board, canvas: string) => board.steps.filter((s) => s.scene === canvas);
/** Every step of a folder, in the order it plays. */
export const stepsInFolder = (board: Board, folder: string) =>
  board.scenes.filter((s) => s.folder === folder).flatMap((s) => stepsIn(board, s.id));
/** The drawing a step animates from: the step before it, or an empty canvas at the start of a scene. */
export const prevOf = (steps: Step[], i: number): El[] =>
  i > 0 && steps[i - 1].scene === steps[i].scene ? steps[i - 1].elements : [];
