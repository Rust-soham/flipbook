/**
 * What open pages have to hear about events. Drawings travel as small patches; anything else sends the list of steps again.
 * @module
 */
import type { Event } from "../domain/language.ts";
import type { Board, El } from "../domain/model.ts";
import type { ServerEvent } from "../wire/messages.ts";

type Kind = "drawing" | "steps" | "files" | "takes" | "nothing";
const KIND: Record<Event["type"], Kind> = {
  drawn: "drawing",
  inked: "drawing",
  "step-added": "steps",
  "step-changed": "steps",
  "step-removed": "steps",
  "canvas-added": "steps",
  "canvas-changed": "steps",
  "canvas-moved": "steps",
  "canvas-removed": "steps",
  "folder-added": "steps",
  "folder-changed": "steps",
  "folder-removed": "steps",
  "files-added": "files",
  "take-changed": "takes",
  "taken-back": "steps",
};
/** `board` is how the events left it. `from` is the tab that asked, which already shows its own drawing. */
export const newsOf = (events: readonly Event[], board: Board, from?: string): ServerEvent[] => {
  const kinds = new Set(events.map((e) => KIND[e.type])),
    news: ServerEvent[] = [];
  for (const e of events) if (e.type === "files-added") news.push({ type: "files", files: e.files });
  if (kinds.has("takes")) news.push({ type: "takes", takes: board.takes ?? {} });
  if (kinds.has("steps")) {
    const { folders, scenes, steps } = board;
    news.push({ type: "steps", folders, scenes, steps });
  } else {
    const patches = new Map<string, Map<string, El>>();
    for (const e of events) {
      if (e.type !== "drawn" && e.type !== "inked") continue;
      const patch = patches.get(e.stepId) ?? new Map<string, El>();
      for (const el of e.elements) patch.set(el.id, el);
      patches.set(e.stepId, patch);
    }
    for (const [stepId, els] of patches)
      news.push({ type: "patch", ...(from && { from }), stepId, elements: [...els.values()] });
  }
  return news;
};
