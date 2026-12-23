/**
 * What is on screen at one moment of a step. Pure: it says where everything is and how far along, never how to paint it.
 * @module
 */
import { cl, glide, lerp, linear, live, mixColor, schedule, type Plan } from "./anim.ts";
import type { El, Point, Step } from "./model.ts";

/** One element at one moment. */
export interface Pose {
  /** Where it is, how big, which colours and how solid, right now. */
  el: El;
  /** The drawing to show there. */
  art: El;
  /** The drawing it is turning from, while it changes shape or wording. */
  from?: El;
  /** How far it has turned, 0 to 1. */
  mix: number;
  /** How much of it has been drawn or written, 0 to 1. */
  reveal: number;
}
const rest = (e: El): Pose => ({ el: e, art: e, mix: 1, reveal: 1 });
const soft = (t: number) => {
  const k = cl(t);
  return k * k * (3 - 2 * k);
};
/** Quick to arrive, slow to settle. */
const settle = (t: number) => 1 - (1 - t) ** 3;
/** An arriving shape grows by at most this much, so a small box pops in and a whole sky only fades. */
const GROW = 40,
  SLAP = 0.16;
const grown = (e: El, k: number): El => ({
  ...e,
  x: e.x + (e.width * (1 - k)) / 2,
  y: e.y + (e.height * (1 - k)) / 2,
  width: e.width * k,
  height: e.height * k,
});

/** How far a picture still is from its place while the pointer drags it in. */
export const carried = (e: El, p: number): Point => {
  const left = 1 - glide(cl(p));
  return [Math.min(420, e.width * 0.45) * left, Math.min(300, e.height * 0.4) * left];
};

const arriving = (e: El, p: number, byHand: boolean): Pose => {
  if (linear(e)) return { ...rest(e), reveal: glide(p) };
  if (e.type === "text" && !e.containerId && e.textAlign === "left") return { ...rest(e), reveal: p };
  const size = Math.max(e.width, e.height, 1);
  if (e.type === "image") {
    // slapped down like a photo on a table: a little too big and askew, then flat
    const s = settle(p),
      k = 1 + SLAP * (1 - s),
      [dx, dy] = byHand ? carried(e, p) : [0, 0];
    return {
      ...rest(e),
      el: {
        ...grown({ ...e, x: e.x + dx, y: e.y + dy }, k),
        opacity: e.opacity * soft(p * 2.5),
        angle: e.angle - 0.06 * (1 - s),
      },
    };
  }
  const k = e.containerId || e.type === "embeddable" ? 1 : 1 - Math.min(0.14, GROW / size) * (1 - settle(p));
  return {
    ...rest(e),
    el: { ...grown(e, k), opacity: e.opacity * soft(p * 1.4) },
  };
};
const changing = (f: El, e: El, q: number, bend?: { x: number; y: number }): Pose => {
  const m = glide(q),
    arc = 4 * m * (1 - m),
    turn = ((e.angle - f.angle + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return {
    el: {
      ...e,
      x: lerp(f.x, e.x, m) + (bend ? bend.x * arc : 0),
      y: lerp(f.y, e.y, m) + (bend ? bend.y * arc : 0),
      width: lerp(f.width, e.width, m),
      height: lerp(f.height, e.height, m),
      angle: f.angle + turn * m,
      opacity: lerp(f.opacity, e.opacity, m),
      strokeWidth: lerp(f.strokeWidth, e.strokeWidth, m),
      strokeColor: mixColor(f.strokeColor, e.strokeColor, m),
      backgroundColor: mixColor(f.backgroundColor, e.backgroundColor, m),
      ...(e.type === "text" && { fontSize: lerp(f.fontSize!, e.fontSize!, m) }),
    },
    art: e,
    from: f,
    mix: m,
    reveal: 1,
  };
};
/** Everything on screen at t (0 to 1) of a step, from back to front. */
export const poses = (prev: El[], step: Step, t: number, plan: Plan = schedule(prev, step)): Pose[] => {
  if (t >= 1) return live(step.elements).map(rest);
  const { P, N, added, changed, progress } = plan,
    isNew = new Set(added.map((e) => e.id)),
    isChanged = new Set(changed.map((e) => e.id));
  const out: Pose[] = [];
  // Something that leaves stays at its own depth while it fades: just above whatever was under it.
  const over = new Map<string | null, El[]>();
  let under: string | null = null;
  for (const e of P.values()) {
    if (N.has(e.id)) under = e.id;
    else over.set(under, [...(over.get(under) ?? []), e]);
  }
  const leave = (id: string | null) => {
    for (const e of over.get(id) ?? []) {
      const p = progress(e.id, t);
      if (p < 1) out.push({ ...rest(e), el: { ...e, opacity: e.opacity * (1 - soft(p)) } });
    }
  };
  leave(null);
  for (const e of live(step.elements)) {
    const p = progress(e.id, t);
    if (isNew.has(e.id)) {
      if (p > 0) out.push(p < 1 ? arriving(e, p, !!step.pointer) : rest(e));
    } else if (isChanged.has(e.id)) {
      const f = P.get(e.id)!;
      out.push(p <= 0 ? rest(f) : p >= 1 ? rest(e) : changing(f, e, p, step.bends?.[e.containerId ?? e.id]));
    } else out.push(rest(e));
    leave(e.id);
  }
  return out;
};
