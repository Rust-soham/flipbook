/**
 * Small helpers between our board and Excalidraw. Our elements are plain data; Excalidraw's own types only appear here
 * and where its functions are called.
 * @module
 */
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

/** The canvas in the page, as Excalidraw lets us use it. */
export type Excali = ExcalidrawImperativeAPI;
/** The colour of the page. */
export const PAGE = "#14161c",
  /** What a new Excalidraw canvas starts with. */
  LOOK = {
    viewBackgroundColor: PAGE,
    currentItemStrokeColor: LIGHT,
    currentItemFillStyle: "solid",
  } as const;

/* the same things, seen as Excalidraw's types and as ours */
/** Our elements, as Excalidraw's type. */
export const toExcalidraw = (els: El[]) => els as unknown as OrderedExcalidrawElement[];
/** Excalidraw's elements, as our type. */
export const fromExcalidraw = (els: readonly unknown[]) => els as El[];
/** Our pictures, as Excalidraw's type. */
export const toFiles = (files: Files) => files as unknown as BinaryFiles;
/** Give the canvas the pictures its elements refer to. */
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
/** Move the canvas to a view. */
export const lookAt = (api: Excali, v: View) =>
  api.updateScene({ appState: zoomAndScroll(v), captureUpdate: CaptureUpdateAction.NEVER });
/** The view the canvas has now. */
export const viewOf = (s: Pick<AppState, "zoom" | "scrollX" | "scrollY">): View => ({
  x: s.scrollX,
  y: s.scrollY,
  z: s.zoom.value,
});
/** Select these elements on the canvas. */
export const select = (api: Excali, ids: string[]) =>
  api.updateScene({
    appState: { selectedElementIds: Object.fromEntries(ids.map((id) => [id, true as const])) },
    captureUpdate: CaptureUpdateAction.NEVER,
  });

/** left, top, right, bottom */
type Bounds = [number, number, number, number];
/** The edges of a drawing, as Excalidraw measures them: with the bulge of curves. */
export const bounds = (els: El[]): Bounds => [...getCommonBounds(toExcalidraw(els))];
/** Steps never change in place, so each has to be measured only once. */
const measured = new WeakMap<El[], Bounds | null>();
const edgesOf = ({ elements }: Step) => {
  let edges = measured.get(elements);
  if (edges === undefined) {
    const all = live(elements);
    measured.set(elements, (edges = all.length ? bounds(all) : null));
  }
  return edges;
};
/** The edges of everything in these steps together. null when they are empty. */
export const boundsOf = (steps: Step[]) =>
  steps.reduce<Bounds | null>((a, s) => {
    const b = edgesOf(s);
    if (!a || !b) return a ?? b;
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  }, null);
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
    if (old === s.elements) return s;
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
/** Wait for the next frame. A tab nobody looks at has none, so then only a moment. */
export const frame = () => Promise.race([new Promise(requestAnimationFrame), pause(50)]);
/** Wait this many ms. */
export const pause = (ms = 0) => new Promise((done) => setTimeout(done, ms));
