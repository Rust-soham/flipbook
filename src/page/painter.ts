/**
 * Turns poses into painting: which shapes go where, in what colour, and what a line looks like while it is being drawn.
 * It paints on a Surface, so the same film can run on the graphics card (webgpu.ts) or on an ordinary canvas (canvas2d.ts).
 * @module
 */
import { getStroke } from "perfect-freehand";
import { cutPoints, glide, lerp, linear } from "../domain/anim.ts";
import type { Box, El, Point, View } from "../domain/model.ts";
import type { Pointer } from "../domain/pointer.ts";
import type { Pose } from "../domain/pose.ts";
import { artOf, FILL, INK, painted, Shape, type Art, type Part, type Words } from "./shapes.ts";

/** Local to board coordinates, the way a canvas counts them: x' = a x + c y + e, y' = b x + d y + f. */
export type Matrix = [number, number, number, number, number, number];
/** Two moves as one: first the second, then the first. */
export const times = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [
  a * g + c * h,
  b * g + d * h,
  a * i + c * j,
  b * i + d * j,
  a * k + c * l + e,
  b * k + d * l + f,
];
const move = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y],
  zoom = (x: number, y = x): Matrix => [x, 0, 0, y, 0, 0],
  around = (x: number, y: number, angle: number): Matrix => {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    return times(times(move(x, y), [c, s, -s, c, 0, 0]), move(-x, -y));
  };

/** How to paint a shape. */
export interface Look {
  /** Pen width, or null to fill. */
  pen: number | null;
  dash: number[];
  rule: CanvasFillRule;
  colour: string;
  alpha: number;
  /** A place on the board to leave clear: a line stops short of its own label. */
  hole?: Box;
}
/** Something to paint on. canvas2d.ts and webgpu.ts are the two there are. */
export interface Surface {
  /** Start a frame, W by H, seen through a view. `sharp` is how many pixels each of those is wide. */
  begin(view: View, W: number, H: number, sharp: number): void;
  /** Paint an outline. */
  shape(s: Shape, at: Matrix, look: Look): void;
  /** `edge`: how many letters are written so far, the last few still faint. */
  words(w: Words, at: Matrix, colour: string, alpha: number, edge?: number): void;
  /** `version` goes up when a moving picture has changed. */
  picture(p: HTMLCanvasElement, at: Matrix, w: number, h: number, alpha: number, version?: number): void;
  /** Get text and pictures ready to be shown, a little per call. True when all of it is. */
  ahead(all: { words: Words; colour: string; scale: number }[], pictures: Art[]): boolean;
  /** False when it could be painted better in a moment, so it should be painted again. */
  end(): boolean;
  /** Let go of everything it holds. */
  close(): void;
}
/** How many letters are fading in at the writing edge. */
export const EDGE = 7;
/** Where a line of text starts, from the point it is aligned to. */
export const startOf = (w: Words, wide: number) =>
  w.align === "center" ? -wide / 2 : w.align === "right" ? -wide : 0;

