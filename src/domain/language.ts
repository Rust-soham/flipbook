/**
 * The verbs: everything that can be asked of a board, and everything that can happen to it. Only data, no behaviour.
 *   Command: a wish. decide() turns it into events, or refuses it.
 *   Event:   a fact. evolve() turns a board into the next one.
 * Who carries them out (the server, the page, a script) is not known here.
 * @module
 */
import type { Box, Edits, El, Files, Folder, Patch, Removed, Scene, Slot, Step, Take } from "./model.ts";

/** What a caller may say about a new or existing step. */
export interface StepOptions {
  name?: string | null;
  dur?: number | null;
  order?: Step["order"] | null;
  bends?: Record<string, { x: number; y: number } | null>;
  /** null puts every change back on the automatic order. */
  timing?: Record<string, Slot | null> | null;
  camera?: Box | null;
}
/** What a caller may say about a canvas. `before` puts it in front of another one, or last when null. */
export interface SceneOptions {
  name?: string | null;
  folder?: string | null;
  before?: string | null;
  index?: number;
}

/** What a caller may say about a folder. `before` puts it in front of another one, or last when null. */
export interface FolderOptions {
  name?: string | null;
  parent?: string | null;
  before?: string | null;
}

/** Everything that can be asked of a board. */
export type Command =
  /** Put these elements in a step, and in later steps that still showed the old ones. */
  | { type: "draw"; stepId: string; elements: El[] }
  /** The same, in an agent's shorter words. */
  | { type: "edit"; stepId: string; edits: Edits }
  /** Add a copy of a step after it. Without `afterId`, after the last one. */
  | { type: "add-step"; afterId?: string; set?: StepOptions }
  | { type: "set-step"; id: string; set: StepOptions }
  | { type: "remove-step"; id: string }
  /** A canvas starts with one empty step. */
  | { type: "add-canvas"; afterId?: string; set?: SceneOptions; step?: StepOptions }
  | { type: "set-canvas"; id: string; set: SceneOptions }
  | { type: "remove-canvas"; id: string }
  | { type: "add-folder"; name?: string; parent?: string | null }
  | { type: "set-folder"; id: string; set: FolderOptions }
  /** What is in it moves up a level. */
  | { type: "remove-folder"; id: string }
  | { type: "restore"; what: Removed }
  | { type: "add-files"; files: Files }
  | { type: "set-take"; key: string; take: Take | null }
  /** Everything a script drew, in one go. */
  | { type: "run-script"; ops: Op[] }
  /** Undo what an agent did, except where someone has worked since. */
  | { type: "take-back"; batch: Batch };

/** Everything that can happen to a board. */
export type Event =
  | ({ type: "drawn" } & Patch)
  /** Plain ink changed shade to stay readable. Follows from a drawing; nobody asked for it. */
  | ({ type: "inked" } & Patch)
  /** `at` is the place in the list of all steps. */
  | { type: "step-added"; step: Step; at: number }
  | { type: "step-changed"; id: string; change: Partial<Omit<Step, "id" | "scene" | "elements">> }
  /** `at` is the place within its canvas. */
  | { type: "step-removed"; step: Step; at: number }
  | { type: "canvas-added"; canvas: Scene; at: number }
  | { type: "canvas-changed"; id: string; change: Partial<Omit<Scene, "id">> }
  | { type: "canvas-moved"; id: string; at: number }
  | { type: "canvas-removed"; canvas: Scene; at: number; steps: Step[] }
  | { type: "folder-added"; folder: Folder }
  | { type: "folder-changed"; id: string; change: Partial<Omit<Folder, "id">> }
  | { type: "folder-moved"; id: string; at: number }
  | { type: "folder-removed"; folder: Folder }
  | { type: "files-added"; files: Files }
  | { type: "take-changed"; key: string; take: Take | null }
  /** `kept` parts were left alone because someone had worked on them. */
  | { type: "taken-back"; kept: number };

/** One thing a script did. It names its own new ids, so later lines can refer to them. */
export type Op =
  | { op: "folder"; folder: Folder }
  | { op: "scene"; scene: Scene; after?: string }
  | { op: "drop"; sceneId: string }
  | { op: "step"; step: Partial<Step> & { id: string; scene: string; elements: El[] }; after?: string }
  | { op: "edit"; stepId: string; elements: El[]; camera?: Box | null };

/** One element an agent changed, with what is needed to take it back. */
export interface Undo {
  stepId: string;
  id: string;
  before: El | undefined;
  /** The version the agent left. Any other version means someone has been here since. */
  version: number;
}
/** What an agent did in one go. */
export interface Batch {
  undo: Undo[];
  added?: string[];
  folders?: string[];
  removed?: Removed[];
  /** Steps a person has drawn in since. */
  touched?: Set<string>;
}

/** The only thing decisions need from outside: what cannot be worked out. Tests pass their own, so they repeat exactly. */
export interface Fresh {
  id: () => string;
  nonce: () => number;
  now: () => number;
}
