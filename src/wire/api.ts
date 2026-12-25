/**
 * Every request the page and the agent tools can make, as path -> [what goes in, what comes out].
 * The page, the server and the MCP tools all use this list, so none of them can drift from the others.
 * @module
 */
import type { FolderOptions, SceneOptions, StepOptions } from "../domain/language.ts";
import type { brief } from "../domain/shapes.ts";
import type {
  Box,
  Edits,
  El,
  Files,
  Folder,
  Media,
  Removed,
  Scene,
  Slot,
  Step,
  Take,
} from "../domain/model.ts";
import type { Answer } from "./messages.ts";

type Ok = { ok: true };
type Id = { id: string };
type Brief = ReturnType<typeof brief>;
/** Where an agent points the camera: at elements by id, at a box, or nowhere. */
type Aim = { focus?: string[]; camera?: Box | null };
type StepLook = Pick<StepOptions, "dur" | "order" | "bends" | "timing"> & Aim;
type Noted = { note?: string };
/** What an agent hears after a script. */
export interface RunResult {
  ms: number;
  steps: { id: string; canvas: string | undefined; n: number }[];
  /** What check() found in the steps it touched. */
  problems: string[];
  log?: string[];
  png?: string;
  /** Why there is no picture, when one was asked for. */
  look?: string;
}

/** Every POST request: path -> [input, output]. */
export interface Api {
  /* the page */
  human: [{ client: string; stepId: string; elements: El[] }, Ok];
  presence: [{ stepId: string; selection: string[] }, Ok];
  files: [{ files: Files }, Ok];
  "step/add": [StepOptions & { afterId?: string }, Id];
  "step/set": [StepOptions & Aim & Id, Ok];
  "step/remove": [Id, { undo: string }];
  "scene/add": [
    StepOptions & SceneOptions & { afterId?: string; stepName?: string },
    Id & { stepId: string },
  ];
  "scene/set": [SceneOptions & Id, Ok];
  "scene/remove": [Id, { undo: string }];
  "scene/insert": [Removed, Ok];
  "folder/add": [{ name?: string; parent?: string | null }, Id];
  "folder/set": [FolderOptions & Id, Ok];
  "folder/remove": [Id, Ok];
  restore: [Id, { stepId: string }];
  take: [{ key: string; take?: Take | null }, { old: Take | null }];
  "undo-agent": [Id, { kept: number }];
  reply: [Answer, Ok];
  embed: [{ url: string }, Media];
  /* agents */
  "agent/step": [
    { stepId: string },
    Omit<Step, "scene" | "elements"> & { problems: string[]; elements: Brief[] },
  ];
  "agent/edit": [Edits & Noted & { stepId: string }, Ok & { changed: string[]; problems: string[] }];
  "agent/add-step": [
    Edits & Noted & StepLook & { afterStepId?: string; name?: string },
    { stepId: string; problems: string[] },
  ];
  "agent/add-canvas": [
    Edits &
      Noted &
      StepLook & { afterCanvasId?: string; folder?: string | string[]; name?: string; stepName?: string },
    { canvasId: string; stepId: string; problems: string[] },
  ];
  "agent/mermaid": [{ stepId: string; code: string; x?: number; y?: number }, Ok & { elements: Brief[] }];
  "agent/run": [Noted & { code: string; look?: boolean }, RunResult];
  "agent/show": [
    {
      canvas?: string;
      step?: number;
      stepId?: string;
      focus?: string[];
      play?: "step" | "canvas" | "folder";
    },
    Ok,
  ];
  "agent/look": [{ canvas?: string; stepId?: string; t?: number }, { png: string }];
}
/** A path in the list. */
export type Path = keyof Api;
/** What a path takes. */
export type Input<P extends Path> = Api[P][0];
/** What a path answers. */
export type Output<P extends Path> = Api[P][1];

/** GET /api/agent/board */
export interface BoardSummary {
  human: { stepId: string | null; selection: string[]; canvasId: string | null };
  folders: Folder[];
  canvases: Scene[];
  steps: (Id &
    Pick<Step, "name" | "dur" | "order" | "bends"> & { n: number; canvas: string; elements: number })[];
  current: Id & { elements: Brief[] };
}
export type { Slot };
