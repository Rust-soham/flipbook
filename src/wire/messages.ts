/**
 * What the server and the open pages say to each other between requests.
 * @module
 */
import type { Box, El, Files, Folder, Patch, Scene, Step, Take } from "../domain/model.ts";

/** Sent from the server to every open page. */
export type ServerEvent = { reply?: string } & (
  | { type: "build"; build: string }
  /** Steps that did not change are only named: a big board is tens of megabytes. */
  | { type: "steps"; folders: Folder[]; scenes: Scene[]; steps: (Step | string)[] }
  | ({ type: "patch"; from?: string } & Patch)
  | { type: "files"; files: Files }
  | { type: "takes"; takes: Record<string, Take> }
  | AgentEvent
  | ShowEvent
  | Question
);
/** An agent changed the drawing. `id` is what "undo-agent" takes. */
export interface AgentEvent {
  type: "agent";
  id: string;
  stepId: string;
  note: string;
  steps: string[];
  touched: string[];
}
/** An agent wants the person to look at something, or to watch it play. */
export interface ShowEvent {
  type: "show";
  stepId: string;
  view: Box | null;
  play: "step" | "canvas" | "folder" | null;
}
/** Things only a browser can do for an agent. */
export type Question =
  | { type: "sheet"; steps: string[] }
  | { type: "look"; stepId: string; t: number }
  | { type: "mermaid"; code: string; x: number; y: number };
/** The answer to a Question. `reply` says to which one. */
export interface Answer {
  reply: string;
  png?: string;
  elements?: El[];
  error?: string;
}
