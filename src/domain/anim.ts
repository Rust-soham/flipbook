/**
 * Pure animation core: given two steps and a time 0..1, return the elements to show.
 * An animation is never authored directly. It is the difference between two drawings.
 * @module
 */
import type { Box, El, Point, Step, View } from "./model.ts";

/** Keep a number between 0 and 1. */
export const cl = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** Starts and lands without a jolt: the smoothest way to get from one place to another (minimum jerk). */
export const glide = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
/** The value a fraction `t` of the way from `a` to `b`. */
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** The elements that are not deleted. Excalidraw keeps deleted ones around, marked. */
export const live = (els: El[]) => els.filter((e) => !e.isDeleted);

const parse = (c: string | undefined) => {
  if (!c || c === "transparent") return null;
  let h = /^#([0-9a-f]{3,8})$/i.exec(c)?.[1];
  if (!h) return undefined;
  if (h.length < 6) h = [...h].map((x) => x + x).join("");
  return [0, 2, 4, 6].map((i) => (h.length > i ? parseInt(h.slice(i, i + 2), 16) : 255));
};
/**
 * The colour a fraction `t` of the way from `a` to `b`. A colour it cannot read switches halfway;
 * "transparent" fades.
 */
export const mixColor = (a: string, b: string, t: number) => {
  if (a === b || t >= 1) return b;
  if (t <= 0) return a;
  let x = parse(a),
    y = parse(b);
  if (x === undefined || y === undefined) return t < 0.5 ? a : b;
  if (!x && !y) return b;
  x ??= [...y!.slice(0, 3), 0];
  y ??= [...x.slice(0, 3), 0];
  const to = y;
  return (
    "#" +
    x
      .map((v, i) =>
        Math.round(lerp(v, to[i], t))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
};

/** Cut a polyline at fraction t of its length: this is what makes arrows draw themselves. */
export const cutPoints = (pts: Point[], t: number) => {
  if (t >= 1 || pts.length < 2) return pts;
  const seg = pts.slice(1).map((p: Point, i: number) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let left = seg.reduce((a: number, b: number) => a + b, 0) * Math.max(t, 0.001);
  const out = [pts[0]];
  for (let i = 0; i < seg.length; i++) {
    if (left <= seg[i]) {
      const k = seg[i] ? left / seg[i] : 0;
      out.push([lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)]);
      break;
    }
    out.push(pts[i + 1]);
    left -= seg[i];
  }
  return out;
};
/** Is it made of points, rather than being a box? */
export const linear = (e: El) => e.type === "arrow" || e.type === "line" || e.type === "freedraw";
const IGNORE = new Set<string>([
  "version",
  "versionNonce",
  "updated",
  "index",
  "boundElements",
  "seed",
  "customData",
  "startBinding",
  "endBinding",
]);
/** Same picture, ignoring bookkeeping fields. */
export const same = (a: El, b: El) => {
  if (a === b) return true;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof El>)
    if (!IGNORE.has(k) && JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) return false;
  return true;
};

/**
 * People often copy a box and retype the old one, or cut and paste. The ids then say "the box stayed
 * and a new one appeared", but the viewer sees the labelled thing move. So when a new item carries a
 * label whose old owner is gone or now says something else, treat it as that item, moved.
 */
const follow = (P: Map<string, El>, N: Map<string, El>) => {
  const labels = (m: Map<string, El>) =>
    new Map([...m.values()].filter((e) => e.containerId).map((e) => [e.containerId!, e]));
  const pl = labels(P),
    nl = labels(N),
    says = (e: El, l: Map<string, El>) => (e.type === "text" ? e.text : l.get(e.id)?.text)?.trim();
  const roots = (m: Map<string, El>) => [...m.values()].filter((e) => !e.containerId && !linear(e));
  const fresh = roots(N).filter((e) => !P.has(e.id)),
    old = roots(P);
  for (const e of fresh) {
    const t = says(e, nl);
    if (!t) continue;
    const from = old.find(
      (o) =>
        P.get(o.id) === o &&
        o.type === e.type &&
        says(o, pl) === t &&
        (!N.has(o.id) || says(N.get(o.id)!, nl) !== t),
    );
    if (!from) continue;
    const a = pl.get(from.id),
      b = nl.get(e.id);
    P.delete(from.id);
    P.set(e.id, { ...from, id: e.id });
    if (a && b) {
      P.delete(a.id);
      P.set(b.id, { ...a, id: b.id, containerId: e.id });
    }
  }
};

/** What changes between two steps, in drawing order. Labels follow their shape. */
export const diff = (prev: El[], next: El[]) => {
  const P = new Map(live(prev).map((e) => [e.id, e])),
    N = new Map(live(next).map((e) => [e.id, e]));
  follow(P, N);
  const added = [...N.values()].filter((e) => !P.has(e.id)),
    removed = [...P.values()].filter((e) => !N.has(e.id));
  const changed = [...N.values()].filter((e) => P.has(e.id) && !same(P.get(e.id)!, e));
  return { P, N, added, removed, changed };
};
/** The shapes that end up somewhere else in the next step, with both versions. These get a trail to bend. */
export const moved = (prev: El[], next: El[]) => {
  const { P, changed } = diff(prev, next);
  return changed
    .filter((e) => !e.containerId && !linear(e))
    .map((e) => ({ id: e.id, from: P.get(e.id)!, to: e }))
    .filter(
      ({ from, to }) =>
        Math.hypot(
          from.x + from.width / 2 - to.x - to.width / 2,
          from.y + from.height / 2 - to.y - to.height / 2,
        ) > 4,
    );
};

/** One thing that happens in a step: something arrives, changes or leaves. */
export interface Track {
  id: string;
  kind: "in" | "move" | "out";
  at: number;
  dur: number;
  type: El["type"];
  /** The person set the time, rather than the automatic order. */
  custom: boolean;
  text: string;
}
/** Everything that changes in a step, and when. */
export interface Plan extends ReturnType<typeof diff> {
  tracks: Track[];
  /** How far along an element is, 0 to 1, at a moment of the step. */
  progress: (id: string, t: number) => number;
}

/**
 * When each change happens, as fractions of the step. Every change is one track: something arriving
 * ("in"), changing ("move") or leaving ("out"). Labels ride with their shape, and arrows with the shape
 * they are attached to. step.timing[id] = {at, dur} overrides the automatic order.
 *
 * @param prev The drawing this step starts from: the one before it, or nothing at the start of a canvas.
 */
export const schedule = (prev: El[], step: Step): Plan => {
  const d = diff(prev, step.elements),
    { P, N, added, removed, changed } = d;
  const seq = step.order !== "together",
    busy = changed.length || removed.length,
    a0 = busy ? 0.45 : 0;
  const ids = (l: El[]) => new Set(l.map((e: El) => e.id)),
    A = ids(added),
    R = ids(removed),
    M = ids(changed);
  const owner = new Map<string, string>(),
    tracks: Track[] = [];
  const own = (e: El, set: Set<string>) => {
    if (e.containerId && set.has(e.containerId)) return e.containerId;
    if (set === M && linear(e))
      for (const b of [e.startBinding, e.endBinding]) {
        const o = b && N.get(b.elementId);
        if (o && M.has(o.id) && !linear(o)) return o.id;
      }
    return e.id;
  };
  const put = (
    list: El[],
    set: Set<string>,
    kind: Track["kind"],
    slot: (i: number, n: number) => [number, number],
  ) => {
    for (const e of list) owner.set(e.id, own(e, set));
    const roots = list.filter((e: El) => owner.get(e.id) === e.id);
    roots.forEach((e: El, i: number) => {
      let [at, dur] = slot(i, roots.length);
      // when only the words in a box change, the box's own time still counts
      const c = step.timing?.[e.id] ?? step.timing?.[e.containerId ?? ""];
      if (c) {
        at = Math.max(0, Math.min(0.98, c.at));
        dur = Math.max(0.02, Math.min(1 - at, c.dur));
      }
      tracks.push({
        id: e.id,
        kind,
        at,
        dur,
        type: e.type,
        custom: !!c,
        text: (
          e.text ??
          list.find((x) => x.containerId === e.id)?.text ??
          [...N.values(), ...P.values()].find((x) => x.containerId === e.id)?.text ??
          ""
        )
          .replace(/\s+/g, " ")
          .trim(),
      });
    });
  };
  put(removed, R, "out", () => [0, 0.35]);
  put(changed, M, "move", () => [0, added.length ? 0.55 : 1]);
  put(added, A, "in", (i: number, n) => {
    const w = seq ? Math.min(1, 1.6 / Math.max(n, 1.6)) : 1,
      s = seq && n > 1 ? (i / (n - 1)) * (1 - w) : 0;
    return [a0 + (1 - a0) * s, (1 - a0) * w];
  });
  const by = new Map(tracks.map((x) => [x.id, x]));
  return {
    ...d,
    tracks,
    progress: (id, t) => {
      const k = by.get(owner.get(id)!);
      return k ? cl((t - k.at) / k.dur) : 1;
    },
  };
};

/* ---- camera and clock, shared by the player and the video export ---- */
/**
 * The zoom and scroll that show a box in a window, leaving room for the caption.
 *
 * @param W Width of the window, in px.
 * @param H Height of the window, in px.
 */
export const fitView = (b: Box, W: number, H: number): View => {
  const k = Math.min(W / 1920, H / 1080),
    z = Math.min(
      2.4 * Math.max(k, 0.5),
      Math.max(0.05, Math.min((W - 120 * k) / (b.width || 1), (H - 230 * k) / (b.height || 1))),
    );
  return { z, x: W / 2 / z - b.x - b.width / 2, y: (H - 140 * k) / 2 / z - b.y - b.height / 2 };
};
/* A long trip pulls back, glides over and lands, like someone leaning away from a big drawing (van Wijk and Nuij's
   zoom path). Null for short trips, where that would only feel like a wobble. */
const journey = (a: View, b: View, W: number, H: number) => {
  const c = (v: View): Point => [W / 2 / v.z - v.x, H / 2 / v.z - v.y],
    [p, q] = c(a),
    [r, s] = c(b),
    u = Math.hypot(r - p, s - q),
    w0 = W / a.z,
    w1 = W / b.z,
    R = 1.25;
  if (u < Math.max(w0, w1) * 0.5) return null;
  const f = (w: number, sign: number) => {
      const k = (w1 * w1 - w0 * w0 + sign * R ** 4 * u * u) / (2 * w * R * R * u);
      return Math.log(Math.sqrt(k * k + 1) - k);
    },
    r0 = f(w0, 1),
    S = (f(w1, -1) - r0) / R;
  return {
    S,
    at: (t: number) => {
      const d = R * t * S + r0,
        w = (w0 * Math.cosh(r0)) / Math.cosh(d),
        k = ((w0 / (R * R)) * (Math.cosh(r0) * Math.tanh(d) - Math.sinh(r0))) / u,
        z = W / w;
      return { z, x: W / 2 / z - lerp(p, r, k), y: H / 2 / z - lerp(q, s, k) };
    },
  };
};
/** Between two views: zoom evenly, and slide so the target stays steady. */
export const mixView = (a: View, b: View, t: number, W: number, H: number): View => {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const far = journey(a, b, W, H);
  if (far) return far.at(glide(t));
  const m = ease(cl(t)),
    z = a.z * Math.pow(b.z / a.z, m),
    k = Math.abs(b.z - a.z) < 1e-6 ? m : (1 / z - 1 / a.z) / (1 / b.z - 1 / a.z),
    c = (v: View): Point => [W / 2 / v.z - v.x, H / 2 / v.z - v.y],
    [p, q] = c(a),
    [r, s] = c(b);
  return { z, x: W / 2 / z - lerp(p, r, k), y: H / 2 / z - lerp(q, s, k) };
};
/** How long the old drawing takes to fade out when a new canvas starts, in ms. */
export const CUT = 450;
/** How long the camera takes, in ms: longer trips get more time, so they never blur past. */
const travel = (from: Box, to: Box) => {
  const a = fitView(from, 1920, 1080),
    b = fitView(to, 1920, 1080),
    far = journey(a, b, 1920, 1080);
  return Math.round(
    far ? Math.min(3000, 900 + far.S * 420) : 1100 + Math.min(900, Math.abs(Math.log(a.z / b.z)) * 350),
  );
};
const sameBox = (a: Box, b: Box) =>
  a === b || (a && b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);
/** One step as the player and the video export see it. Times are in ms. */
export interface Shot {
  step: Step;
  prev: El[];
  from: Box;
  to: Box;
  /** The camera moves during this step, for `cam` ms. */
  pan: boolean;
  cam: number;
  /** The step starts a new canvas. */
  cut: boolean;
  total: number;
  /** Time to read the caption afterwards. */
  rest: number;
}
/**
 * Everything the player needs to know about each step: where the camera goes and how long it all takes.
 *
 * @param boxes The box around each canvas, by canvas id. The camera shows it when a step has none of its own.
 */
export const reel = (list: Step[], boxes: Record<string, Box>): Shot[] =>
  list.map((s, i) => {
    const p = list[i - 1],
      same = p && p.scene === s.scene,
      to = s.camera ?? boxes[s.scene],
      from = same ? (p.camera ?? boxes[s.scene]) : to,
      pan = !sameBox(from, to),
      cam = pan ? travel(from, to) : 0;
    return {
      step: s,
      prev: same ? p.elements : [],
      from,
      to,
      pan,
      cam,
      cut: !!p && !same,
      total: Math.max(s.dur, cam),
      rest: 900 + s.name.length * 28,
    };
  });
