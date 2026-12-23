/**
 * Simple shapes for agents: from "a box called gpu" to full Excalidraw elements.
 * @module
 */
import GLYPHS from "./excalifont.json" with { type: "json" };
import { DARK, LIGHT } from "./colour.ts";
import type { Fresh } from "./language.ts";
import { fail } from "./problem.ts";
import type { Draft, Edits, El, Point, Step } from "./model.ts";

/** A new id, short enough for an agent to repeat. */
export const uid = () => Math.random().toString(36).slice(2, 10);
/** A random number, the way Excalidraw marks versions and seeds its wobbly lines. */
export const nonce = () => Math.floor(Math.random() * 2 ** 31);
/** New ids and marks for real use. */
export const random: Fresh = { id: uid, nonce, now: Date.now };
/** The shapes that can hold a label and a fill. */
export const SHAPES: readonly string[] = ["rectangle", "ellipse", "diamond"];
/** The area these elements cover, for pointing the camera at them. */
export const boxOf = (els: El[], pad = 0) => {
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity;
  for (const e of els) {
    const px = e.points?.map((p: Point) => p[0]) ?? [0, e.width],
      py = e.points?.map((p: Point) => p[1]) ?? [0, e.height];
    a = Math.min(a, e.x + Math.min(...px));
    b = Math.min(b, e.y + Math.min(...py));
    c = Math.max(c, e.x + Math.max(...px));
    d = Math.max(d, e.y + Math.max(...py));
  }
  return a === Infinity ? null : { x: a - pad, y: b - pad, width: c - a + 2 * pad, height: d - b + 2 * pad };
};
/** A complete Excalidraw element from the few fields that matter. */
export const raw = (o: Partial<El> & Pick<El, "id" | "type">, fresh: Fresh = random): El => ({
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  angle: 0,
  strokeColor: "#1e1e1e",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 2,
  strokeStyle: "solid",
  roughness: 1,
  opacity: 100,
  groupIds: [],
  frameId: null,
  roundness: null,
  seed: fresh.nonce(),
  version: 1,
  versionNonce: fresh.nonce(),
  isDeleted: false,
  boundElements: [],
  updated: fresh.now(),
  link: null,
  locked: false,
  ...o,
});
/** Real letter widths, so boxes can be sized and checked without a browser. */
export const measure = (t: string, s: number): Point => {
  const L = String(t).split("\n");
  return [
    Math.max(
      ...L.map((l) => [...l].reduce((n, c) => n + ((GLYPHS as Record<string, number>)[c] ?? 0.62), 0)),
    ) *
      s +
      2,
    L.length * s * 1.25,
  ];
};
const num = (v: unknown, k: string): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fail(`"${k}" must be a number`);
/**
 * Where a straight line from the middle of `b` towards (tx, ty) leaves the shape, plus a gap. Arrows start
 * and end there.
 */
