/**
 * What events say about going back.
 * @module
 */
import { evolve } from "./evolve.ts";
import type { Batch, Event, Undo } from "./language.ts";
import type { Board, Removed } from "./model.ts";

/** What a removal took, ready for the "restore" command. */
export const removedBy = (events: readonly Event[]): Removed[] =>
  events.flatMap((e): Removed[] => {
    if (e.type === "step-removed") return [{ steps: [e.step], stepAt: e.at }];
    return e.type === "canvas-removed" ? [{ scenes: [e.canvas], sceneAt: e.at, steps: e.steps }] : [];
  });
/** Everything the "take-back" command needs to undo these events. */
export const batchOf = (before: Board, events: readonly Event[]): Batch => {
  const undo: Undo[] = [];
  let board = before;
  for (const e of events) {
    if (e.type === "drawn") {
      const step = board.steps.find((s) => s.id === e.stepId);
      for (const { id, version } of e.elements)
        undo.push({ stepId: e.stepId, id, before: step?.elements.find((x) => x.id === id), version });
    }
    if (e.type === "inked")
      for (const { id, version } of e.elements) {
        const u = undo.findLast((x) => x.stepId === e.stepId && x.id === id);
        if (u) u.version = version;
      }
    board = evolve(board, e);
  }
  return {
    undo,
    added: events.flatMap((e) => (e.type === "step-added" ? [e.step.id] : [])),
    folders: events.flatMap((e) => (e.type === "folder-added" ? [e.folder.id] : [])),
    removed: removedBy(events),
  };
};
