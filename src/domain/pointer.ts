/**
 * The hand of whoever is explaining. One pointer writes the words, drags the pictures in, draws the lines and points at
 * things, and travels between them. Pure: it says where the pointer is, on screen, at a moment of a step.
 * @module
 */
import { cl, cutPoints, glide, lerp, type Plan } from "./anim.ts";
import type { El, Point, Step, View } from "./model.ts";
import { carried } from "./pose.ts";

type Doing = "draw" | "write" | "place" | "point";
interface Stop {
  does: Doing;
  /** In ms from the start of the step. */
  from: number;
  to: number;
  /** Where on the board it is, for each part of the way from 0 to 1. */
  path: (p: number) => Point;
  /** The whole way takes this long. The hand may leave before the end, and the words finish by themselves. */
  long: number;
  colour?: string;
}
/** The hand at one moment. Positions are on screen, not on the board. */
export interface Pointer {
  at: Point;
  /** A pen for lines and words, an arrow for everything else. */
  pen: boolean;
  colour: string;
  /** The light it leaves behind while pointing, oldest first. */
  trail: Point[];
}
const RED = "#ff5a52",
  /** The pen lets go of a word this long before it has to be elsewhere, in ms. */
  LEAVE = 280,
  /** A trail fades within this time. */
  GLOW = 450;
const along =
  (e: Pick<El, "x" | "y">, points: Point[]) =>
  (p: number): Point => {
    const [x, y] = cutPoints(points, p).at(-1)!;
    return [e.x + x, e.y + y];
  };
const writing =
  (e: El) =>
  (p: number): Point => {
    const lines = (e.text ?? "").split("\n").length,
      line = Math.min(lines - 1, Math.floor(p * lines));
    return [e.x + e.width * (p * lines - line), e.y + (e.height * (line + 0.68)) / lines];
  };
const dragging =
  (e: El) =>
  (p: number): Point => {
    const [dx, dy] = carried(e, p);
    return [e.x + e.width * 0.72 + dx, e.y + e.height * 0.74 + dy];
  };
/** What the hand does in a step. One hand does one thing at a time, so what happens at the same time does without it. */
const stopsOf = (step: Step, plan: Plan, shown: (p: Point) => boolean): Stop[] => {
  const all: Stop[] = plan.tracks.flatMap((k): Stop[] => {
    const e = plan.N.get(k.id);
    if (!e || k.kind !== "in" || e.customData?.stamp || e.containerId) return [];
    const from = k.at * step.dur,
      long = k.dur * step.dur,
      stop = (does: Doing, path: Stop["path"]) => [
        { does, from, long, to: from + long, path, colour: e.strokeColor },
      ];
    if (e.type === "freedraw" && e.points!.length > 1)
      return stop("draw", (p) => along(e, e.points!)(glide(p)));
    if (e.type === "text") return stop("write", writing(e));
    return e.type === "image" ? stop("place", dragging(e)) : [];
  });
  for (const g of step.pointer ?? []) {
    const from = g.at * step.dur,
      long = g.dur * step.dur;
    all.push({
      does: "point",
      from,
      long,
      to: from + long,
      path: (p) => along({ x: 0, y: 0 }, g.path)(glide(p)),
    });
  }
  const out: Stop[] = [];
  for (const s of all.sort((a, b) => a.from - b.from)) {
    // nobody sees it work outside the picture
    if (!shown(s.path(0.5))) continue;
    const last = out.at(-1);
    if (last && s.from < last.to + 40) {
      if (last.does !== "write") {
        if (s.from < last.to - 1) continue;
      } else {
        // it always gets to the next line or picture; of two words at once it writes the first
        const spare = s.from - last.from;
        if (spare < 80) {
          if (s.does === "write") continue;
          out.pop();
        } else last.to = Math.min(last.to, Math.max(last.from + spare * 0.4, s.from - LEAVE));
      }
    }
    out.push(s);
  }
  return out;
};
const known = new WeakMap<Plan, Stop[]>();
/**
 * Where the pointer is, `ms` into a step. `rest` is where on screen it was when the step began, and `seen` the camera at
 * any moment. Between jobs it stays where it is on screen, like a real one, while the board moves underneath.
 */
export const pointer = (
  step: Step,
  plan: Plan,
  ms: number,
  rest: Point,
  seen: (ms: number) => View,
  [W, H]: Point,
): Pointer | null => {
  if (!step.pointer) return null;
  const project = ([x, y]: Point, v: View): Point => [(x + v.x) * v.z, (y + v.y) * v.z],
    shown = (p: Point) => {
      const [x, y] = project(p, seen(step.dur));
      return x > 0 && y > 0 && x < W && y < H;
    },
    stops = known.get(plan) ?? stopsOf(step, plan, shown);
  known.set(plan, stops);
  const onScreen = (s: Stop, t: number, v: View): Point => {
      const [x, y] = project(s.path(cl((t - s.from) / s.long)), v),
        m = 0.02 * W;
      return [Math.max(m, Math.min(W - m, x)), Math.max(m, Math.min(H - m, y))];
    },
    now = seen(ms),
    i = stops.findLastIndex((s) => s.from <= ms),
    s = stops[i],
    next = stops[i + 1];
  const look = (d: Stop | undefined) => ({
    pen: d?.does === "draw" || d?.does === "write",
    colour: d?.colour ?? RED,
  });
  const trail =
    s?.does === "point" && ms < s.to + GLOW
      ? Array.from({ length: 28 }, (_, k) => ms - GLOW + (GLOW * k) / 27)
          .filter((t) => t >= s.from && t <= s.to)
          .map((t) => project(s.path((t - s.from) / s.long), now))
      : [];
  if (s && ms <= s.to) return { at: onScreen(s, ms, now), ...look(s), trail };
  const since = s?.to ?? 0,
    still = s ? onScreen(s, s.to, seen(s.to)) : rest,
    // a resting hand is never perfectly still
    calm = Math.min(1, (ms - since) / 900) * 0.0018 * W,
    here: Point = [still[0] + Math.sin(ms / 620) * calm, still[1] + Math.cos(ms / 810) * calm];
  if (!next) return { at: here, ...look(s), trail };
  const goal = onScreen(next, next.from, now),
    far = Math.hypot(goal[0] - still[0], goal[1] - still[1]) / W,
    takes = Math.max(1, Math.min(next.from - since, 220 + far * 700)),
    u = glide(cl((ms - (next.from - takes)) / takes)),
    bow = Math.sin(u * Math.PI) * 0.06;
  return {
    at: [
      lerp(here[0], goal[0], u) + (goal[1] - here[1]) * bow,
      lerp(here[1], goal[1], u) - (goal[0] - here[0]) * bow,
    ],
    ...look(u > 0.35 ? next : s),
    trail,
  };
};
