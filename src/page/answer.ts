/**
 * Agents cannot see. When one asks for a picture or a Mermaid drawing, the server passes the question to a browser.
 * @module
 */
import { convertToExcalidrawElements, restoreElements } from "@excalidraw/excalidraw";
import { fitView, live, schedule } from "../domain/anim.ts";
import { poses } from "../domain/pose.ts";
import { prevOf } from "../domain/queries.ts";
import { messageOf } from "../domain/problem.ts";
import type { Board, Files, Step } from "../domain/model.ts";
import type { Answer, Question } from "../wire/messages.ts";
import { post } from "./api.ts";
import { bounds, boxesOf, fromExcalidraw, PAGE } from "./drawing.ts";
import { Canvas2d } from "./canvas2d.ts";
import { needs, prepare } from "./shapes.ts";
import { shot } from "./video.ts";

type Reply = Omit<Answer, "reply">;
type Ask<T extends Question["type"]> = Extract<Question, { type: T }>;
const png = (cv: HTMLCanvasElement) => cv.toDataURL("image/png").split(",")[1];

/** Several steps as one picture, each as the audience will see it. */
const sheet = async (ask: Ask<"sheet">, doc: Board): Promise<Reply> => {
  const steps = ask.steps
    .map((id) => doc.steps.find((s) => s.id === id))
    .filter((s): s is Step => s !== undefined);
  if (!steps.length) throw new Error("Those steps are gone.");
  const boxes = boxesOf(doc.steps),
    cols = steps.length === 1 ? 1 : steps.length <= 4 ? 2 : 3,
    W = steps.length === 1 ? 1280 : 640,
    H = (W * 9) / 16,
    gap = 6,
    bar = 26;
  const cv = Object.assign(document.createElement("canvas"), {
      width: cols * (W + gap) - gap,
      height: Math.ceil(steps.length / cols) * (H + bar),
    }),
    c = cv.getContext("2d")!;
  c.fillStyle = "#3a4152";
  c.fillRect(0, 0, cv.width, cv.height);
  const film = new Canvas2d(document.createElement("canvas"));
  for (const [k, s] of steps.entries()) {
    const x = (k % cols) * (W + gap),
      y = Math.floor(k / cols) * (H + bar),
      n = doc.steps.filter((q) => q.scene === s.scene).indexOf(s) + 1,
      els = live(s.elements);
    c.fillStyle = "#fff";
    c.font = "15px Assistant, sans-serif";
    c.fillText(`${n}. ${s.name}`.slice(0, 84), x + 8, y + 18);
    c.fillStyle = PAGE;
    c.fillRect(x, y + bar, W, H);
    if (!els.length) continue;
    await prepare(els, doc.files);
    const picture = await shot(film, poses(els, s, 1), fitView(s.camera ?? boxes[s.scene], W, H), W, H);
    c.drawImage(picture, x, y + bar, W, H);
  }
  return { png: png(cv) };
};
/** One moment of one step, large. */
const look = async (ask: Ask<"look">, doc: Board): Promise<Reply> => {
  const i = doc.steps.findIndex((s) => s.id === ask.stepId);
  if (i < 0) throw new Error("That step is gone.");
  const [prev, step] = [prevOf(doc.steps, i), doc.steps[i]],
    plan = schedule(prev, step),
    now = poses(prev, step, ask.t, plan),
    els = now.map((p) => p.el);
  if (!els.length) throw new Error("Nothing is visible at that moment.");
  const pad = 24,
    [left, top, right, bottom] = bounds(els),
    w = right - left + 2 * pad,
    h = bottom - top + 2 * pad,
    z = Math.min(2, 1200 / Math.max(w, h)),
    view = { z, x: pad - left, y: pad - top };
  await prepare(needs(plan), doc.files);
  const film = new Canvas2d(document.createElement("canvas"));
  return { png: png(await shot(film, now, view, Math.ceil(w * z), Math.ceil(h * z))) };
};
const mermaid = async (ask: Ask<"mermaid">): Promise<Reply> => {
  const { parseMermaidToExcalidraw } = await import("@excalidraw/mermaid-to-excalidraw"),
    drawing = await parseMermaidToExcalidraw(ask.code);
  const els = fromExcalidraw(
    restoreElements(convertToExcalidrawElements(drawing.elements, { regenerateIds: true }), null, {
      refreshDimensions: true,
      repairBindings: true,
    }),
  );
  if (drawing.files) await post("files", { files: drawing.files as unknown as Files });
  const [left, top] = bounds(els);
  return { elements: els.map((e) => ({ ...e, x: e.x - left + ask.x, y: e.y - top + ask.y })) };
};

/**
 * Work out the answer to a question from the server, and send it back.
 *
 * @param reply The name of the question, which the answer has to carry.
 */
export const answer = async (ask: Question, reply: string, doc: Board) => {
  let result: Reply;
  try {
    result =
      ask.type === "sheet"
        ? await sheet(ask, doc)
        : ask.type === "look"
          ? await look(ask, doc)
          : await mermaid(ask);
  } catch (e) {
    result = { error: messageOf(e) };
  }
  await post("reply", { reply, ...result });
};
