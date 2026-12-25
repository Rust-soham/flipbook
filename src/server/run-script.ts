/**
 * Runs an agent's script and finds the drawings and pictures it asks for. Where the script runs is up to the runner.
 * @module
 */
import { messageOf, Problem } from "../domain/problem.ts";
import type { Board, Files, Picture } from "../domain/model.ts";
import type { Stamp } from "../domain/stamp.ts";
import type { Library } from "./library.ts";
import { pictureFrom } from "./media.ts";
import type { Runner } from "./runner.ts";

/** A script may ask for more drawings after it got some, but not forever. */
const ROUNDS = 4,
  MAX_STAMPS = 40,
  MAX_PICTURES = 40;
/**
 * Run a script against a copy of the board. It cannot fetch anything, so when it asks for library drawings
 * or pictures, those are found here and the script runs again from the start.
 *
 * @param runner Runs the script, locked in.
 * @param media The folder where pictures are kept.
 * @returns What the script wants to change. Nothing has been changed yet.
 * @throws Problem with the script's own error and the line it is on.
 */
export const runScript = async (
  runner: Runner,
  doc: Board,
  code: string,
  library: Library,
  media: string,
) => {
  const { folders, scenes, steps } = doc,
    stamps: Record<string, Stamp> = {},
    pictures: Record<string, Picture> = {},
    credits = new Set<string>();
  const run = () => runner({ doc: { folders, scenes, steps }, code, stamps, pictures });
  let result = await run();
  for (let i = 0; "needs" in result; i++) {
    if (Object.keys(pictures).length + result.wants.length > MAX_PICTURES)
      throw new Problem(`Use at most ${MAX_PICTURES} pictures in one script. Nothing was changed.`);
    if (i === ROUNDS || Object.keys(stamps).length + result.needs.length > MAX_STAMPS)
      throw new Problem(
        `The script uses too many library drawings (at most ${MAX_STAMPS}). Nothing was changed.`,
      );
    for (const name of result.needs) {
      const { stamp, credit } = await library.find(name);
      stamps[name] = stamp;
      credits.add(credit);
    }
    await Promise.all(
      result.wants.map(async (link) => {
        try {
          pictures[link] = await pictureFrom(link, media);
        } catch (e) {
          throw new Problem(`${link}: ${messageOf(e)} Nothing was changed.`);
        }
      }),
    );
    result = await run();
  }
  if ("error" in result) {
    const log = result.logs.length ? `\nLog:\n${result.logs.join("\n")}` : "";
    throw new Problem(`${result.error} Nothing was changed.${log}`);
  }
  if (credits.size) result.logs.push(`Library drawings: ${[...credits].join("; ")}`);
  // Excalidraw keeps pictures apart from the drawing. Ours stay files: only their address goes on the board.
  const files: Files = Object.fromEntries(
    Object.values(pictures).map(({ file, type }) => [
      file,
      { id: file, mimeType: type, dataURL: `/api/media/${file}`, created: Date.now() },
    ]),
  );
  return { ...result, files };
};