/** One element, being painted. */
interface Job {
  on: Surface;
  e: El;
  at: Matrix;
  alpha: number;
  hole?: Box;
}
const put = ({ on, e, at, alpha, hole }: Job, p: Part, shape = p.shape, fade = 1, pen = p.pen) => {
  const colour = p.tint === INK ? e.strokeColor : p.tint === FILL ? e.backgroundColor : p.tint;
  if (alpha * fade > 0 && colour !== "transparent")
    on.shape(shape, at, { pen, dash: p.dash, rule: p.rule, colour, alpha: alpha * fade, hole });
};
const write = ({ on, e, at, alpha }: Job, w: Words, fade = 1, edge?: number) => {
  if (alpha * fade <= 0 || e.strokeColor === "transparent") return;
  const x = w.align === "center" ? e.width / 2 : w.align === "right" ? e.width : 0;
  on.words(w, times(times(at, move(x, 0)), zoom(e.fontSize! / w.size)), e.strokeColor, alpha * fade, edge);
};
/** n points spread evenly along a line, so two different lines can be matched up. */
const spread = (l: Point[], n: number): Point[] => {
  const at = [0];
  for (let i = 1; i < l.length; i++)
    at.push(at[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
  const end = at[at.length - 1];
  let k = 0;
  return Array.from({ length: n }, (_, i) => {
    const d = (end * i) / (n - 1);
    while (k < l.length - 2 && at[k + 1] < d) k++;
    const b = l[k + 1] ?? l[k],
      gap = (at[k + 1] ?? 0) - at[k],
      t = gap > 0 ? Math.min(1, (d - at[k]) / gap) : 0;
    return [lerp(l[k][0], b[0], t), lerp(l[k][1], b[1], t)];
  });
};
/** The outline of a freehand line, as Excalidraw makes it, for the part drawn so far. */
const freehand = (e: El, t: number) => {
  const pts = cutPoints(e.points!, t),
    input = e.simulatePressure ? pts : pts.map(([x, y], i) => [x, y, e.pressures?.[i] ?? 0.5]);
  const o = getStroke(input, {
    simulatePressure: e.simulatePressure,
    size: e.strokeWidth * 4.25,
    thinning: 0.6,
    smoothing: 0.5,
    streamline: 0.5,
    easing: (x) => Math.sin((x * Math.PI) / 2),
    last: true,
  });
  const n = o.slice(0, 1).flat();
  o.forEach(([x, y], i) => {
    const [a, b] = o[(i + 1) % o.length];
    n.push(x, y, (x + a) / 2, (y + b) / 2);
  });
  return new Shape(o.length ? `M${"Q".repeat(o.length)}Z` : "", n);
};
const heading = (l: Point[]) => {
  const b = l[l.length - 1],
    a = l.findLast((p) => Math.hypot(p[0] - b[0], p[1] - b[1]) > 3) ?? l[0];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
};
/** A line drawing itself, with its arrowhead riding on the tip. */
const drawOn = (job: Job, a: Art, t: number) => {
  const line = a.parts.find((p) => !p.head && p.pen !== null && p.tint === INK),
    whole = line?.shape.lines[0],
    inked = Math.min(1, t * 8);
  for (const p of a.parts) {
    if (p.head) continue;
    if (p.tint === FILL) put(job, p, p.shape, glide(Math.max(0, t * 2 - 1)));
    else if (p.pen === null) put(job, p, freehand(job.e, t), inked);
    else put(job, p, Shape.of(p.shape.lines.map((l) => cutPoints(l, t))), inked);
  }
  if (!whole) return;
  const now = cutPoints(whole, t),
    tip = now[now.length - 1],
    [first, end] = [whole[0], whole[whole.length - 1]],
    ride = times(
      times(around(tip[0], tip[1], heading(now) - heading(whole)), times(move(tip[0], tip[1]), zoom(inked))),
      move(-end[0], -end[1]),
    );
  for (const p of a.parts) {
    if (!p.head) continue;
    const [x, y] = [p.shape.nums[0], p.shape.nums[1]],
      ahead = Math.hypot(x - end[0], y - end[1]) <= Math.hypot(x - first[0], y - first[1]);
    put(ahead ? { ...job, at: times(job.at, ride) } : job, p, p.shape, inked);
  }
};
/** The shape between two shapes, or null when they have too little in common. */
const between = (a: Part, b: Part, m: number) => {
  const [f, g] = [a.shape, b.shape];
  if (f.ops === g.ops) {
    const n = new Float64Array(g.nums.length);
    for (let i = 0; i < n.length; i++) n[i] = lerp(f.nums[i], g.nums[i], m);
    return new Shape(g.ops, n);
  }
  const [k, l] = [f.lines, g.lines];
  if (k.length !== l.length || k.length > 8) return null;
  return Shape.of(
    l.map((line, i) => {
      const n = Math.min(240, Math.max(24, line.length, k[i].length)),
        [p, q] = [spread(k[i], n), spread(line, n)];
      return q.map((v, j): Point => [lerp(p[j][0], v[0], m), lerp(p[j][1], v[1], m)]);
    }),
    b.pen === null,
  );
};
const fitTo = (p: Part, art: El, e: El) =>
  p.shape.scaled(art.width ? e.width / art.width : 1, art.height ? e.height / art.height : 1);
const turn = (job: Job, a: Art, b: Art, { from, art, el: e, mix: m }: Pose) => {
  const left = [...a.parts];
  for (const p of b.parts) {
    const i = left.findIndex(
        (q) => q.head === p.head && q.tint === p.tint && (q.pen === null) === (p.pen === null),
      ),
      q = i < 0 ? undefined : left.splice(i, 1)[0],
      pen = p.pen === null ? null : lerp(q?.pen ?? p.pen, p.pen, m),
      shape = q && between(q, p, m);
    if (shape) put(job, p, shape, 1, pen);
    else {
      if (q) put(job, q, fitTo(q, from!, e), Math.min(1, 2 - 2 * m), pen);
      put(job, p, fitTo(p, art, e), q ? Math.min(1, 2 * m) : m, pen);
    }
  }
  for (const q of left) put(job, q, fitTo(q, from!, e), 1 - m);
};
const one = (on: Surface, pose: Pose, hole?: Box) => {
  const { el: e, art, from, mix, reveal } = pose,
    a = artOf(art),
    was = from && artOf(from);
  if (!a || e.opacity <= 0) return;
  let at = move(e.x, e.y);
  if (e.angle) {
    const [bx, by] = a.pivot ?? [e.width / 2, e.height / 2],
      [ax, ay] = was?.pivot ?? [bx, by];
    at = times(at, around(lerp(ax, bx, mix), lerp(ay, by, mix), e.angle));
  }
  const job: Job = { on, e, at, alpha: e.opacity / 100, hole };
  if (a.picture) on.picture(a.picture, at, e.width, e.height, job.alpha, a.gif?.version);
  else if (a.words) {
    if (was?.words && from!.text !== art.text) {
      write(job, was.words, glide(Math.max(0, 1 - mix * 1.5)));
      write(job, a.words, glide(Math.max(0, mix * 1.5 - 0.5)));
    } else if (reveal < 1) {
      const all = a.words.lines.reduce((n, l) => n + l.text.length, 0);
      write(job, a.words, 1, reveal * (all + EDGE));
    } else write(job, a.words);
  } else if (reveal < 1) drawOn(job, a, reveal);
  else if (was && was !== a) turn(job, was, a, pose);
  else {
    const grown = !linear(e) && e.width !== art.width && art.width && art.height;
    const to = grown ? { ...job, at: times(at, zoom(e.width / art.width, e.height / art.height)) } : job;
    for (const p of a.parts) put(to, p);
  }
};
const inView = (e: El, view: View, W: number, H: number) => {
  const r = Math.hypot(e.width, e.height) / 2 + e.strokeWidth * 4 + 20,
    x = e.x + e.width / 2 + view.x,
    y = e.y + e.height / 2 + view.y;
  return x + r >= 0 && y + r >= 0 && x - r <= W / view.z && y - r <= H / view.z;
};
/** Get ready to show these, a little per call. True when everything is. */
export const ahead = (on: Surface, els: El[], view: View, W: number, H: number, sharp = 1) =>
  on.ahead(
    els.flatMap((e) => {
      const words = e.type === "text" && inView(e, view, W, H) ? artOf(e)?.words : undefined;
      return words
        ? [{ words, colour: e.strokeColor, scale: view.z * sharp * (e.fontSize! / words.size) }]
        : [];
    }),
    els.flatMap((e) => (e.type === "image" && inView(e, view, W, H) && artOf(e)) || []),
  );
/** What the painter has to know besides the poses. */
export interface Moment {
  /** How long an element has been on screen, in ms, for GIFs. */
  age?: (id: string) => number;
  hand?: Pointer | null;
}
const outline = (...points: Point[]) => Shape.of([points], true);
/* a pencil with its tip at 0,0, and the usual arrow */
const LEAD = outline([0, 0], [-4, -11], [4, -11]),
  WOOD = outline([-4, -11], [4, -11], [9, -27], [-9, -27]),
  BARREL = outline([-9, -27], [9, -27], [9, -92], [-9, -92]),
  CAP = outline([-9, -92], [9, -92], [9, -104], [-9, -104]),
  PENCIL = outline([0, 0], [-9, -27], [-9, -104], [9, -104], [9, -27]),
  ARROW = outline([0, 0], [0, 42], [9.5, 33], [16, 48], [23, 45], [16.5, 30.5], [30, 30]);
/** The hand that explains, as big on screen wherever the camera is. */
const point = (on: Surface, hand: Pointer, screen: Matrix, k: number) => {
  const look = (colour: string, pen: number | null = null, alpha = 1): Look => ({
    pen,
    dash: [],
    rule: "nonzero",
    colour,
    alpha,
  });
  if (hand.trail.length > 2) {
    const o = getStroke(hand.trail, {
      size: 17 * k,
      thinning: 0,
      simulatePressure: false,
      start: { taper: true },
      last: true,
    });
    if (o.length > 2) on.shape(Shape.of([o as Point[]], true), screen, look(hand.colour, null, 0.8));
  }
  const at = times(times(screen, move(...hand.at)), zoom(k));
  if (!hand.pen) {
    on.shape(ARROW, at, look("#14161c", 6));
    on.shape(ARROW, at, look("#ffffff"));
    return;
  }
  const held = times(at, around(0, 0, 0.7));
  on.shape(PENCIL, held, look("#14161c", 5));
  on.shape(BARREL, held, look("#f4f1ea"));
  on.shape(CAP, held, look(hand.colour));
  on.shape(WOOD, held, look("#e9c79a"));
  on.shape(LEAD, held, look(hand.colour));
};
/** Paint a moment as seen through a view. False when it is worth painting again. */
export const paint = (
  on: Surface,
  all: Pose[],
  view: View,
  W: number,
  H: number,
  sharp = 1,
  { age, hand }: Moment = {},
) => {
  let moving = false;
  on.begin(view, W, H, sharp);
  const labels = new Map(all.filter((p) => p.el.containerId).map((p) => [p.el.containerId, p.el]));
  for (const p of all) {
    const e = p.el;
    if (!painted(e)) continue;
    if (!linear(e) && !inView(e, view, W, H)) continue;
    const l = e.type === "arrow" ? labels.get(e.id) : undefined;
    const gif = age && e.type === "image" ? artOf(p.art)?.gif : undefined;
    if (gif) {
      gif.seek(age!(e.id));
      moving = true;
    }
    one(on, p, l && { x: l.x - 5, y: l.y - 5, width: l.width + 10, height: l.height + 10 });
  }
  if (hand) point(on, hand, [1 / view.z, 0, 0, 1 / view.z, -view.x, -view.y], Math.min(W / 1920, H / 1080));
  return on.end() && !moving;
};
