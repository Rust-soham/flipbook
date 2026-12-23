/**
 * Looks a drawing over the way a careful person would, and says what is wrong in words an agent can act on.
 * @module
 */
import { live } from "./anim.ts";
import { boxOf, measure } from "./shapes.ts";
import type { Box, El, Point, Step } from "./model.ts";
const SHAPES = new Set(["rectangle", "ellipse", "diamond", "embeddable"]);
const name = (e: El, label: string | undefined) => {
  const t = (e.text ?? label ?? "").replace(/\s+/g, " ").trim().slice(0, 28);
  return t ? `"${t}" (${e.id})` : e.id;
};
const over = (a: El, b: Box) => [
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
];
const holds = (a: El, b: Box, m = 2) =>
  b.x >= a.x - m &&
  b.y >= a.y - m &&
  b.x + b.width <= a.x + a.width + m &&
  b.y + b.height <= a.y + a.height + m;
/** Does the segment p-q pass through the box, ignoring a graze along its edge? */
const crosses = (p: Point, q: Point, b: Box, inset = 6) => {
  const x1 = b.x + inset,
    y1 = b.y + inset,
    x2 = b.x + b.width - inset,
    y2 = b.y + b.height - inset;
  if (x2 <= x1 || y2 <= y1) return false;
  let a = 0,
    z = 1;
  const dx = q[0] - p[0],
    dy = q[1] - p[1];
  for (const [d, s] of [
    [-dx, p[0] - x1],
    [dx, x2 - p[0]],
    [-dy, p[1] - y1],
    [dy, y2 - p[1]],
  ]) {
    if (!d) {
      if (s < 0) return false;
      continue;
    }
    const r = s / d;
    if (d < 0) a = Math.max(a, r);
    else z = Math.min(z, r);
    if (a > z) return false;
  }
  return (z - a) * Math.hypot(dx, dy) > 10;
};
/** A library drawing counts as one shape: how its parts lie on each other is the artist's business. */
const whole = (els: El[]): El[] => {
  const stamps = Map.groupBy(els, (e) => (e.customData?.stamp ? e.groupIds[0] : undefined));
  return [
    ...(stamps.get(undefined) ?? []),
    ...[...stamps].flatMap(([id, parts]): El[] =>
      id === undefined ? [] : [{ ...parts[0], ...boxOf(parts)!, id, type: "rectangle", text: undefined }],
    ),
  ];
};
/**
 * Find what a careful person would fix: overlaps, text that does not fit, things that cannot be read.
 *
 * @param max Say at most this many things.
 * @returns One sentence per problem. Empty when the drawing is fine.
 */
export const check = (step: Step, max = 8) => {
  const els = whole(live(step.elements).filter((e) => (e.opacity ?? 100) > 0)),
    out: string[] = [],
    label = new Map(els.filter((e: El) => e.containerId).map((e: El) => [e.containerId, e]));
  const shapes = els.filter((e: El) => SHAPES.has(e.type)),
    texts = els
      .filter((e: El) => e.type === "text" && !e.containerId)
      .map((e: El) => {
        const [w, h] = measure(e.text!, e.fontSize!),
          width = Math.min(w, e.width || w);
        return { ...e, x: e.x + (e.textAlign === "center" ? (e.width - width) / 2 : 0), width, height: h };
      });
  const say = (m: string) => out.push(m),
    nm = (e: El) => name(e, label.get(e.id)?.text);
  for (const s of shapes) {
    const t = label.get(s.id);
    if (!t) continue;
    const [w, h] = measure(t.text!, t.fontSize!),
      k = s.type === "rectangle" ? 1 : 0.72;
    if (w > s.width * k - 6 || h > s.height * k - 2)
      say(
        `Label ${nm(s)} does not fit its box: needs about ${Math.ceil(w / k + 24)}x${Math.ceil(h / k + 12)}, has ${Math.round(s.width)}x${Math.round(s.height)}.`,
      );
  }
  const shift = (a: El, b: Box) => {
    const [w, h] = over(a, b);
    return w < h ? `${Math.ceil(w) + 12}px sideways` : `${Math.ceil(h) + 12}px up or down`;
  };
  for (let i = 0; i < shapes.length; i++)
    for (let j = i + 1; j < shapes.length; j++) {
      const a = shapes[i],
        b = shapes[j],
        [w, h] = over(a, b);
      if (w < 5 || h < 5 || holds(a, b) || holds(b, a)) continue;
      if (!label.has(a.id) && Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2) continue; // a deliberate stack of cards
      say(`${nm(a)} and ${nm(b)} overlap. Move one ${shift(a, b)}.`);
    }
  texts.forEach((t, i) => {
    for (const s of shapes) {
      const [w, h] = over(t, s);
      if (w > 6 && h > 5 && !holds(s, t, 4)) say(`Text ${nm(t)} runs into ${nm(s)}. Move it ${shift(t, s)}.`);
      else if (w > 6 && h > 5 && label.has(s.id)) say(`Text ${nm(t)} sits on top of the label of ${nm(s)}.`);
    }
    for (const u of texts.slice(i + 1)) {
      const [w, h] = over(t, u);
      if (w > 6 && h > 6) say(`Texts ${nm(t)} and ${nm(u)} overlap. Move one ${shift(t, u)}.`);
    }
  });
  for (const a of els) {
    if (a.type !== "arrow" && a.type !== "line") continue;
    const P = a.points!.map((p): Point => [a.x + p[0], a.y + p[1]]),
      ends = new Set([a.startBinding?.elementId, a.endBinding?.elementId]);
    const hit = (b: Box) => P.slice(1).some((q, i) => crosses(P[i], q, b)),
      has = (b: Box, p: Point) =>
        p[0] > b.x - 12 && p[0] < b.x + b.width + 12 && p[1] > b.y - 12 && p[1] < b.y + b.height + 12;
    for (const s of shapes)
      if (!ends.has(s.id) && !has(s, P[0]) && !has(s, P[P.length - 1]) && hit(s))
        say(`${a.type === "arrow" ? "Arrow" : "Line"} ${a.id} passes through ${nm(s)}. Route it around.`);
    for (const t of texts)
      if (a.type === "arrow" && hit({ ...t })) say(`Arrow ${a.id} runs through the text ${nm(t)}.`);
  }
  const all = boxOf(els),
    view = step.camera ?? all;
  if (view) {
    const z = Math.min(2, (1920 - 120) / view.width, (1080 - 230) / view.height),
      small = els.filter(
        (e: El) => e.type === "text" && e.fontSize! * z < 17 && over(e, view)[0] > 0 && over(e, view)[1] > 0,
      );
    if (small.length)
      say(
        `${small.length === 1 ? `Text ${nm(small[0])}` : `${small.length} texts, e.g. ${nm(small[0])},`} would be tiny in a video (${Math.round(small[0].fontSize! * z)}px of 1080). Point the camera closer, use bigger text, or split the canvas.`,
      );
  }
  return out.length > max ? [...out.slice(0, max), `...and ${out.length - max} more.`] : out;
};
