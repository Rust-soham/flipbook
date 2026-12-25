/**
 * The drawing language agents write scripts in. It works on a copy of the board and returns a list of changes.
 * Everything drawn is an "item" with a box (x, y, w, h). Layouts take items and return an item, so they nest.
 * @module
 */
import { same } from "../domain/anim.ts";
import { draft } from "../domain/decide.ts";
import { placeStamp, type Stamp } from "../domain/stamp.ts";
import type { Op } from "../domain/language.ts";
import { folderAt, stepOf, stepsIn } from "../domain/queries.ts";
import { LIGHT } from "../domain/colour.ts";
import { fail } from "../domain/problem.ts";
import { agentChanges, boxOf, edge, measure, random, raw, uid } from "../domain/shapes.ts";
import type {
  Board,
  Box,
  Draft,
  Edits,
  El,
  Folder,
  Gesture,
  Picture,
  Point,
  Scene,
  Step,
} from "../domain/model.ts";
import { provider } from "./providers.ts";

const COLOR: Record<string, string> = {
  yellow: "#ffd43b",
  blue: "#74b9f5",
  green: "#7ddb92",
  pink: "#f795b8",
  violet: "#b49dfa",
  purple: "#b49dfa",
  orange: "#ffb866",
  red: "#ff8787",
  pen: "#ff5a52",
  grey: "#39404f",
  gray: "#39404f",
  panel: "#1f1c2e",
  muted: "#a3abba",
  white: LIGHT,
  none: "transparent",
};
const SIZE: Record<string, number> = { s: 16, m: 20, l: 28, xl: 44 };
/** A drawn element. `behind` marks a frame that belongs under everything else. */
type Drawn = El & { behind?: boolean };
type StepOp = Extract<Op, { op: "step" }>;
/** The step being drawn: a new one, or an open one that is being edited. */
interface Working extends Step {
  elements: Drawn[];
  /** Where a new step goes in the list of changes. */
  op?: StepOp;
  /** Ids that were there when it started. */
  had?: Set<string>;
  from?: string;
  edited?: boolean;
  /** It is the last step of its canvas, so step() may follow it. */
  last?: boolean;
  /** The script aimed the camera. */
  cam?: boolean;
}
interface Style {
  fill?: string;
  color?: string;
  dashed?: boolean;
  opacity?: number;
  /** Turned clockwise, in degrees. */
  tilt?: number;
}
interface Pen {
  id?: string;
  color?: string;
  fill?: string;
  /** Line width in px. */
  width?: number;
  straight?: boolean;
  seconds?: number;
}
interface Motion {
  seconds?: number;
  bend?: number;
}
type TreeData = string | number | [string, ...TreeData[]] | ({ text: string; children?: TreeData[] } & Style);

const color = (c?: string | null) =>
  c == null
    ? undefined
    : (COLOR[c] ??
      (/^#[0-9a-f]{3,8}$/i.test(c)
        ? c
        : fail(`Unknown colour "${c}". Use ${Object.keys(COLOR).join(", ")} or hex.`)));
const size = (s?: string | number | null): number =>
  s == null
    ? 20
    : (SIZE[s] ??
      (typeof s === "number" && Number.isFinite(s)
        ? s
        : fail(`Unknown size "${s}". Use s, m, l, xl or a number.`)));
const wrap = (t: unknown, n?: number) =>
  n
    ? String(t)
        .split("\n")
        .map((l) =>
          l
            .split(" ")
            .reduce<string[]>(
              (a, w) =>
                a.at(-1) && (a.at(-1) + " " + w).length <= n
                  ? [...a.slice(0, -1), a.at(-1) + " " + w]
                  : a.at(-1) === ""
                    ? [w]
                    : [...a, w],
              [""],
            )
            .join("\n"),
        )
        .join("\n")
    : String(t);

/** The time a pen needs to get from one line to the next. */
const LIFT = 0.09;
const SIDES = ["right", "left", "below", "above"] as const;
const bare = ({ behind: _, ...e }: Drawn): El => e;

/** `stamps` are the library drawings fetched so far, by the name the script used, and `pictures` the pictures by their
 * link. `needs` and `wants` collect the missing ones. */