export const edge = (b: El, tx: number, ty: number, gap = 8): Point => {
  const cx = b.x + b.width / 2,
    cy = b.y + b.height / 2,
    dx = tx - cx,
    dy = ty - cy,
    L = Math.hypot(dx, dy) || 1;
  const hw = b.width / 2,
    hh = b.height / 2,
    ax = Math.abs(dx),
    ay = Math.abs(dy);
  const k =
    b.type === "ellipse"
      ? 1 / Math.hypot(dx / hw, dy / hh)
      : b.type === "diamond"
        ? 1 / (ax / hw + ay / hh)
        : Math.min(ax ? hw / ax : Infinity, ay ? hh / ay : Infinity);
  return [cx + dx * k + (dx / L) * gap, cy + dy * k + (dy / L) * gap];
};
/** Turn the agent's create/update/delete lists into full elements for one step. */
export const agentChanges = (
  step: Pick<Step, "elements">,
  { create = [], update = [], remove = [] }: Edits,
  fresh: Fresh = random,
): El[] => {
  const all = new Map(step.elements.filter((e: El) => !e.isDeleted).map((e: El) => [e.id, e])),
    out = new Map();
  const set = (e: El) => {
    const c = { ...e, versionNonce: fresh.nonce(), version: (e.version ?? 0) + 1, updated: fresh.now() };
    all.set(c.id, c);
    out.set(c.id, c);
    return c;
  };
  const need = (id: string) => all.get(id) ?? fail(`No element "${id}" in this step.`);
  const label = (box: El, text: string | undefined, fontSize: number | undefined) => {
    const old = [...all.values()].find((e) => e.containerId === box.id);
    if (text === undefined && !old) return;
    const t = text ?? old?.text ?? "",
      fs = fontSize ?? old?.fontSize ?? 20;
    if (t === "") {
      if (old) {
        set({ ...old, isDeleted: true });
        all.delete(old.id);
      }
      return;
    }
    const [w, h] = measure(t, fs),
      id = old?.id ?? `${box.id}-label`;
    set({
      ...(old ??
        raw(
          {
            id,
            type: "text",
            fontFamily: 5,
            textAlign: "center",
            verticalAlign: "middle",
            containerId: box.id,
            lineHeight: 1.25,
            autoResize: true,
          },
          fresh,
        )),
      text: t,
      originalText: t,
      fontSize: fs,
      angle: box.angle,
      width: w,
      height: h,
      x: box.x + (box.width - w) / 2,
      y: box.y + (box.height - h) / 2,
    });
    if (!old) {
      const owner = all.get(box.id)!;
      set({ ...owner, boundElements: [...(owner.boundElements ?? []), { id, type: "text" }] });
    }
  };
  const route = (a: El): El => {
    const s = a.startBinding && all.get(a.startBinding.elementId),
      e = a.endBinding && all.get(a.endBinding.elementId);
    if (!s && !e) return a;
    const p0: Point = [a.x, a.y],
      pl = a.points!.at(-1)!,
      p1: Point = [a.x + pl[0], a.y + pl[1]],
      c = (b: El): Point => [b.x + b.width / 2, b.y + b.height / 2];
    const from = s ? edge(s, ...(e ? c(e) : p1)) : p0,
      to = e ? edge(e, ...(s ? c(s) : p0)) : p1;
    return {
      ...a,
      x: from[0],
      y: from[1],
      points: [
        [0, 0],
        [to[0] - from[0], to[1] - from[1]],
      ],
      width: Math.abs(to[0] - from[0]),
      height: Math.abs(to[1] - from[1]),
    };
  };
  const style = (c: Partial<Draft>) => ({
    ...(c.color && { strokeColor: c.color }),
    ...(c.fill && { backgroundColor: c.fill }),
    ...(c.dashed != null && { strokeStyle: c.dashed ? "dashed" : "solid" }),
    ...(c.opacity != null && { opacity: c.opacity }),
    ...(c.strokeWidth && { strokeWidth: c.strokeWidth }),
    ...(c.tilt != null && { angle: (c.tilt * Math.PI) / 180 }),
  });
  for (const c of create) {
    const id = c.id ?? uid();
    if (all.has(id)) fail(`Element "${id}" already exists. Use update.`);
    if (SHAPES.includes(c.type)) {
      const b = set(
        raw(
          {
            id,
            type: c.type as "rectangle" | "ellipse" | "diamond",
            x: num(c.x, "x"),
            y: num(c.y, "y"),
            width: num(c.width ?? 160, "width"),
            height: num(c.height ?? 80, "height"),
            roundness: c.type === "rectangle" ? { type: 3 } : c.type === "diamond" ? { type: 2 } : null,
            ...style(c),
          },
          fresh,
        ),
      );
      if (c.text) label(b, c.text, c.fontSize);
    } else if (c.type === "text") {
      const fs = c.fontSize ?? 20,
        [w, h] = measure(String(c.text ?? fail("text needs text")), fs);
      set(
        raw(
          {
            id,
            type: "text",
            x: num(c.x, "x"),
            y: num(c.y, "y"),
            width: w,
            height: h,
            text: c.text,
            originalText: c.text,
            fontSize: fs,
            fontFamily: 5,
            textAlign: "left",
            verticalAlign: "top",
            containerId: null,
            lineHeight: 1.25,
            autoResize: true,
            ...style(c),
          },
          fresh,
        ),
      );
    } else if (c.type === "arrow" || c.type === "line") {
      const pts: Point[] = c.points ?? [
          [0, 0],
          [0, 0],
        ],
        [ox, oy] = pts[0];
      if (!c.points && !(c.from && c.to))
        fail(`${c.type} needs "from" and "to" element ids, or "points" in canvas coordinates.`);
      const P = pts.map((p): Point => [p[0] - ox, p[1] - oy]),
        end = P[P.length - 1];
      const bind = (ref: string | undefined) => {
        if (!ref) return null;
        const b = need(ref);
        set({ ...b, boundElements: [...(b.boundElements ?? []), { id, type: "arrow" }] });
        return { elementId: ref, focus: 0, gap: 8 };
      };
      set(
        route(
          raw(
            {
              id,
              type: c.type,
              x: ox,
              y: oy,
              points: P,
              width: Math.abs(end[0]),
              height: Math.abs(end[1]),
              lastCommittedPoint: null,
              startArrowhead: null,
              endArrowhead: c.type === "arrow" ? "arrow" : null,
              startBinding: bind(c.from),
              endBinding: bind(c.to),
              ...(c.type === "arrow" && { elbowed: false }),
              ...style(c),
            },
            fresh,
          ),
        ),
      );
    } else if (c.type === "embed") {
      const m = c.embed ?? fail("embed needs a url"),
        w = num(c.width ?? 480, "width");
      set(
        raw(
          {
            id,
            type: "embeddable",
            x: num(c.x, "x"),
            y: num(c.y, "y"),
            width: w,
            height: num(c.height ?? Math.round(w / (("aspect" in m && m.aspect) || 4 / 3)), "height"),
            link: m.url,
            strokeColor: "transparent",
            roundness: { type: 3, value: 14 },
            customData: { embed: m },
            ...style(c),
          },
          fresh,
        ),
      );
    } else if (c.type === "image") {
      set(
        raw(
          {
            id,
            type: "image",
            x: num(c.x, "x"),
            y: num(c.y, "y"),
            width: num(c.width, "width"),
            height: num(c.height, "height"),
            strokeColor: "transparent",
            fileId: c.fileId ?? fail("image needs a file"),
            status: "saved",
            scale: [1, 1],
            ...(c.source && { customData: { source: c.source } }),
            ...style(c),
          } as Partial<El> & Pick<El, "id" | "type">,
          fresh,
        ),
      );
    } else fail(`Unknown type "${c.type}". Use rectangle, ellipse, diamond, text, arrow, line or embed.`);
  }
  for (const u of update) {
    const e = need(u.id),
      o: El = { ...e, ...style(u) };
    for (const k of ["x", "y", "width", "height"] as const) if (u[k] != null) o[k] = num(u[k], k);
    if (e.type === "text" && !e.containerId) {
      if (u.text != null || u.fontSize) {
        o.text = o.originalText = u.text ?? e.text ?? "";
        o.fontSize = u.fontSize ?? e.fontSize ?? 20;
        [o.width, o.height] = measure(o.text, o.fontSize);
      }
    }
    const b = set(o);
    if (e.type === "text" && e.containerId && u.text != null) label(need(e.containerId), u.text, u.fontSize);
    else if (SHAPES.includes(e.type)) {
      label(b, u.text, u.fontSize);
      for (const a of [...all.values()])
        if (a.type === "arrow" && (a.startBinding?.elementId === e.id || a.endBinding?.elementId === e.id))
          set(route(a));
    }
  }
  for (const id of remove) {
    need(id);
    for (const x of [...all.values()])
      if (x.id === id || x.containerId === id) {
        set({ ...x, isDeleted: true });
        all.delete(x.id);
      }
    for (const a of [...all.values()])
      if (a.startBinding?.elementId === id || a.endBinding?.elementId === id)
        set({
          ...a,
          startBinding: a.startBinding?.elementId === id ? null : a.startBinding,
          endBinding: a.endBinding?.elementId === id ? null : a.endBinding,
        });
  }
  return [...out.values()];
};
/** An element as agents get to read it: short, and in the words they also draw with. */
export const brief = (e: El) => ({
  id: e.id,
  type: e.type,
  x: Math.round(e.x),
  y: Math.round(e.y),
  width: Math.round(e.width),
  height: Math.round(e.height),
  ...(e.text && { text: e.text.slice(0, 200) }),
  ...(e.customData?.embed && {
    embed: e.link,
    title: "title" in e.customData.embed ? e.customData.embed.title : undefined,
  }),
  ...(e.containerId && { labelOf: e.containerId }),
  ...(e.strokeColor !== DARK && e.strokeColor !== LIGHT && { color: e.strokeColor }),
  ...(e.backgroundColor !== "transparent" && { fill: e.backgroundColor }),
  ...(e.startBinding && { from: e.startBinding.elementId }),
  ...(e.endBinding && { to: e.endBinding.elementId }),
});
