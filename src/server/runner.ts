/**
 * The one thing the app needs to know about running an agent's script. How it is locked away is up to each runner:
 * runner-node.ts uses a Node process, and another host would bring its own.
 * @module
 */
import type { Op } from "../domain/language.ts";
import type { Board, Picture } from "../domain/model.ts";
import type { Stamp } from "../domain/stamp.ts";

/** A script and everything it may see. It cannot fetch anything itself. */
export type Job = {
  doc: Pick<Board, "folders" | "scenes" | "steps">;
  code: string;
  stamps: Record<string, Stamp>;
  pictures: Record<string, Picture>;
};
/** A list of changes, what went wrong, or the drawings and pictures to run it again with. */
export type Answer =
  { ops: Op[]; logs: string[] } | { error: string; logs: string[] } | { needs: string[]; wants: string[] };
/** Runs untrusted code: no files, no network, no other programs, and not for long. */
export type Runner = (job: Job) => Promise<Answer>;