export const build = (
  doc: Board,
  stamps: Record<string, Stamp> = {},
  pictures: Record<string, Picture> = {},
) => {
  const needs = new Set<string>(),
    wants = new Set<string>();
  /** Follows the script's edits of steps that were already there. New steps are only in `ops`. */
  const copy = draft(doc, random);
  const ops: Op[] = [],
    base = new Map(doc.steps.map((s) => [s.id, new Map(s.elements.map((e) => [e.id, e]))]));
  let scene: Scene,
    st: Working | null = null,
    when: Record<string, [at: number, dur: number]> = {},
    clock = 0,
    busy = 0,
    par = false,
    fresh = new Set<string>(),
    pending = false,
    seconds: number | null = null,
    within = Infinity,
    /** Is there a hand on screen? Then it can only do one thing at a time, and it is free again at `free`. */
    hand = false,
    free = 0,
    gestures: Gesture[] = [];
  const need = (): Working => st ?? fail("Start with canvas(name) or open(name).");
  const live = () => need().elements.filter((e) => !e.isDeleted);
  const el = (id: string): Drawn =>
    live().find((e) => e.id === id) ??
    fail(
      `"${id}" is not in this step. Here: ${live()
        .filter((e) => !e.containerId)
        .map((e) => e.id)
        .slice(0, 40)
        .join(", ")}`,
    );
  const edit = (o: Edits) => {
    const st = need();
    for (const e of agentChanges(st, o)) {
      const i = st.elements.findIndex((x) => x.id === e.id);
      if (i < 0) st.elements.push(e);
      else st.elements[i] = e;
    }
  };
  const time = (id: string, dur: number) => {
    when[id] = when[id] ? [Math.min(when[id][0], clock), Math.max(dur, when[id][1])] : [clock, dur];
    busy = Math.max(busy, clock + dur);
    if (!par) clock += dur * 0.7;
  };
  const close = () => {
    if (st?.edited) {
      // hand the edit to our copy of the board, so later parts of the script see it
      const s = st,
        was = new Map(stepOf(copy.board, s.id).elements.map((e) => [e.id, e])),
        changed = s.elements
          .filter((e) => {
            const b = was.get(e.id);
            return b ? !same(b, e) : !e.isDeleted;
          })
          .map(({ behind, ...e }) => ({ ...e, index: behind && !was.has(e.id) ? "Zz" : e.index }));
      if (changed.length || s.cam)
        ops.push({
          op: "edit",
          stepId: s.id,
          elements: structuredClone(changed),
          ...(s.cam && { camera: s.camera }),
        });
      copy.do({ type: "draw", stepId: s.id, elements: structuredClone(changed) });
      if (s.cam) copy.do({ type: "set-step", id: s.id, set: { camera: s.camera } });
      st = null;
      return;
    }
    if (!st) return;
    if (busy > within) {
      // draw the end a little faster, so that it is done in time
      const soon = (a: number) => Math.min(a, within - 0.12);
      for (const [id, [a, d]] of Object.entries(when))
        when[id] = [soon(a), Math.max(0.12, Math.min(within, a + d) - soon(a))];
      gestures = gestures.map((g) => ({
        ...g,
        at: soon(g.at),
        dur: Math.max(0.12, Math.min(within, g.at + g.dur) - soon(g.at)),
      }));
      busy = within;
    }
    const all = Math.max(0.6, busy),
      { op, had, from, cam: _, ...rest } = st,
      out: Step = { ...rest, dur: Math.round((seconds ?? all) * 1000), elements: live() };
    out.timing = Object.fromEntries(
      Object.entries(when)
        .filter(
          ([id]) => out.elements.some((e) => e.id === id) || base.get(from ?? "")?.has(id) || had?.has(id),
        )
        .map(([id, [a, d]]) => [
          id,
          { at: Math.min(0.98, a / all), dur: Math.max(0.02, Math.min(1, d / all)) },
        ]),
    );
    if (hand) out.pointer = gestures.map((g) => ({ ...g, at: g.at / all, dur: Math.min(1, g.dur / all) }));
    if (op) op.step = out;
  };
  const start = (from: Step | null, after?: string, name = "") => {
    const step: Step = {
        id: uid(),
        scene: scene.id,
        name: String(name).slice(0, 200),
        dur: 0,
        order: "sequence",
        bends: {},
        timing: {},
        camera: from?.camera ?? null,
        elements: from ? structuredClone(from.elements.filter((e) => !e.isDeleted)) : [],
      },
      op: StepOp = { op: "step", step, after };
    ops.push(op);
    st = { ...step, op, had: new Set(step.elements.map((e) => e.id)), from: from?.id };
    when = {};
    clock = 0;
    busy = 0;
    free = 0;
    gestures = [];
    seconds = null;
    within = Infinity;
    fresh = new Set();
  };

  /* items */
  class Item {
    ids: string[];
    /** The shape arrows attach to, when the item is or has one. */
    main: string | null;
    /** What tree() made, by id. */
    nodes?: Record<string, Item>;
    constructor(ids: string[], main?: string) {
      this.ids = ids;
      this.main = main ?? (ids.length === 1 ? ids[0] : null);
    }
    get id() {
      return this.main ?? this.ids[0];
    }
    get box() {
      const b = boxOf(this.ids.map(el));
      return b ?? fail("Empty group.");
    }
    get x() {
      return this.box.x;
    }
    get y() {
      return this.box.y;
    }
    get w() {
      return this.box.width;
    }
    get h() {
      return this.box.height;
    }
    get text() {
      const e = el(this.id);
      return e.text ?? live().find((x) => x.containerId === e.id)?.text ?? "";
    }
  }
  /** Anything a script may point with: an item, an id, or a list of them. */
  type Thing = Item | string | null | undefined | Thing[];
  type Things = Thing[];
  interface Place {
    at?: Point;
    right?: Thing;
    left?: Thing;
    below?: Thing;
    above?: Thing;
    gap?: number;
    align?: "start" | "center" | "end";
  }
  interface Shape extends Place, Style {
    id?: string;
    size?: string | number;
    wrap?: number;
    w?: number;
    h?: number;
  }
  /** An element by its id, or a stamp by the id of its group. */
  const named = (id: string) => {
    const parts = live().filter((e) => e.customData?.stamp && e.groupIds[0] === id);
    return new Item(parts.length ? parts.map((e) => e.id) : [el(id).id]);
  };
  const item = (v: Thing): Item =>
    v instanceof Item
      ? v
      : Array.isArray(v)
        ? group(v)
        : typeof v === "string"
          ? named(v)
          : fail(
              `Expected something drawn, got ${v === undefined ? "nothing" : JSON.stringify(v)?.slice(0, 60)}.`,
            );
  const group = (l: Things): Item => {
    const f = (l.flat(9) as Thing[]).filter((x) => x != null).map(item);
    if (!f.length) fail("This needs at least one item.");
    return new Item([...new Set(f.flatMap((i) => i.ids))]);
  };
  const slug = (t: unknown, kind: string) => {
    const s =
      String(t ?? "")
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 28) || kind;
    let id = s,
      n = 2;
    while (need().elements.some((e) => (e.id === id || e.groupIds[0] === id) && !e.isDeleted) || when[id])
      id = `${s}-${n++}`;
    return id;
  };
  const spot = (o: Place, w: number, h: number, mine = new Set<string>()): Point => {
    if (o.at) {
      const [x, y] = o.at;
      if (![x, y].every(Number.isFinite)) fail("at needs [x, y] numbers.");
      return [x, y];
    }
    const k = SIDES.find((d) => o[d] != null);
    if (k) {
      const b = item(o[k]).box,
        g = o.gap ?? 60,
        a = o.align ?? "center",
        al = (s: number, len: number, n: number) =>
          a === "start" ? s : a === "end" ? s + len - n : s + (len - n) / 2;
      return k === "right"
        ? [b.x + b.width + g, al(b.y, b.height, h)]
        : k === "left"
          ? [b.x - g - w, al(b.y, b.height, h)]
          : k === "below"
            ? [al(b.x, b.width, w), b.y + b.height + g]
            : [al(b.x, b.width, w), b.y - g - h];
    }
    const rest = boxOf(live().filter((e) => !mine.has(e.id) && !mine.has(e.containerId ?? "")));
    return rest ? [rest.x, rest.y + rest.height + (o.gap ?? 60)] : [0, 0];
  };
  /* shift items; things drawn in this step are simply placed, older ones glide */
  const shift = (it: Item, dx: number, dy: number, o: Motion = {}) => {
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return it;
    const quick = par,
      at = clock;
    par = true;
    for (const id of it.ids) {
      const e = el(id);
      if (e.type === "arrow" && (e.startBinding || e.endBinding)) continue;
      edit({ update: [{ id, x: e.x + dx, y: e.y + dy }] });
      if (!fresh.has(id)) {
        clock = at;
        time(id, o.seconds ?? 0.9);
        if (o.bend) {
          const L = Math.hypot(dx, dy);
          need().bends[id] = { x: (dy / L) * o.bend, y: (-dx / L) * o.bend };
        }
      }
    }
    par = quick;
    if (!par && it.ids.some((id) => !fresh.has(id))) clock = at + (o.seconds ?? 0.9) * 0.7;
    return it;
  };
  const put = (it: Item, x: number, y: number, o?: Motion) => {
    const b = it.box;
    return shift(it, x - b.x, y - b.y, o);
  };
  const add = (e: Draft & { id: string }, dur: number) => {
    edit({ create: [e] });
    fresh.add(e.id);
    time(e.id, dur);
    return new Item([e.id]);
  };
  const shape =
    (type: "rectangle" | "ellipse" | "diamond") =>
    (label: string | number | Shape = "", options: Shape = {}) => {
      need();
      // The label may be left out: box({ w: 80 }).
      const [words, o] = typeof label === "object" ? ["", label] : [label, options];
      const t = wrap(words, o.wrap),
        fs = size(o.size),
        [tw, th] = measure(t, fs),
        k = type === "rectangle" ? 1 : 1.42;
      const width = o.w ?? Math.max(t ? 80 : 60, Math.ceil(tw * k + fs * 1.8)),
        height = o.h ?? Math.max(60, Math.ceil(th * k + fs * 1.3)),
        [x, y] = spot(o, width, height);
      return add(
        {
          id: o.id ?? slug(t, type),
          type,
          x,
          y,
          width,
          height,
          text: t,
          fontSize: fs,
          fill: color(o.fill),
          color: color(o.color),
          dashed: o.dashed,
          opacity: o.opacity,
          tilt: o.tilt,
        },
        0.5,
      );
    };
  interface Frame extends Place {
    id?: string;
    w?: number;
    h?: number;
    tilt?: number;
    opacity?: number;
  }
  /** A picture or GIF in the drawing itself, as large as fits in w and h. */
  const picture = (url: string, o: Frame = {}): Item => {
    need();
    const p = Object.hasOwn(pictures, url) ? pictures[url] : null;
    if (!p) {
      wants.add(String(url)); // as with stamps, the script runs again once it is here
      return box({ id: o.id, w: o.w ?? 200, h: o.h ?? 200 });
    }
    const k =
        o.w || o.h ? Math.min((o.w ?? Infinity) / p.w, (o.h ?? Infinity) / p.h) : Math.min(1, 480 / p.w),
      [width, height] = [Math.round(p.w * k), Math.round(p.h * k)],
      [x, y] = spot(o, width, height),
      id = o.id ?? slug("", "picture");
    return add(
      {
        id,
        type: "image",
        x,
        y,
        width,
        height,
        fileId: p.file,
        source: url,
        tilt: o.tilt,
        opacity: o.opacity,
      },
      0.45,
    );
  };
  const embed = (url: string, o: Frame = {}) => {
    need();
    const p = provider(String(url));
    if (!/^https?:\/\//.test(url)) fail("embed() needs a link that starts with https://");
    const w = o.w ?? 480,
      h = o.h ?? Math.round(w / (p?.aspect || 4 / 3)),
      [x, y] = spot(o, w, h);
    return add(
      {
        id: o.id ?? slug(p?.site ?? "media", "media"),
        type: "embed",
        x,
        y,
        width: w,
        height: h,
        embed: { url: String(url), pending: true, auto: !o.h },
        tilt: o.tilt,
        opacity: o.opacity,
      },
      0.5,
    );
  };
  const stamp = (name: string, o: Place & { id?: string; w?: number; h?: number } = {}): Item => {
    const st = need(),
      art = Object.hasOwn(stamps, name) ? stamps[name] : null;
    if (!art) {
      needs.add(String(name)); // the script runs again once it is fetched, so this only holds the place
      return box({ id: o.id, w: o.w ?? 200, h: o.h ?? 200 });
    }
    const size = boxOf(art.elements)!,
      k = o.h ? o.h / size.height : o.w ? o.w / size.width : 1,
      group = o.id ?? slug(art.name.split("/").at(-1), "stamp");
    if (live().some((e) => e.groupIds[0] === group)) fail(`"${group}" already exists. Pick another id.`);
    const parts = placeStamp(art, group, spot(o, size.width * k, size.height * k), k, random),
      quick = par,
      at = clock;
    st.elements.push(...parts);
    par = true;
    for (const e of parts) {
      fresh.add(e.id);
      time(e.id, 0.6);
    }
    par = quick;
    if (!par) clock = at + 0.6 * 0.7;
    return new Item(parts.map((e) => e.id));
  };
  const box = shape("rectangle"),
    circle = shape("ellipse"),
    diamond = shape("diamond");
  const text = (words: string | number, o: Shape = {}) => {
    need();
    const t = wrap(words ?? fail("text() needs some text."), o.wrap),
      fs = size(o.size),
      [w, h] = measure(t, fs),
      [x, y] = spot({ gap: 24, ...o }, w, h);
    return add(
      {
        id: o.id ?? slug(t, "text"),
        type: "text",
        text: t,
        x,
        y,
        fontSize: fs,
        color: color(o.color),
        opacity: o.opacity,
        tilt: o.tilt,
      },
      Math.min(1.1, 0.25 + t.length * 0.017),
    );
  };
  const title = (t: string, o: Shape = {}) => {
    const b = boxOf(live());
    return text(t, { size: "l", at: b ? [b.x, b.y - 90] : [0, -90], ...o });
  };
  const pen = (pts: Point[], o: Pen = {}, id = o.id ?? slug("", "sketch")) => {
    if (!Array.isArray(pts) || pts.length < 2) fail("draw() needs at least two [x, y] points.");
    const st = need();
    // a pen cuts corners when its points are far apart, so straight lines get plenty
    const P: Point[] = o.straight
      ? pts.flatMap((p, i) => {
          const q = pts[i + 1] ?? p,
            n = Math.max(1, Math.min(60, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 8)));
          return Array.from({ length: n }, (_, j): Point => [
            p[0] + ((q[0] - p[0]) * j) / n,
            p[1] + ((q[1] - p[1]) * j) / n,
          ]);
        })
      : pts.slice(1).flatMap((p2, i) => {
          const p1 = pts[i],
            p0 = pts[i - 1] ?? p1,
            p3 = pts[i + 2] ?? p2,
            n = Math.max(2, Math.min(24, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 6)));
          return Array.from({ length: n }, (_, j) => {
            const t = (j + (i ? 1 : 0)) / (i ? n : n - 1),
              q = (a: number, b: number, c: number, d: number) =>
                0.5 *
                (2 * b +
                  (c - a) * t +
                  (2 * a - 5 * b + 4 * c - d) * t * t +
                  (3 * b - a - 3 * c + d) * t ** 3);
            return [q(p0[0], p1[0], p2[0], p3[0]), q(p0[1], p1[1], p2[1], p3[1])] satisfies Point;
          });
        });
    const [ox, oy] = P[0],
      points = P.map(([x, y]): Point => [x - ox, y - oy]),
      xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]);
    st.elements.push(
      raw({
        id,
        type: "freedraw",
        x: ox,
        y: oy,
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
        points,
        pressures: [],
        simulatePressure: true,
        lastCommittedPoint: null,
        strokeColor: color(o.color) ?? LIGHT,
        backgroundColor: color(o.fill) ?? "transparent",
        strokeWidth: (o.width ?? 4) / 4,
      }),
    );
    fresh.add(id);
    const at = clock,
      takes = o.seconds ?? Math.min(2, 0.3 + P.length * 0.012);
    time(id, takes);
    if (hand && !par) clock = free = at + takes + LIFT;
    return new Item([id]);
  };
  const mark = (v: Thing, kind = "underline", o: Pen = {}): Item => {
    const it = item(v),
      b = it.box,
      j = (n: number) => ((uid().charCodeAt(0) % 7) / 7 - 0.5) * n,
      c = { color: "yellow", width: 4, ...o },
      id = slug(`${kind}-${it.id}`, kind),
      { x, y, width: w, height: h } = b;
    if (kind === "underline")
      return pen(
        [
          [x - 4, y + h + 9 + j(4)],
          [x + w * 0.5, y + h + 5 + j(5)],
          [x + w + 6, y + h + 8 + j(4)],
        ],
        c,
        id,
      );
    if (kind === "circle")
      return pen(
        Array.from({ length: 15 }, (_, i): Point => {
          const a = -2.3 + (i / 14) * 6.75,
            r = 1.02 + i * 0.006;
          return [
            x + w / 2 + Math.cos(a) * (w / 1.55 + 14) * r,
            y + h / 2 + Math.sin(a) * (h / 1.55 + 12) * r,
          ];
        }),
        c,
        id,
      );
    if (kind === "box")
      return pen(
        [
          [x - 10, y - 9],
          [x + w + 9, y - 11],
          [x + w + 11, y + h + 9],
          [x - 9, y + h + 10],
          [x - 11, y - 14],
        ],
        { ...c, straight: true },
        id,
      );
    if (kind === "cross") {
      const a = pen(
          [
            [x, y],
            [x + w, y + h],
          ],
          { ...c, color: o.color ?? "red" },
          id,
        ),
        d = pen(
          [
            [x + w, y],
            [x, y + h],
          ],
          { ...c, color: o.color ?? "red" },
          `${id}-b`,
        );
      return group([a, d]);
    }
    return fail(`Unknown mark "${kind}". Use underline, circle, cross or box.`);
  };

  /** The pointer passes under or around something, with a light trailing behind it. */
  const point = (v: Thing | Point[], how: "under" | "around" = "under", o: { seconds?: number } = {}) => {
    need();
    if (!hand) fail("Call pointer() first, to put a pointer on screen.");
    let path: Point[];
    if (Array.isArray(v) && Array.isArray(v[0]) && typeof v[0][0] === "number") path = v as Point[];
    else {
      const { x, y, width: w, height: h } = item(v as Thing).box;
      path =
        how === "around"
          ? Array.from({ length: 25 }, (_, i): Point => {
              const a = -2.3 + (i / 24) * 6.6;
              return [x + w / 2 + Math.cos(a) * w * 0.6, y + h / 2 + Math.sin(a) * h * 0.62];
            })
          : [
              [x, y + h + 10],
              [x + w, y + h + 6],
            ];
    }
    const dur = o.seconds ?? 0.8;
    gestures.push({ at: clock, dur, path });
    busy = Math.max(busy, clock + dur);
    if (!par) clock = free = clock + dur + LIFT;
  };

  /* layout */
  const arrange = (list: Things, o: Place & Motion, plan: (boxes: Box[]) => Point[]) => {
    const L = list.filter((x) => x != null).map(item);
    if (!L.length) fail("A layout needs at least one item.");
    const all = group(L),
      rel = plan(L.map((i) => i.box));
    const w = Math.max(...L.map((i, n) => rel[n][0] + i.w)),
      h = Math.max(...L.map((i, n) => rel[n][1] + i.h)),
      mine = new Set(all.ids),
      [X, Y] = spot(o, w, h, mine),
      quick = par,
      at = clock;
    par = true;
    L.forEach((i, n) => {
      clock = at;
      put(i, X + rel[n][0], Y + rel[n][1], o);
    });
    par = quick;
    clock = par ? at : Math.max(at, L.some((i) => i.ids.some((d) => !fresh.has(d))) ? at + 0.6 : at);
    return all;
  };
  const line1 =
    (main: "width" | "height", cross: "width" | "height") =>
    (list: Things, o: Place & Motion = {}) => {
      const { gap: g = 60, align: a = "center", ...place } = o;
      return arrange(list, place, (bs) => {
        const big = Math.max(...bs.map((b) => b[cross]));
        let p = 0;
        return bs.map((b) => {
          const c = a === "start" ? 0 : a === "end" ? big - b[cross] : (big - b[cross]) / 2,
            q = p;
          p += b[main] + g;
          return main === "width" ? [q, c] : [c, q];
        });
      });
    };
  const row = line1("width", "height"),
    column = line1("height", "width");
  const grid = (list: Things, cols: number, o: Place & Motion = {}) => {
    if (!(cols >= 1)) fail("grid(items, columns) needs a number of columns.");
    const { gap: g = 30, align: _, ...place } = o;
    return arrange(list, place, (bs) => {
      const cw: number[] = [],
        rh: number[] = [];
      bs.forEach((b, i) => {
        cw[i % cols] = Math.max(cw[i % cols] ?? 0, b.width);
        const r = Math.floor(i / cols);
        rh[r] = Math.max(rh[r] ?? 0, b.height);
      });
      const sum = (a: number[], n: number) => a.slice(0, n).reduce((x, y) => x + y + g, 0);
      return bs.map((b, i) => {
        const c = i % cols,
          r = Math.floor(i / cols);
        return [sum(cw, c) + (cw[c] - b.width) / 2, sum(rh, r) + (rh[r] - b.height) / 2];
      });
    });
  };
  const frame = (v: Thing, o: Style & { id?: string; pad?: number; title?: string } = {}) => {
    const st = need(),
      it = item(v),
      b = it.box,
      p = o.pad ?? 28,
      top = o.title ? p + 34 : p,
      id = o.id ?? slug(o.title ?? "frame", "frame");
    edit({
      create: [
        {
          id,
          type: "rectangle",
          x: b.x - p,
          y: b.y - top,
          width: b.width + 2 * p,
          height: b.height + p + top,
          fill: color(o.fill ?? "panel"),
          color: color(o.color),
          dashed: o.dashed,
        },
      ],
    });
    fresh.add(id);
    time(id, 0.5);
    const i = st.elements.findIndex((e) => e.id === id),
      [e] = st.elements.splice(i, 1),
      first = Math.min(...it.ids.map((d) => st.elements.findIndex((x) => x.id === d)));
    st.elements.splice(first, 0, e);
    e.behind = true;
    const ids = [id, ...it.ids];
    if (o.title)
      ids.push(text(o.title, { at: [b.x, b.y - top + p * 0.6], id: `${id}-title`, color: "muted" }).id);
    return new Item(ids, id);
  };
  const connect =
    (type: "arrow" | "line") =>
    (
      a: Thing,
      b: Thing,
      o: Omit<Style, "fill"> & {
        id?: string;
        label?: string;
        both?: boolean;
        /** Go around, this far above or below both. */
        over?: number | true;
        under?: number | true;
      } = {},
    ) => {
      const A = item(a),
        Z = item(b),
        id = o.id ?? slug(`${A.id}-to-${Z.id}`, type),
        bindable = (i: Item) =>
          i.main && ["rectangle", "ellipse", "diamond", "text"].includes(el(i.main).type) ? i.main : null,
        s: Draft & { id: string } = { id, type, color: color(o.color), dashed: o.dashed };
      if (A.box.x === Z.box.x && A.box.y === Z.box.y && A.id === Z.id)
        fail("An arrow needs two different items.");
      const way = o.over ?? o.under;
      if (way != null) {
        const p = A.box,
          q = Z.box,
          up = o.over != null,
          d = way === true ? 60 : way,
          x1 = p.x + p.width / 2,
          x2 = q.x + q.width / 2,
          y = up ? Math.min(p.y, q.y) - d : Math.max(p.y + p.height, q.y + q.height) + d;
        s.points = [
          [x1, up ? p.y - 6 : p.y + p.height + 6],
          [x1, y],
          [x2, y],
          [x2, up ? q.y - 6 : q.y + q.height + 6],
        ];
      } else if (type === "arrow" && bindable(A) && bindable(Z)) {
        s.from = A.id;
        s.to = Z.id;
      } else {
        const middle = (r: Box): Point => [r.x + r.width / 2, r.y + r.height / 2],
          block = (i: Item) => raw({ ...i.box, id: i.id, type: "rectangle" });
        s.points = [edge(block(A), ...middle(Z.box)), edge(block(Z), ...middle(A.box))];
      }
      const it = add(s, way != null ? 0.8 : 0.4);
      if (o.both) el(id).startArrowhead = "arrow";
      if (o.label) {
        const e = el(id),
          P = (e.points ?? []).map((p) => [e.x + p[0], e.y + p[1]]),
          [p, q] = P.length > 2 ? [P[1], P[2]] : [P[0], P[1]],
          [w, h] = measure(o.label, 18),
          flat = Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]);
        it.ids.push(
          text(o.label, {
            id: `${id}-text`,
            size: 18,
            at: flat
              ? [
                  (p[0] + q[0]) / 2 - w / 2,
                  Math.min((p[1] + q[1]) / 2, o.under != null ? 1e9 : (p[1] + q[1]) / 2) - h - 8,
                ]
              : [(p[0] + q[0]) / 2 + 12, (p[1] + q[1]) / 2 - h / 2],
          }).id,
        );
      }
      return it;
    };
  const arrow = connect("arrow"),
    line = connect("line");
  interface Node extends Style {
    text: string;
    kids: Node[];
  }
  /** A node once it has been drawn. */
  interface Placed {
    item: Item;
    kids: Placed[];
    level: number;
    /** Room its whole branch needs, and where it starts in that room. */
    span: number;
    p: number;
  }
  const tree = (data: TreeData, o: Place & { dir?: "down" | "right"; level?: number } = {}) => {
    const down = o.dir !== "right",
      gx = o.gap ?? 36,
      gy = o.level ?? 90,
      nodes: Record<string, Item> = {},
      links: [Placed, Placed][] = [];
    let depth = 0;
    const read = (d: TreeData): Node => {
      if (Array.isArray(d)) return { text: d[0], kids: (d.slice(1) as TreeData[]).map(read) };
      if (typeof d !== "object" || !d) return { text: String(d), kids: [] };
      const { children = [], ...rest } = d;
      return { ...rest, kids: children.map(read) };
    };
    const make = ({ text: t, kids, ...style }: Node, k = 0): Placed => {
      depth = Math.max(depth, k);
      const it = box(t, { fill: k === 0 ? "violet" : undefined, ...style, at: [0, 0] }),
        n: Placed = { item: it, kids: [], level: k, span: 0, p: 0 };
      nodes[it.id] = it;
      for (const c of kids) {
        const kid = make(c, k + 1);
        n.kids.push(kid);
        links.push([n, kid]);
      }
      return n;
    };
    const quick = par,
      t0 = clock;
    par = true;
    const root = make(read(data)),
      flat: Placed[] = [];
    const walk = (n: Placed) => {
      flat.push(n);
      n.kids.forEach(walk);
    };
    walk(root);
    const main = (n: Placed) => (down ? n.item.w : n.item.h),
      across = (n: Placed) => (down ? n.item.h : n.item.w),
      tall = Array.from({ length: depth + 1 }, (_, k) =>
        Math.max(...flat.filter((n) => n.level === k).map(across)),
      );
    const span = (n: Placed): number =>
      (n.span = Math.max(
        main(n),
        n.kids.reduce((a, c) => a + span(c) + gx, -gx),
      ));
    span(root);
    const lay = (n: Placed, p: number) => {
      n.p = p + (n.span - main(n)) / 2;
      let q = p + (n.span - n.kids.reduce((a, c) => a + c.span + gx, -gx)) / 2;
      for (const c of n.kids) {
        lay(c, q);
        q += c.span + gx;
      }
    };
    lay(root, 0);
    const lv = (k: number) => tall.slice(0, k).reduce((a, b) => a + b + gy, 0),
      W = root.span,
      H = lv(depth) + tall[depth],
      ids = new Set(flat.map((n) => n.item.id)),
      [X, Y] = spot(o, down ? W : H, down ? H : W, ids);
    for (const n of flat) {
      const a = n.p,
        c = lv(n.level) + (tall[n.level] - across(n)) / 2;
      put(n.item, X + (down ? a : c), Y + (down ? c : a));
    }
    const L = links.map(([a, b]): [Placed, Item] => {
      const p = a.item.box,
        q = b.item.box,
        id = slug(`${a.item.id}-to-${b.item.id}`, "line");
      const P: Point[] = down
        ? [
            [p.x + p.width / 2, p.y + p.height + 4],
            [q.x + q.width / 2, q.y - 6],
          ]
        : [
            [p.x + p.width + 4, p.y + p.height / 2],
            [q.x - 6, q.y + q.height / 2],
          ];
      return [b, add({ id, type: "arrow", from: a.item.id, to: b.item.id, points: P }, 0.4)];
    });
    for (const n of flat) when[n.item.id] = [t0 + n.level * 0.5, 0.5];
    for (const [b, l] of L) when[l.id] = [t0 + b.level * 0.5 - 0.2, 0.4];
    par = quick;
    busy = Math.max(busy, t0 + depth * 0.5 + 0.5);
    clock = par ? t0 : t0 + depth * 0.5 + 0.35;
    const g = new Item([...ids, ...L.map(([, l]) => l.id)]);
    g.nodes = nodes;
    return g;
  };

  /* change */
  const move = (v: Thing, o: Place & Motion & { dx?: number; dy?: number; x?: number; y?: number } = {}) => {
    const it = item(v),
      b = it.box;
    if (o.dx != null || o.dy != null || o.x != null || o.y != null)
      return shift(it, o.x != null ? o.x - b.x : (o.dx ?? 0), o.y != null ? o.y - b.y : (o.dy ?? 0), o);
    if (o.at == null && !SIDES.some((k) => o[k] != null))
      fail("move() needs dx/dy, at, or right/left/below/above.");
    return put(it, ...spot(o, b.width, b.height), o);
  };
  const set = (v: Thing, o: Shape & Motion & { text?: string } = {}) => {
    const it = item(v),
      at = clock,
      quick = par;
    par = true;
    for (const id of it.ids) {
      const e = el(id),
        u: Partial<Omit<Draft, "type">> & { id: string } = {
          id,
          fill: color(o.fill),
          color: color(o.color),
          opacity: o.opacity,
          dashed: o.dashed,
          tilt: o.tilt,
        };
      clock = at;
      if (["rectangle", "ellipse", "diamond"].includes(e.type)) {
        const t = o.text != null ? wrap(o.text, o.wrap) : undefined,
          lab = live().find((x) => x.containerId === id),
          fs = o.size != null ? size(o.size) : (lab?.fontSize ?? 20);
        if (t !== undefined) u.text = t;
        if (o.size != null) u.fontSize = fs;
        const [tw, th] = measure(t ?? lab?.text ?? "", fs),
          k = e.type === "rectangle" ? 1 : 1.42,
          w =
            o.w ??
            (t !== undefined || o.size != null ? Math.max(e.width, Math.ceil(tw * k + fs * 1.8)) : e.width),
          h =
            o.h ??
            (t !== undefined || o.size != null ? Math.max(e.height, Math.ceil(th * k + fs * 1.3)) : e.height);
        if (w !== e.width || h !== e.height)
          Object.assign(u, { x: e.x - (w - e.width) / 2, y: e.y - (h - e.height) / 2, width: w, height: h });
      } else if (e.type === "text") {
        if (o.text != null) u.text = wrap(o.text, o.wrap);
        if (o.size != null) u.fontSize = size(o.size);
      } else if (["image", "embeddable"].includes(e.type) && (o.w || o.h)) {
        const k = Math.min((o.w ?? Infinity) / e.width, (o.h ?? Infinity) / e.height),
          [w, h] = [e.width * k, e.height * k];
        Object.assign(u, { x: e.x - (w - e.width) / 2, y: e.y - (h - e.height) / 2, width: w, height: h });
      }
      edit({ update: [u] });
      if (!fresh.has(id)) time(id, o.seconds ?? 0.6);
    }
    par = quick;
    clock = par || !it.ids.some((id) => !fresh.has(id)) ? at : at + (o.seconds ?? 0.6) * 0.7;
    return it;
  };
  const remove = (...v: Things) => {
    for (const id of group(v).ids) {
      if (!live().some((e) => e.id === id)) continue;
      const ties = live()
        .filter(
          (e) => e.type === "arrow" && (e.startBinding?.elementId === id || e.endBinding?.elementId === id),
        )
        .map((e) => e.id);
      edit({ remove: [id, ...ties] });
      for (const x of [id, ...ties])
        if (!fresh.has(x)) {
          const c = clock;
          time(x, 0.35);
          clock = c;
        }
    }
  };
  const highlight = (...v: Things) => {
    const keep = v.length ? new Set(group(v).ids) : null;
    if (keep)
      for (const e of live()) {
        if (e.containerId && keep.has(e.containerId)) keep.add(e.id);
        const [a, b] = [e.startBinding?.elementId, e.endBinding?.elementId];
        if (e.type === "arrow" && a && b && keep.has(a) && keep.has(b)) keep.add(e.id);
      }
    const at = clock;
    for (const e of live()) {
      const want = !keep || keep.has(e.id) || e.behind ? 100 : 25;
      if (e.opacity === want) continue;
      edit({ update: [{ id: e.id, opacity: want }] });
      if (!fresh.has(e.id) && !e.containerId) {
        clock = at;
        time(e.id, 0.5);
      }
    }
    if (!par) clock = at + 0.35;
  };
  interface Area {
    at: Point;
    w: number;
    h: number;
  }
  const isArea = (v: Thing | Area): v is Area =>
    !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Item);
  const focus = (...v: (Thing | Area)[]) => {
    const st = need(),
      [a] = v;
    if (isArea(a)) {
      const [x, y] = a.at;
      if (![x, y, a.w, a.h].every(Number.isFinite)) fail("focus({at: [x, y], w, h}) needs numbers.");
      st.camera = { x, y, width: a.w, height: a.h };
    } else st.camera = v.length ? boxOf(group(v as Things).ids.map(el), 50) : null;
    st.cam = true;
  };

  /* structure */
  const canvas = (name: string, o: { folder?: string | string[]; replace?: boolean } = {}) => {
    if (!name) fail("canvas() needs a name.");
    close();
    hand = false;
    const folders = () => [...doc.folders, ...ops.flatMap((p) => (p.op === "folder" ? [p.folder] : []))],
      make = (name: string, parent: string | null) => {
        const folder: Folder = { id: uid(), name: String(name).slice(0, 80), parent };
        ops.push({ op: "folder", folder });
        return folder;
      },
      f = o.folder?.length ? folderAt(folders, o.folder, make) : null;
    const mates = [...doc.scenes, ...ops.flatMap((p) => (p.op === "scene" ? [p.scene] : []))].filter(
        (s) => (s.folder ?? null) === (f?.id ?? null),
      ),
      old = o.replace && doc.scenes.find((s) => s.name === name && (s.folder ?? null) === (f?.id ?? null));
    scene = { id: uid(), name: String(name).slice(0, 80), folder: f?.id ?? null };
    ops.push({ op: "scene", scene, after: old ? old.id : mates.at(-1)?.id });
    if (old) ops.push({ op: "drop", sceneId: old.id });
    start(null);
    pending = true;
  };
  const open = (name: string, n?: number) => {
    close();
    const s =
      doc.scenes.find((x) => x.id === name) ??
      doc.scenes.filter((x) => x.name === name).at(-1) ??
      fail(`No canvas called "${name}". There are: ${doc.scenes.map((x) => x.name || x.id).join(", ")}`);
    scene = s;
    const list = stepsIn(copy.board, s.id),
      i = n == null ? list.length - 1 : n - 1;
    if (!list[i]) fail(`"${name}" has ${list.length} steps.`);
    st = { ...structuredClone(list[i]), edited: true, last: i === list.length - 1 };
    when = {};
    clock = 0;
    busy = 0;
    fresh = new Set();
    pending = false;
    hand = !!st.pointer;
  };
  const step = (name: string, o: { seconds?: number; within?: number } = {}) => {
    const st = need();
    if (pending && !st.elements.length) {
      st.name = String(name ?? "").slice(0, 200);
      pending = false;
      seconds = o.seconds ?? null;
      within = o.within ?? Infinity;
      return;
    }
    const from = st;
    if (from.edited && !from.last) fail("step() adds to the end. Use open(name) without a number first.");
    close();
    if (from.edited) from.elements = stepOf(copy.board, from.id).elements;
    pending = false;
    start({ ...from, elements: from.elements }, from.id, name);
    seconds = o.seconds ?? null;
    within = o.within ?? Infinity;
  };
  const together = (f: () => void) => {
    const was = par,
      at = clock;
    par = true;
    f();
    par = was;
    if (!par) clock = Math.max(at, busy - 0.15);
  };
  const api = {
    canvas,
    open,
    step,
    box,
    circle,
    diamond,
    picture,
    embed,
    stamp,
    text,
    title,
    draw: (p: Point[], o?: Pen) => pen(p, o),
    mark,
    pointer: (on = true) => {
      need();
      hand = on;
    },
    point,
    row,
    column,
    grid,
    tree,
    frame,
    arrow,
    line,
    move,
    set,
    remove,
    highlight,
    focus,
    together,
    wait: (s: number) => {
      clock += s;
      busy = Math.max(busy, clock);
    },
    at: (s: number) => {
      if (!(s >= 0)) fail("at(seconds) needs a number.");
      clock = hand ? Math.max(s, free) : s;
      busy = Math.max(busy, clock);
    },
    get: (id: string) => item(id),
    items: () =>
      live()
        .filter((e) => !e.containerId)
        .map((e) => new Item([e.id])),
    group: (...v: Things) => group(v),
    canvases: doc.scenes.map((s) => ({
      id: s.id,
      name: s.name,
      folder: doc.folders.find((f) => f.id === s.folder)?.name ?? null,
      steps: doc.steps.filter((x) => x.scene === s.id).map((x) => x.name),
    })),
  };
  const finish = (): Op[] => {
    close();
    if (!ops.length) fail("The script did not change anything.");
    for (const o of ops) if (o.op === "step") o.step.elements = o.step.elements.map(bare);
    return ops;
  };
  return { api, finish, needs, wants };
};
