/**
 * Questions about a board. None of them change it.
 * @module
 */
import { fail } from "./problem.ts";
import type { Board, El, Folder, Step } from "./model.ts";

/**
 * The step with this id.
 *
 * @throws Problem that lists the steps there are.
 */
export const stepOf = (board: Board, id: string) =>
  board.steps.find((s) => s.id === id) ??
  fail(`No step "${id}". Steps: ${board.steps.map((s) => s.id).join(", ")}`);
/**
 * The canvas with this id.
 *
 * @throws Problem that lists the canvases there are.
 */
export const canvasOf = (board: Board, id: string) =>
  board.scenes.find((s) => s.id === id) ??
  fail(`No scene "${id}". Scenes: ${board.scenes.map((s) => s.id).join(", ")}`);
/**
 * The folder with this id.
 *
 * @throws Problem that lists the folders there are.
 */
export const folderOf = (board: Board, id: string) =>
  board.folders.find((f) => f.id === id) ??
  fail(`No folder "${id}". Folders: ${board.folders.map((f) => f.id).join(", ") || "none"}`);
/** The steps of a canvas, in order. */
export const stepsIn = (board: Board, canvas: string) => board.steps.filter((s) => s.scene === canvas);
/** The folders right inside this one, or at the top. */
export const foldersIn = (board: Pick<Board, "folders">, parent: string | null) =>
  board.folders.filter((f) => f.parent === parent);
/** A folder and the ones it is in, from the top down. Empty for no folder. */
export const pathOf = (board: Pick<Board, "folders">, id: string | null | undefined): Folder[] => {
  const here = board.folders.find((f) => f.id === id);
  return here ? [...pathOf(board, here.parent), here] : [];
};
/** Every canvas of a folder in the order it plays: its own, then those of the folders inside it. */
export const canvasesUnder = (board: Pick<Board, "folders" | "scenes">, folder: string): Board["scenes"] => [
  ...board.scenes.filter((s) => s.folder === folder),
  ...foldersIn(board, folder).flatMap((f) => canvasesUnder(board, f.id)),
];
/** Every step of a folder, in the order it plays. */
export const stepsInFolder = (board: Board, folder: string) =>
  canvasesUnder(board, folder).flatMap((s) => stepsIn(board, s.id));
/**
 * The folder an agent means, made if it is not there.
 *
 * @param where A name or id, wherever that folder is; or a path of names from the top down.
 * @param make Adds a folder and returns it.
 */
export const folderAt = (
  folders: () => Folder[],
  where: string | string[],
  make: (name: string, parent: string | null) => Folder,
): Folder => {
  if (typeof where === "string")
    return folders().find((f) => f.id === where || f.name === where) ?? make(where, null);
  let at: Folder | undefined;
  for (const name of where) {
    const parent: string | null = at?.id ?? null;
    at =
      folders().find((f) => f.parent === parent && (f.name === name || f.id === name)) ?? make(name, parent);
  }
  return at ?? fail("A folder path needs at least one name.");
};
/** The drawing a step animates from: the step before it, or an empty canvas at the start of a scene. */
export const prevOf = (steps: Step[], i: number): El[] =>
  i > 0 && steps[i - 1].scene === steps[i].scene ? steps[i - 1].elements : [];
