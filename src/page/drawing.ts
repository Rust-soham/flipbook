// Small helpers between our board and Excalidraw. Our elements are plain data; Excalidraw's own types only appear here
// and where its functions are called.
import { CaptureUpdateAction, getCommonBounds } from "@excalidraw/excalidraw";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type {
  AppState,
  BinaryFileData,
  BinaryFiles,
  ExcalidrawImperativeAPI,
} from "@excalidraw/excalidraw/types";
import { live } from "../domain/anim.ts";
import { LIGHT } from "../domain/colour.ts";
import type { Box, El, Files, Step, View } from "../domain/model.ts";

export type Excali = ExcalidrawImperativeAPI;
export const PAGE = "#14161c",
  LOOK = {
    viewBackgroundColor: PAGE,
    currentItemStrokeColor: LIGHT,
    currentItemFillStyle: "solid",
  } as const;

/* the same things, seen as Excalidraw's types and as ours */
export const toExcalidraw = (els: El[]) => els as unknown as OrderedExcalidrawElement[];
export const fromExcalidraw = (els: readonly unknown[]) => els as El[];
export const toFiles = (files: Files) => files as unknown as BinaryFiles;
export const addFiles = (api: Excali, files: Files) =>
  api.addFiles(Object.values(files) as unknown as BinaryFileData[]);

// Excalidraw's dark theme inverts the whole canvas, which turns bright fills muddy. style.css switches that off, so
// pictures must not be pre-inverted to cancel it either.
const filter = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "filter");
if (filter)
  Object.defineProperty(CanvasRenderingContext2D.prototype, "filter", {
    ...filter,
    set(v: string) {
      if (!/^invert\(100%\) hue-rotate/.test(v)) filter.set?.call(this, v);
    },
  });

/** Excalidraw writes into the elements it is given, so it only ever gets copies of the board. */
export const copy = (els: El[]) => els.map((e) => ({ ...e }));
/** Changes whenever the element does. */
export const key = (e: El) => `${e.version}:${e.versionNonce}`;

/** Put elements on a canvas without adding to what the human can undo. */
export const show = (api: Excali, els: El[], appState?: Partial<AppState>) =>
  api.updateScene({
    elements: toExcalidraw(els),
    ...(appState && { appState: appState as AppState }),
    captureUpdate: CaptureUpdateAction.NEVER,
  });
const zoomAndScroll = (v: View) =>
  ({ zoom: { value: v.z }, scrollX: v.x, scrollY: v.y }) as Pick<AppState, "zoom" | "scrollX" | "scrollY">;
export const lookAt = (api: Excali, v: View) =>
  api.updateScene({ appState: zoomAndScroll(v), captureUpdate: CaptureUpdateAction.NEVER });
export const viewOf = (s: Pick<AppState, "zoom" | "scrollX" | "scrollY">): View => ({
  x: s.scrollX,
  y: s.scrollY,
  z: s.zoom.value,
});
export const select = (api: Excali, ids: string[]) =>
  api.updateScene({
    appState: { selectedElementIds: Object.fromEntries(ids.map((id) => [id, true as const])) },
    captureUpdate: CaptureUpdateAction.NEVER,
  });

/** left, top, right, bottom */
type Bounds = [number, number, number, number];
export const bounds = (els: El[]): Bounds => [...getCommonBounds(toExcalidraw(els))];
export const boundsOf = (steps: Step[]) => {
  const all = steps.flatMap((s) => live(s.elements));
  return all.length ? bounds(all) : null;
};
/** The same as text, so a picture only redraws when its frame really changed. */
export const frameOf = (steps: Step[]) => (boundsOf(steps) ?? [0, 0, 1, 1]).map(Math.round).join();
/** The box around each canvas, by canvas id. */
export const boxesOf = (steps: Step[]) => {
  const boxes: Record<string, Box> = {};
  for (const id of new Set(steps.map((s) => s.scene))) {
    const b = boundsOf(steps.filter((s) => s.scene === id));
    boxes[id] = b
      ? { x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1] }
      : { x: 0, y: 0, width: 800, height: 450 };
  }
  return boxes;
};
/** Keep the old element lists where nothing changed, so only the thumbnails that need it redraw. */
export const reuse = (was: Step[], now: Step[]) => {
  const before = new Map(was.map((s) => [s.id, s.elements]));
  return now.map((s) => {
    const old = before.get(s.id);
    return old &&
      old.length === s.elements.length &&
      old.every((e, i) => e.id === s.elements[i].id && key(e) === key(s.elements[i]))
      ? { ...s, elements: old }
      : s;
  });
};
/** 75000 -> "1:15" */
export const clock = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
/** The element the drawing lives in. */
export const canvasEl = () => document.querySelector<HTMLElement>(".canvas")!;
export const pause = (ms = 0) => new Promise((done) => setTimeout(done, ms));
