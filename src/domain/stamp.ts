/**
 * Turns a drawing from the public Excalidraw library into parts that are safe, and readable on a dark page.
 * @module
 */
import type { Fresh } from "./language.ts";
import type { Box, El, Point } from "./model.ts";
import { fail } from "./problem.ts";
import { boxOf, raw } from "./shapes.ts";

/** A library drawing with its top left corner at 0, 0. */
export interface Stamp {
  /** "Pack/Drawing", which is also how to ask for it. */
  name: string;
  elements: El[];
}
const MAX_PARTS = 300;
const KINDS = new Set(["rectangle", "ellipse", "diamond", "line", "arrow", "freedraw", "text"]);
// Close to the board's own two inks, but not equal to them, so the board leaves a stamp's ink alone.
const INK_ON_FILL = "#1f1f1f",
  INK_ON_PAGE = "#e7e9ef";

const rgb = (c: unknown): [number, number, number] | null => {
  const h = typeof c === "string" ? /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(c)?.[1] : null;
  if (!h) return null;
  const full = h.length === 3 ? [...h].map((x) => x + x).join("") : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
};
const light = (c: string) => {
  const p = rgb(c);
  return p ? (0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]) / 255 : 1;
};
const number = (v: unknown, or = 0) => (typeof v === "number" && Number.isFinite(v) ? v : or);
const colour = (v: unknown, or: string) => (rgb(v) ? (v as string) : or);
const one = (v: unknown, of: string[]) => (of.includes(v as string) ? (v as string) : of[0]);
const isPoint = (p: unknown): p is Point =>
  Array.isArray(p) && p.length >= 2 && p.slice(0, 2).every((n) => Number.isFinite(n));
const holds = (a: Box, b: Box) => {
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2;
  return x > a.x && x < a.x + a.width && y > a.y && y < a.y + a.height;
};

/** Copies over only what a drawing needs. Links, pictures and anything unknown are left behind. */
const part = (e: Record<string, unknown>, id: string, fresh: Fresh): El | null => {
  const type = e.type === "draw" ? "line" : String(e.type);
  if (!KINDS.has(type) || e.isDeleted) return null;
  const points = Array.isArray(e.points) ? e.points.filter(isPoint).map((p): Point => [p[0], p[1]]) : [];
  const path = type === "line" || type === "arrow" || type === "freedraw";
  if (path && points.length < 2) return null;
  const r = e.roundness as { type?: unknown } | null | undefined,
    old = e.strokeSharpness === "round"; // how older files said it
  const text = String(e.text ?? "").slice(0, 400);
  return raw(
    {
      id,
      type: type as El["type"],
      x: number(e.x),
      y: number(e.y),
      width: number(e.width),
      height: number(e.height),
      angle: number(e.angle),
      strokeColor: colour(e.strokeColor, "transparent"),
      backgroundColor: colour(e.backgroundColor, "transparent"),
      fillStyle: one(e.fillStyle, ["solid", "hachure", "cross-hatch"]),
      strokeWidth: number(e.strokeWidth, 1),
      strokeStyle: one(e.strokeStyle, ["solid", "dashed", "dotted"]),
      roughness: number(e.roughness, 1),
      opacity: Math.min(100, Math.max(0, number(e.opacity, 100))),
      roundness: r?.type || old ? { type: number(r?.type, 2) } : null,
      ...(path && {
        points,
        lastCommittedPoint: null,
        ...(type === "freedraw"
          ? { pressures: [], simulatePressure: true }
          : {
              startBinding: null,
              endBinding: null,
              startArrowhead: null,
              endArrowhead: type === "arrow" ? "arrow" : null,
            }),
      }),
      ...(type === "text" && {
        text,
        originalText: text,
        fontSize: number(e.fontSize, 20),
        fontFamily: 5,
        textAlign: one(e.textAlign, ["left", "center", "right"]),
        verticalAlign: "top",
        containerId: null,
        lineHeight: 1.25,
        autoResize: true,
      }),
    },
    fresh,
  );
};
/** The fill that shows. An open line has none, and a white hatch was only ever the colour of the paper. */
const fillOf = (e: El): string => {
  if (e.type === "text" || e.backgroundColor === "transparent") return "transparent";
  const p = e.points,
    open = p && Math.hypot(p[0][0] - p.at(-1)![0], p[0][1] - p.at(-1)![1]) > 8,
    paper = e.fillStyle !== "solid" && light(e.backgroundColor) > 0.9;
  return open || paper ? "transparent" : e.backgroundColor;
};
/** Library drawings are inked for white paper. Dark ink turns light unless it lies on something bright and solid. */
const forDarkPage = (elements: El[]): El[] => {
  const under: El[] = [];
  return elements.map((part) => {
    // Thin hatching gets lost on a dark page, so a coloured one becomes solid.
    const e = { ...part, backgroundColor: fillOf(part), fillStyle: "solid" },
      solid = e.backgroundColor !== "transparent" && e.opacity > 25;
    const below = solid ? e : under.findLast((u) => holds(boxOf([u])!, boxOf([e])!));
    if (solid) under.push(e);
    if (e.strokeColor === "transparent" || light(e.strokeColor) > 0.4) return e;
    return { ...e, strokeColor: below && light(below.backgroundColor) > 0.4 ? INK_ON_FILL : INK_ON_PAGE };
  });
};

/**
 * Clean up a drawing from the library and move it to 0,0.
 *
 * @param source The elements as the library has them. They come from strangers, so nothing about them is assumed.
 * @throws Problem when it has too many parts, or none that can be drawn.
 */
export const stampFrom = (name: string, source: unknown, fresh: Fresh): Stamp => {
  const list = Array.isArray(source) ? source : [];
  if (list.length > MAX_PARTS)
    fail(`"${name}" has ${list.length} parts, too many to animate well. Pick a simpler drawing.`);
  const parts = list.flatMap((e, i) =>
    e && typeof e === "object" ? (part(e as Record<string, unknown>, `p${i + 1}`, fresh) ?? []) : [],
  );
  const box = boxOf(parts) ?? fail(`"${name}" is a picture, not a drawing, so it cannot be used here.`);
  return {
    name,
    elements: forDarkPage(parts).map((e) => ({ ...e, x: e.x - box.x, y: e.y - box.y })),
  };
};

/** The parts of a stamp at a place and scale, as one group. */
export const placeStamp = (s: Stamp, group: string, [x, y]: Point, k: number, fresh: Fresh): El[] =>
  s.elements.map((e, i) => ({
    ...e,
    id: `${group}-${i + 1}`,
    x: x + e.x * k,
    y: y + e.y * k,
    width: e.width * k,
    height: e.height * k,
    strokeWidth: Math.max(0.5, e.strokeWidth * Math.sqrt(k)),
    seed: fresh.nonce(),
    groupIds: [group],
    customData: { stamp: s.name },
    ...(e.points && { points: e.points.map(([a, b]): Point => [a * k, b * k]) }),
    ...(e.fontSize && { fontSize: e.fontSize * k }),
  }));
