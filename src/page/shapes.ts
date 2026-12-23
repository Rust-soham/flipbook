/**
 * Excalidraw redraws a whole bitmap for each element that changes, which is too slow for motion. So it draws each
 * different shape once, as vectors, and we keep those: a frame is then only moving, tinting and blending them.
 * @module
 */
import { exportToCanvas, exportToSvg } from "@excalidraw/excalidraw";
import { linear, type Plan } from "../domain/anim.ts";
import type { El, Files, Point } from "../domain/model.ts";
import { gifOf, type Gif } from "./gif.ts";
import { PAGE, toExcalidraw, toFiles } from "./drawing.ts";

const ARITY: Record<string, number> = { M: 2, L: 2, C: 6, Q: 4, Z: 0 };
/** An outline: letters for the moves of a pen (as in SVG) and the numbers they take. */
export class Shape {
  /** One letter per move: M, L, C, Q or Z. */
  readonly ops: string;
  /** The numbers for all moves, one after another. */
  readonly nums: ArrayLike<number>;
  /** Will be painted again and again, so it is worth remembering how. */
  readonly kept: boolean;
  #lines?: Point[][];
  #path?: Path2D;
  constructor(ops: string, nums: ArrayLike<number>, kept = false) {
    this.ops = ops;
    this.nums = nums;
    this.kept = kept;
  }
  /** From the `d` of an SVG path. */
  static read(d: string) {
    let ops = "";
    const nums: number[] = [];
    for (const [, op, rest] of d.matchAll(/([MLCQZ])([^MLCQZ]*)/g)) {
      const v = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number),
        n = ARITY[op];
      ops += op.repeat(n ? Math.floor(v.length / n) : 1);
      nums.push(...v);
    }
    return new Shape(ops, nums, true);
  }
  /** From straight lines through these points. */
  static of(lines: Point[][], closed = false) {
    return new Shape(
      lines.map((l) => `M${"L".repeat(l.length - 1)}${closed ? "Z" : ""}`).join(""),
      lines.flat(2),
    );
  }
  /** The same outline, stretched. */
  scaled(sx: number, sy: number) {
    return new Shape(
      this.ops,
      Array.from(this.nums, (v, i) => v * (i % 2 ? sy : sx)),
    );
  }
  /** The same outline, for a 2D canvas. */
  get path() {
    if (this.#path) return this.#path;
    const p = new Path2D(),
      n = this.nums;
    let i = 0;
    for (const op of this.ops) {
      if (op === "M") p.moveTo(n[i], n[i + 1]);
      else if (op === "L") p.lineTo(n[i], n[i + 1]);
      else if (op === "C") p.bezierCurveTo(n[i], n[i + 1], n[i + 2], n[i + 3], n[i + 4], n[i + 5]);
      else if (op === "Q") p.quadraticCurveTo(n[i], n[i + 1], n[i + 2], n[i + 3]);
      else p.closePath();
      i += ARITY[op];
    }
    return (this.#path = p);
  }
  /** The same as straight pieces, short enough to look curved. */
  get lines() {
    if (this.#lines) return this.#lines;
    const out: Point[][] = [],
      n = this.nums;
    let i = 0,
      x = 0,
      y = 0;
    for (const op of this.ops) {
      const last = out[out.length - 1];
      if (op === "M") out.push([[n[i], n[i + 1]]]);
      else if (op === "L") last.push([n[i], n[i + 1]]);
      else if (op === "Z") last.push(last[0]);
      else {
        let long = 0;
        for (let j = 0; j < ARITY[op]; j += 2)
          long += Math.hypot(n[i + j] - (j ? n[i + j - 2] : x), n[i + j + 1] - (j ? n[i + j - 1] : y));
        const k = Math.max(2, Math.min(40, Math.ceil(Math.sqrt(long) * 1.5)));
        for (let s = 1; s <= k; s++) {
          const t = s / k,
            u = 1 - t;
          if (op === "Q")
            last.push([
              u * u * x + 2 * u * t * n[i] + t * t * n[i + 2],
              u * u * y + 2 * u * t * n[i + 1] + t * t * n[i + 3],
            ]);
          else {
            const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
            last.push([
              a * x + b * n[i] + c * n[i + 2] + d * n[i + 4],
              a * y + b * n[i + 1] + c * n[i + 3] + d * n[i + 5],
            ]);
          }
        }
      }
      i += ARITY[op];
      if (ARITY[op]) [x, y] = [n[i - 2], n[i - 1]];
    }
    return (this.#lines = out);
  }
}
/** The stand-in for the line. Two stand-ins, so that one drawing serves every colour. */
export const INK = "#010203",
  /** The stand-in for the fill. */
  FILL = "#040506";
/** One outline of a drawn element. */
export interface Part {
  /** Which colour it takes: the element's line, its fill, or a fixed one. */
  tint: string;
  /** Drawn with a pen of this width, or filled in when null. */
  pen: number | null;
  dash: number[];
  rule: CanvasFillRule;
  /** Not the shape itself but an arrowhead on it. */
  head: boolean;
  shape: Shape;
}
/** A text, measured and split into lines. */
export interface Words {
  lines: { text: string; y: number; wide: number }[];
  font: string;
  size: number;
  align: CanvasTextAlign;
}
/** An element as Excalidraw drew it, taken apart so it can be painted again quickly. */
export interface Art {
  parts: Part[];
  words?: Words;
  picture?: HTMLCanvasElement;
  /** The picture moves. */
  gif?: Gif;
  /** What it turns around, from its own corner. Boxes turn around their middle. */
  pivot?: Point;
}
const readPart = (p: Element, head: boolean): Part => {
  const get = (k: string) => p.getAttribute(k),
    fill = get("fill"),
    filled = fill !== null && fill !== "none";
  return {
    tint: (filled ? fill : get("stroke")) ?? INK,
    pen: filled ? null : Number(get("stroke-width") ?? 1),
    dash: (get("stroke-dasharray") ?? "")
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number),
    rule: p.closest("[fill-rule]")?.getAttribute("fill-rule") === "evenodd" ? "evenodd" : "nonzero",
    head,
    shape: Shape.read(get("d") ?? ""),
  };
};
const ruler = document.createElement("canvas").getContext("2d")!;
ruler.textRendering = "geometricPrecision"; // letters that keep their spacing at every size, so text can zoom smoothly
const readWords = (e: El, g: Element): Words => {
  const texts = [...g.querySelectorAll("text")],
    family = texts[0]?.getAttribute("font-family") ?? "Excalifont, sans-serif",
    font = `${e.fontSize}px ${family}`;
  ruler.font = font;
  return {
    font,
    size: e.fontSize!,
    align: e.textAlign === "center" ? "center" : e.textAlign === "right" ? "right" : "left",
    lines: texts.map((t) => {
      const text = t.textContent ?? "";
      return { text, y: Number(t.getAttribute("y")), wide: ruler.measureText(text).width };
    }),
  };
};
const middle = (parts: Part[]): Point => {
  const all = parts.filter((p) => !p.head).flatMap((p) => p.shape.lines.flat());
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of all) {
    l = Math.min(l, x);
    r = Math.max(r, x);
    t = Math.min(t, y);
    b = Math.max(b, y);
  }
  return all.length ? [(l + r) / 2, (t + b) / 2] : [0, 0];
};
const readArt = (e: El, g: Element): Art => {
  if (e.type === "text") return { parts: [], words: readWords(e, g) };
  const shaft = e.type === "arrow" ? g.querySelector("g") : null,
    parts = [...g.querySelectorAll("path")]
      .map((p) => readPart(p, shaft !== null && !shaft.contains(p)))
      .filter((p) => p.shape.ops);
  return { parts, ...(linear(e) && e.angle ? { pivot: middle(parts) } : {}) };
};

const arts = new Map<string, Art>(),
  names = new WeakMap<El, string>();
/** A picture that is a file of ours, shown whole: at any size it is the same picture. */
const fileOf = (e: El) =>
  e.type === "image" && !e.crop && !e.roundness && /^[\w-]+\.\w+$/.test(e.fileId ?? "") ? e.fileId! : null;
/** Larger pictures than this are more than a screen can show. */
const LARGEST = 2400;
const load = async (file: string): Promise<Art> => {
  const src = `/api/media/${file}`,
    gif = /\.gif$/.test(file) ? await gifOf(src) : null;
  if (gif) return { parts: [], picture: gif.canvas, gif };
  const i = new Image();
  i.src = src;
  await i.decode();
  const k = Math.min(1, LARGEST / Math.max(i.naturalWidth, i.naturalHeight)),
    size = { width: Math.round(i.naturalWidth * k), height: Math.round(i.naturalHeight * k) },
    picture = Object.assign(document.createElement("canvas"), size);
  picture.getContext("2d")!.drawImage(i, 0, 0, size.width, size.height);
  return { parts: [], picture };
};
/** The same for everything that looks alike apart from place and colour. */
const nameOf = (e: El) => {
  let k = names.get(e);
  if (!k) {
    const text = e.type === "text",
      file = fileOf(e);
    k =
      file ??
      JSON.stringify([
        e.type,
        e.width,
        text ? [e.text, e.fontSize, e.fontFamily, e.textAlign, e.lineHeight] : e.height,
        e.points,
        e.pressures,
        e.simulatePressure,
        !!e.lastCommittedPoint,
        e.roundness,
        !text && e.backgroundColor !== "transparent" && e.fillStyle,
        e.strokeWidth,
        e.strokeStyle,
        e.roughness,
        e.seed,
        e.startArrowhead,
        e.endArrowhead,
        e.elbowed,
        e.fileId,
        linear(e) && !!e.angle,
      ]);
    names.set(e, k);
  }
  return k;
};
/** The drawing of an element, once prepare() has made it. */
export const artOf = (e: El) => arts.get(nameOf(e));
/** As Excalidraw should draw it for us: at its own corner, upright, solid, in the stand-in colours. */
const plain = (e: El, i: number): El => ({
  ...e,
  id: `art${i}`,
  x: 0,
  y: 0,
  angle: 0,
  opacity: 100,
  strokeColor: INK,
  backgroundColor: e.backgroundColor === "transparent" ? "transparent" : FILL,
  link: null,
  frameId: null,
  groupIds: [],
  boundElements: null,
  containerId: null,
  startBinding: null,
  endBinding: null,
  isDeleted: false,
});
const drawAll = async (els: El[], files: Files) => {
  const svg = await exportToSvg({
    elements: toExcalidraw(els.map(plain)),
    files: toFiles(files),
    appState: { exportBackground: false, viewBackgroundColor: PAGE },
    skipInliningFonts: true,
  });
  return [...svg.children].filter((c) => c.tagName === "g");
};
const snapshot = (e: El, files: Files) =>
  exportToCanvas({
    elements: toExcalidraw([
      { ...plain(e, 0), strokeColor: e.strokeColor, backgroundColor: e.backgroundColor },
    ]),
    files: toFiles(files),
    exportPadding: 0,
    appState: { exportBackground: false },
    getDimensions: (width: number, height: number) => ({ width: width * 2, height: height * 2, scale: 2 }),
  });
/** Films and sites are pages of their own, laid over the drawing. An empty text has nothing to paint. */
export const painted = (e: El) =>
  e.type !== "embeddable" && e.type !== "frame" && !(e.type === "text" && !e.text);
/** Is everything these elements need ready to paint? */
export const ready = (els: El[]) => els.every((e) => !painted(e) || arts.has(nameOf(e)));
const BATCH = 24;
/** Draw whatever is still missing, a little at a time so that nothing on screen stutters. */
export const prepare = async (els: El[], files: Files, stop?: () => boolean) => {
  const missing = new Map(els.filter((e) => painted(e) && !arts.has(nameOf(e))).map((e) => [nameOf(e), e])),
    vectors = [...missing].filter(([, e]) => e.type !== "image");
  const letters = new Map<string, Set<string>>();
  for (let i = 0; i < vectors.length; i += BATCH) {
    if (stop?.()) return;
    const some = vectors.slice(i, i + BATCH),
      drawn = await drawAll(
        some.map(([, e]) => e),
        files,
      );
    if (drawn.length !== some.length) throw new Error("Excalidraw left out a shape.");
    // Fonts arrive in pieces, by letter; measuring and painting need the right pieces.
    some.forEach(([, e], j) => {
      const family = drawn[j].querySelector("text")?.getAttribute("font-family");
      if (family)
        for (const c of e.text ?? "") letters.set(family, (letters.get(family) ?? new Set()).add(c));
    });
    await Promise.all(
      [...letters].map(([f, set]) => document.fonts.load(`20px ${f}`, [...set].join("")).catch(() => [])),
    );
    letters.clear();
    some.forEach(([k, e], j) => arts.set(k, readArt(e, drawn[j])));
    await new Promise((done) => setTimeout(done));
  }
  for (const [k, e] of missing)
    if (e.type === "image") {
      const file = fileOf(e);
      arts.set(k, file ? await load(file) : { parts: [], picture: await snapshot(e, files) });
    }
};
/** Everything a step shows, including what it changes from. */
export const needs = (plan: Plan) => [...plan.P.values(), ...plan.N.values()].filter((e) => !e.isDeleted);
