/**
 * Paints on the graphics card. Every shape becomes triangles once and stays on the card; a frame then only sends where
 * each one is and its colour. Shapes that are changing are cut into triangles again as they change.
 * @module
 */
import type { Point, View } from "../domain/model.ts";
import { PAGE } from "./drawing.ts";
import { EDGE, startOf, type Look, type Matrix, type Surface } from "./painter.ts";
import type { Art, Shape, Words } from "./shapes.ts";

const SHADER = /* wgsl */ `
struct Item {
  m: vec4f,        // a b c d
  off: vec2f,      // e f
  edge: vec2f,     // letters fade out between these
  tint: vec4f,
  hole: vec4f,     // left, top, right, bottom on the board
  uv: vec4f,       // where the picture starts, and its scale
}
@group(0) @binding(0) var<storage, read> items: array<Item>;
@group(0) @binding(1) var<uniform> view: vec4f;
@group(1) @binding(0) var smooth_: sampler;
@group(1) @binding(1) var pic: texture_2d<f32>;
struct V {
  @builtin(position) at: vec4f,
  @location(0) board: vec2f,
  @location(1) local: vec2f,
  @location(2) @interpolate(flat) i: u32,
}
@vertex fn place(@location(0) p: vec2f, @builtin(instance_index) i: u32) -> V {
  let o = items[i];
  let b = vec2f(o.m.x * p.x + o.m.z * p.y, o.m.y * p.x + o.m.w * p.y) + o.off;
  return V(vec4f(b * view.xy + view.zw, 0, 1), b, p, i);
}
fn holed(v: V) -> bool {
  let h = items[v.i].hole;
  return all(v.board > h.xy) && all(v.board < h.zw);
}
fn faded(c: f32, o: Item, x: f32) -> f32 { return c * (1 - smoothstep(o.edge.x, o.edge.y, x)); }
@fragment fn flat_(v: V) -> @location(0) vec4f {
  if (holed(v)) { discard; }
  let c = items[v.i].tint;
  return vec4f(c.rgb * c.a, c.a);
}
@fragment fn ink(v: V) -> @location(0) vec4f {
  let o = items[v.i];
  let a = faded(textureSample(pic, smooth_, (v.local - o.uv.xy) * o.uv.zw).r, o, v.local.x) * o.tint.a;
  return vec4f(o.tint.rgb * a, a);
}
@fragment fn photo(v: V) -> @location(0) vec4f {
  let o = items[v.i];
  return textureSample(pic, smooth_, (v.local - o.uv.xy) * o.uv.zw) * faded(o.tint.a, o, v.local.x);
}`;
const FLOATS = 20,
  SAMPLES = 4,
  PAGE_BYTES = 1 << 22;

/** One graphics card for the whole page. Null when this browser offers none, or only a slow imitation of one. */
let card: Promise<GPUDevice | null> | undefined;
const open = async () => {
  const adapter = await navigator.gpu?.requestAdapter();
  // ?gpu=always plays on an imitation too, which is how the tests can see this file work
  if (!adapter || (adapter.info.isFallbackAdapter && !location.search.includes("gpu=always"))) return null;
  const device = await adapter.requestDevice();
  device.lost.then(() => {
    card = undefined;
  });
  return device;
};
/** The graphics card to paint with, or null when there is none worth using. Opened once. */
export const graphicsCard = () => (card ??= open().catch(() => null));

/** What each kind of paint does, and what it does to the stencil: the card's scratch paper for "inside or outside". */
const pipelines = (device: GPUDevice, format: GPUTextureFormat) => {
  const module = device.createShaderModule({ code: SHADER }),
    F = GPUShaderStage.FRAGMENT,
    items = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: F | GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: {} },
      ],
    }),
    picture = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: F, sampler: {} },
        { binding: 1, visibility: F, texture: {} },
      ],
    }),
    plain = device.createPipelineLayout({ bindGroupLayouts: [items] }),
    pictured = device.createPipelineLayout({ bindGroupLayouts: [items, picture] }),
    over: GPUBlendComponent = { srcFactor: "one", dstFactor: "one-minus-src-alpha" };
  const make = (
    entryPoint: string,
    front: GPUStencilFaceState = {},
    back = front,
    writeMask = GPUColorWrite.ALL,
  ) =>
    device.createRenderPipeline({
      layout: entryPoint === "flat_" ? plain : pictured,
      vertex: {
        module,
        buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x2" }] }],
      },
      fragment: { module, entryPoint, targets: [{ format, writeMask, blend: { color: over, alpha: over } }] },
      depthStencil: { format: "stencil8", stencilFront: front, stencilBack: back },
      multisample: { count: SAMPLES },
    });
  return {
    items,
    picture,
    direct: make("flat_"),
    evenodd: make("flat_", { passOp: "invert" }, undefined, 0),
    nonzero: make("flat_", { passOp: "increment-wrap" }, { passOp: "decrement-wrap" }, 0),
    stroke: make("flat_", { passOp: "increment-clamp" }, undefined, 0),
    cover: make("flat_", { compare: "not-equal", passOp: "zero" }),
    ink: make("ink"),
    photo: make("photo"),
  };
};
type Pipelines = ReturnType<typeof pipelines>;
const made = new WeakMap<GPUDevice, Pipelines>();
const pipelinesOf = (device: GPUDevice, format: GPUTextureFormat) => {
  const known = made.get(device) ?? pipelines(device, format);
  made.set(device, known);
  return known;
};

/* ---- triangles ---- */
/** The first two triangles cover the whole shape; the rest are the shape. */
interface Mesh {
  buffer: GPUBuffer | null;
  first: number;
  count: number;
  /** The triangles never overlap, so they can be painted straight away. */
  simple: boolean;
}
const cover = (out: number[], lines: Point[][], pad: number) => {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const line of lines)
    for (const [x, y] of line) {
      if (x < l) l = x;
      if (x > r) r = x;
      if (y < t) t = y;
      if (y > b) b = y;
    }
  l -= pad;
  t -= pad;
  r += pad;
  b += pad;
  out.push(l, t, r, t, r, b, l, t, r, b, l, b);
};
/** Does the outline only ever turn one way, once around? */
const convex = (lines: Point[][]) => {
  if (lines.length !== 1) return false;
  const l = lines[0].filter(
    (p, i, all) => !i || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 1e-3,
  );
  if (l.length > 1 && Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1]) < 1e-3) l.pop();
  const n = l.length;
  let sum = 0,
    way = 0;
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [l[i], l[(i + 1) % n], l[(i + 2) % n]],
      [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]],
      turn = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    if (Math.abs(turn) < 1e-4) continue;
    if (way && Math.sign(turn) !== way) return false;
    way = Math.sign(turn);
    sum += turn;
  }
  return n > 2 && Math.abs(Math.abs(sum) - 2 * Math.PI) < 0.01;
};
const fan = (out: number[], lines: Point[][]) => {
  for (const l of lines)
    for (let i = 1; i < l.length - 1; i++)
      out.push(l[0][0], l[0][1], l[i][0], l[i][1], l[i + 1][0], l[i + 1][1]);
};
const disk = (out: number[], [x, y]: Point, r: number) => {
  const n = Math.max(8, Math.min(28, Math.ceil(6 + 5 * Math.sqrt(r))));
  for (let i = 1; i < n - 1; i++)
    for (const j of [0, i, i + 1]) {
      const a = (j / n) * 2 * Math.PI;
      out.push(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
};
const ribbon = (out: number[], line: Point[], r: number) => {
  disk(out, line[0], r);
  let [px, py] = [0, 0],
    started = false;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1],
      [bx, by] = line[i],
      d = Math.hypot(bx - ax, by - ay);
    if (d < 1e-6) continue;
    const nx = (-(by - ay) / d) * r,
      ny = ((bx - ax) / d) * r;
    out.push(ax + nx, ay + ny, ax - nx, ay - ny, bx - nx, by - ny);
    out.push(ax + nx, ay + ny, bx - nx, by - ny, bx + nx, by + ny);
    if (started) {
      // a gentle bend only needs its corner filled; a sharp one gets a round joint
      if (nx * px + ny * py > 0.94 * r * r)
        out.push(ax, ay, ax + px, ay + py, ax + nx, ay + ny, ax, ay, ax - px, ay - py, ax - nx, ay - ny);
      else disk(out, line[i - 1], r);
    }
    [px, py, started] = [nx, ny, true];
  }
  if (started) disk(out, line[line.length - 1], r);
};
const dashed = (line: Point[], dash: number[]) => {
  const out: Point[][] = [];
  let on = true,
    k = 0,
    left = dash[0],
    now: Point[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    let [ax, ay] = line[i - 1];
    const [bx, by] = line[i];
    let d = Math.hypot(bx - ax, by - ay);
    while (d > left) {
      const t = left / d;
      [ax, ay] = [ax + (bx - ax) * t, ay + (by - ay) * t];
      d -= left;
      if (on) out.push([...now, [ax, ay]]);
      now = [[ax, ay]];
      on = !on;
      left = dash[++k % dash.length];
    }
    left -= d;
    if (on) now.push([bx, by]);
  }
  if (on && now.length > 1) out.push(now);
  return out;
};
const triangles = (s: Shape, pen: number | null, dash: number[]) => {
  const out: number[] = [];
  if (pen === null) {
    cover(out, s.lines, 1);
    fan(out, s.lines);
    return { out, simple: convex(s.lines) };
  }
  const lines = dash.some((d) => d > 0) ? s.lines.flatMap((l) => dashed(l, dash)) : s.lines;
  cover(out, lines, pen + 1);
  for (const l of lines) ribbon(out, l, pen / 2);
  return { out, simple: false };
};

/* ---- colours and letters ---- */
type Rgba = [number, number, number, number];
const colours = new Map<string, Rgba>(),
  scratch = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
const rgba = (colour: string): Rgba => {
  const known = colours.get(colour);
  if (known) return known;
  const h = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(colour);
  let out: Rgba;
  if (h) {
    const n = parseInt(h[1], 16);
    out = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, h[2] ? parseInt(h[2], 16) / 255 : 1];
  } else {
    scratch.clearRect(0, 0, 1, 1);
    scratch.fillStyle = colour;
    scratch.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = scratch.getImageData(0, 0, 1, 1).data;
    out = [r / 255, g / 255, b / 255, a / 255];
  }
  if (colours.size > 5000) colours.clear();
  colours.set(colour, out);
  return out;
};
/** Text or an image on the card. */
interface Print {
  texture: GPUTexture;
  group: GPUBindGroup;
  /** Pixels per unit. */
  scale: number;
  bytes: number;
  seen: number;
}
/** A picture on the card, with smaller copies of itself, so that it is as smooth from far away as from close by. */
interface Photo {
  texture: GPUTexture;
  group: GPUBindGroup;
  version: number;
  bytes: number;
  seen: number;
}
const EMOJI = /\p{Extended_Pictographic}/u;
/** Text is printed with room around each line, because handwriting leans out of its box. */
const cell = (w: Words) => ({ pad: w.size * 0.5, up: w.size * 1.25, tall: w.size * 1.8 });
/** Time per frame for new prints, in ms. More would make the frame late, and an older print will do for a moment. */
const PRINTING = 4,
  MEMORY = 160e6;

interface Draw {
  pipe: GPURenderPipeline;
  buffer: GPUBuffer | null;
  first: number;
  count: number;
  item: number;
  group?: GPUBindGroup;
}
/** A Surface on the graphics card. */
export class WebGpu implements Surface {
  /** The card. */
  readonly device: GPUDevice;
  /** The canvas it paints on. */
  readonly context: GPUCanvasContext;
  /** The programs on the card, one per kind of paint. */
  readonly pipes: Pipelines;
  #sampler: GPUSampler;
  #view: GPUBuffer;
  #items: GPUBuffer;
  #itemGroup: GPUBindGroup;
  #loose: GPUBuffer;
  #page: GPUBuffer | null = null;
  #used = 0;
  #pages: GPUBuffer[] = [];
  #meshes = new WeakMap<Shape, Map<string, Mesh>>();
  #prints = new Map<object, Map<string, Print>>();
  #photos = new Map<HTMLCanvasElement, Photo>();
  #printed = 0;
  #screen: {
    color: GPUTexture;
    stencil: GPUTexture;
    colorView: GPUTextureView;
    stencilView: GPUTextureView;
  } | null = null;
  #data = new Float32Array(FLOATS * 512);
  #n = 0;
  #points = new Float32Array(1 << 16);
  #np = 0;
  #draws: Draw[] = [];
  #frame = 0;
  #until = 0;
  #late = false;
  #k = 1;

  constructor(cv: HTMLCanvasElement, device: GPUDevice) {
    const context = cv.getContext("webgpu");
    if (!context) throw new Error("No WebGPU canvas.");
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "opaque" });
    this.device = device;
    this.context = context;
    this.pipes = pipelinesOf(device, format);
    this.#sampler = device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
    });
    this.#view = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    [this.#items, this.#itemGroup] = this.#roomFor(this.#data.byteLength);
    this.#loose = this.#vertices(this.#points.byteLength);
  }
  #vertices(size: number) {
    return this.device.createBuffer({ size, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  }
  #roomFor(size: number): [GPUBuffer, GPUBindGroup] {
    const buffer = this.device.createBuffer({
      size,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    return [
      buffer,
      this.device.createBindGroup({
        layout: this.pipes.items,
        entries: [
          { binding: 0, resource: { buffer } },
          { binding: 1, resource: { buffer: this.#view } },
        ],
      }),
    ];
  }
  begin(v: View, W: number, H: number, sharp: number) {
    const cv = this.context.canvas,
      w = Math.max(1, Math.round(W * sharp)),
      h = Math.max(1, Math.round(H * sharp));
    if (!this.#screen || cv.width !== w || cv.height !== h) {
      Object.assign(cv, { width: w, height: h });
      this.#screen?.color.destroy();
      this.#screen?.stencil.destroy();
      const make = (format: GPUTextureFormat) =>
        this.device.createTexture({
          size: [w, h],
          sampleCount: SAMPLES,
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });
      const color = make(navigator.gpu.getPreferredCanvasFormat()),
        stencil = make("stencil8");
      this.#screen = { color, stencil, colorView: color.createView(), stencilView: stencil.createView() };
    }
    const [x, y] = [(2 * v.z) / W, (-2 * v.z) / H];
    this.device.queue.writeBuffer(this.#view, 0, new Float32Array([x, y, v.x * x - 1, v.y * y + 1]));
    this.#k = v.z * sharp;
    this.#n = this.#np = 0;
    this.#draws.length = 0;
    this.#frame++;
    this.#late = false;
    if (this.#frame === 1) this.#warm();
    this.#until = performance.now() + PRINTING;
  }
  #item(m: Matrix, [r, g, b, a]: Rgba, alpha: number, hole?: Look["hole"]) {
    const i = this.#n++;
    if (this.#n * FLOATS > this.#data.length) {
      const more = new Float32Array(this.#data.length * 2);
      more.set(this.#data);
      this.#data = more;
    }
    const d = this.#data,
      o = i * FLOATS;
    for (let j = 0; j < 6; j++) d[o + j] = m[j];
    d[o + 6] = 1e9;
    d[o + 7] = 2e9;
    d[o + 8] = r;
    d[o + 9] = g;
    d[o + 10] = b;
    d[o + 11] = a * alpha;
    d[o + 12] = hole ? hole.x : 1;
    d[o + 13] = hole ? hole.y : 1;
    d[o + 14] = hole ? hole.x + hole.width : 0;
    d[o + 15] = hole ? hole.y + hole.height : 0;
    return i;
  }
  /** Triangles for this frame only. */
  #once(v: ArrayLike<number>) {
    if (this.#np + v.length > this.#points.length) {
      const more = new Float32Array(Math.max(this.#points.length * 2, this.#np + v.length));
      more.set(this.#points);
      this.#points = more;
    }
    this.#points.set(v, this.#np);
    const first = this.#np / 2;
    this.#np += v.length;
    return first;
  }
  #mesh(s: Shape, pen: number | null, dash: number[]): Mesh {
    if (!s.kept) {
      const { out, simple } = triangles(s, pen, dash);
      return { buffer: null, first: this.#once(out), count: out.length / 2, simple };
    }
    let known = this.#meshes.get(s);
    if (!known) this.#meshes.set(s, (known = new Map()));
    const key = `${pen}:${dash}`,
      found = known.get(key);
    if (found) return found;
    const { out, simple } = triangles(s, pen, dash),
      data = new Float32Array(out);
    if (!this.#page || this.#used + data.byteLength > this.#page.size) {
      this.#page = this.#vertices(Math.max(PAGE_BYTES, data.byteLength));
      this.#pages.push(this.#page);
      this.#used = 0;
    }
    this.device.queue.writeBuffer(this.#page, this.#used, data);
    const mesh = { buffer: this.#page, first: this.#used / 8, count: out.length / 2, simple };
    this.#used += data.byteLength;
    known.set(key, mesh);
    return mesh;
  }
  /** The first use of each kind of paint can hold a frame up, so use them all, unseen, before anything moves. */
  #warm() {
    const { direct, evenodd, nonzero, stroke, cover, ink, photo } = this.pipes,
      item = this.#item([1, 0, 0, 1, 0, 0], [0, 0, 0, 0], 0),
      first = this.#quad(-9, -9, 9, 9);
    scratch.font = "20px Excalifont, sans-serif";
    scratch.fillText("a", 0, 20);
    scratch.getImageData(0, 0, 1, 1);
    this.#until = Infinity;
    const blank = (kind: string) => this.#print(this, kind, 1, 1, 1, () => new ImageData(1, 1))!.group;
    for (const pipe of [direct, evenodd, cover, nonzero, cover, stroke, cover])
      this.#draws.push({ pipe, buffer: null, first, count: 6, item });
    this.#draws.push({ pipe: ink, buffer: null, first, count: 6, item, group: blank("") });
    this.#draws.push({ pipe: photo, buffer: null, first, count: 6, item, group: blank("p") });
  }
  shape(s: Shape, at: Matrix, { pen, dash, rule, colour, alpha, hole }: Look) {
    const { buffer, first, count, simple } = this.#mesh(s, pen, dash);
    if (count <= 6) return;
    const tint = rgba(colour),
      item = this.#item(at, tint, alpha, hole),
      solid = tint[3] * alpha > 0.999,
      body = { buffer, first: first + 6, count: count - 6, item };
    // a solid line may cross itself unseen, so it needs no scratch paper either
    if (simple || (pen !== null && solid)) this.#draws.push({ pipe: this.pipes.direct, ...body });
    else {
      this.#draws.push({ pipe: pen === null ? this.pipes[rule] : this.pipes.stroke, ...body });
      this.#draws.push({ pipe: this.pipes.cover, buffer, first, count: 6, item });
    }
  }
  /** Something flat on the card, printed about twice as finely as it is shown so that it stays crisp while moving. Null
   * when it is new and this frame has no time left for it. */
  #print(
    owner: object,
    kind: string,
    want: number,
    w: number,
    h: number,
    draw: (scale: number) => ImageData,
  ): Print | null {
    const colourful = kind !== "";
    let all = this.#prints.get(owner);
    if (!all) this.#prints.set(owner, (all = new Map()));
    const limit = this.device.limits.maxTextureDimension2D,
      scale = Math.min(2 ** Math.ceil(Math.log2(want * 1.4)), limit / w, limit / h),
      key = `${kind}${scale}`;
    let print = all.get(key);
    if (!print) {
      const near = [...all].find(([k]) => kind === "" || k.startsWith(kind))?.[1];
      if (performance.now() > this.#until) {
        this.#late = true;
        if (!near) return null;
        print = near;
      } else {
        const { data, width, height } = draw(scale),
          bytes = colourful ? data : new Uint8Array(width * height);
        // of plain text only the shape matters: its colour comes when it is painted
        for (let i = 3; i < data.length; i += 4)
          if (colourful) for (let j = 1; j < 4; j++) data[i - j] = (data[i - j] * data[i]) / 255;
          else bytes[i >> 2] = data[i];
        const texture = this.device.createTexture({
          size: [width, height],
          format: colourful ? "rgba8unorm" : "r8unorm",
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        });
        this.device.queue.writeTexture({ texture }, bytes, { bytesPerRow: bytes.length / height }, [
          width,
          height,
        ]);
        print = { texture, group: this.#seeing(texture), scale, bytes: bytes.length, seen: 0 };
        all.set(key, print);
        this.#printed += bytes.length;
      }
    }
    print.seen = this.#frame;
    return print;
  }
  #seeing(texture: GPUTexture) {
    return this.device.createBindGroup({
      layout: this.pipes.picture,
      entries: [
        { binding: 0, resource: this.#sampler },
        { binding: 1, resource: texture.createView() },
      ],
    });
  }
  #quad(l: number, t: number, r: number, b: number) {
    return this.#once([l, t, r, t, r, b, l, t, r, b, l, b]);
  }
  #letters(w: Words, colour: string, scale: number) {
    const { pad, up, tall } = cell(w),
      wide = Math.max(...w.lines.map((l) => l.wide)) + 2 * pad,
      high = tall * w.lines.length,
      emoji = w.lines.some((l) => EMOJI.test(l.text)), // these bring their own colours
      print = this.#print(w, emoji ? colour : "", scale, wide, high, (scale) => {
        const cv = scratch.canvas;
        cv.width = Math.ceil(wide * scale);
        cv.height = Math.ceil(high * scale);
        scratch.scale(scale, scale);
        scratch.font = w.font;
        scratch.textRendering = "geometricPrecision";
        scratch.fillStyle = emoji ? colour : "#fff";
        w.lines.forEach((l, i) => scratch.fillText(l.text, pad, up + i * tall));
        return scratch.getImageData(0, 0, cv.width, cv.height);
      });
    return { print, emoji };
  }
  ahead(all: { words: Words; colour: string; scale: number }[], pictures: Art[]) {
    this.#until = performance.now() + PRINTING;
    this.#late = false;
    for (const { words, colour, scale } of all) {
      this.#letters(words, colour, scale);
      if (this.#late) return false;
    }
    for (const { picture, gif } of pictures) {
      if (picture && !this.#photos.has(picture)) this.#photo(picture, gif?.version ?? 0);
      if (this.#late) return false;
    }
    return true;
  }
  words(w: Words, at: Matrix, colour: string, alpha: number, edge = Infinity) {
    const { print, emoji } = this.#letters(w, colour, this.#k * Math.hypot(at[0], at[1]));
    if (!print) return;
    const { pad, up, tall } = cell(w),
      { width, height } = print.texture,
      tint = rgba(colour);
    for (const [i, l] of w.lines.entries()) {
      if (edge <= 0) break;
      const x = startOf(w, l.wide),
        step = l.wide / (l.text.length || 1),
        item = this.#item(at, tint, alpha),
        o = item * FLOATS,
        top = l.y - up;
      if (edge < l.text.length + EDGE) {
        this.#data[o + 6] = x + (edge - EDGE) * step;
        this.#data[o + 7] = x + edge * step;
      }
      this.#data[o + 16] = x - pad;
      this.#data[o + 17] = top - i * tall;
      this.#data[o + 18] = print.scale / width;
      this.#data[o + 19] = print.scale / height;
      this.#draws.push({
        pipe: emoji ? this.pipes.photo : this.pipes.ink,
        buffer: null,
        first: this.#quad(x - pad, top, x + l.wide + pad, top + tall),
        count: 6,
        item,
        group: print.group,
      });
      edge -= l.text.length;
    }
  }
  /** A moving picture sends each new frame to the same place, and needs no smaller copies: it is small already. */
  #photo(p: HTMLCanvasElement, version: number): Photo | null {
    const known = this.#photos.get(p);
    if (known) known.seen = this.#frame;
    if (known?.version === version) return known;
    if (!known && performance.now() > this.#until) {
      this.#late = true;
      return null;
    }
    const size: [number, number] = [p.width, p.height],
      levels = version ? 1 : 1 + Math.floor(Math.log2(Math.max(...size)));
    const texture =
      known?.texture ??
      this.device.createTexture({
        size,
        mipLevelCount: levels,
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
    let from = p,
      bytes = 0;
    for (let mipLevel = 0; mipLevel < levels; mipLevel++) {
      const [w, h] = size.map((n) => Math.max(1, n >> mipLevel));
      if (mipLevel) {
        const half = Object.assign(document.createElement("canvas"), { width: w, height: h });
        half.getContext("2d")!.drawImage(from, 0, 0, w, h);
        from = half;
      }
      const { data } = from.getContext("2d")!.getImageData(0, 0, w, h);
      for (let i = 3; i < data.length; i += 4)
        if (data[i] < 255) for (let j = 1; j < 4; j++) data[i - j] = (data[i - j] * data[i]) / 255;
      this.device.queue.writeTexture({ texture, mipLevel }, data, { bytesPerRow: w * 4 }, [w, h]);
      bytes += data.length;
    }
    if (known) return Object.assign(known, { version });
    const photo = { texture, group: this.#seeing(texture), version, bytes, seen: this.#frame };
    this.#photos.set(p, photo);
    this.#printed += bytes;
    return photo;
  }
  picture(p: HTMLCanvasElement, at: Matrix, w: number, h: number, alpha: number, version = 0) {
    const print = this.#photo(p, version);
    if (!print) return;
    const item = this.#item(at, [1, 1, 1, 1], alpha),
      o = item * FLOATS;
    this.#data.set([0, 0, 1 / w, 1 / h], o + 16);
    this.#draws.push({
      pipe: this.pipes.photo,
      buffer: null,
      first: this.#quad(0, 0, w, h),
      count: 6,
      item,
      group: print.group,
    });
  }
  end() {
    const { device } = this,
      { queue } = device,
      screen = this.#screen!;
    if (this.#items.size < this.#data.byteLength) {
      this.#items.destroy();
      [this.#items, this.#itemGroup] = this.#roomFor(this.#data.byteLength);
    }
    if (this.#loose.size < this.#points.byteLength) {
      this.#loose.destroy();
      this.#loose = this.#vertices(this.#points.byteLength);
    }
    queue.writeBuffer(this.#items, 0, this.#data, 0, this.#n * FLOATS);
    queue.writeBuffer(this.#loose, 0, this.#points, 0, this.#np);
    const encoder = device.createCommandEncoder(),
      [r, g, b] = rgba(PAGE),
      pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: screen.colorView,
            resolveTarget: this.context.getCurrentTexture().createView(),
            clearValue: { r, g, b, a: 1 },
            loadOp: "clear",
            storeOp: "discard",
          },
        ],
        depthStencilAttachment: {
          view: screen.stencilView,
          stencilClearValue: 0,
          stencilLoadOp: "clear",
          stencilStoreOp: "discard",
        },
      });
    pass.setBindGroup(0, this.#itemGroup);
    let pipe: GPURenderPipeline | undefined, buffer: GPUBuffer | undefined, group: GPUBindGroup | undefined;
    for (const d of this.#draws) {
      const from = d.buffer ?? this.#loose;
      if (d.pipe !== pipe) pass.setPipeline((pipe = d.pipe));
      if (from !== buffer) pass.setVertexBuffer(0, (buffer = from));
      if (d.group && d.group !== group) pass.setBindGroup(1, (group = d.group));
      pass.draw(d.count, 1, d.first, d.item);
    }
    pass.end();
    queue.submit([encoder.finish()]);
    if (this.#printed > MEMORY) this.#forget();
    return !this.#late;
  }
  /** Let go of prints that have not been on screen for a while. */
  #forget() {
    for (const [owner, all] of this.#prints) {
      for (const [key, p] of all)
        if (p.seen < this.#frame - 60) {
          this.#printed -= p.bytes;
          p.texture.destroy();
          all.delete(key);
        }
      if (!all.size) this.#prints.delete(owner);
    }
    for (const [p, photo] of this.#photos)
      if (photo.seen < this.#frame - 60) {
        this.#printed -= photo.bytes;
        photo.texture.destroy();
        this.#photos.delete(p);
      }
  }
  close() {
    this.#screen?.color.destroy();
    this.#screen?.stencil.destroy();
    for (const b of [this.#view, this.#items, this.#loose, ...this.#pages]) b.destroy();
    for (const all of this.#prints.values()) for (const p of all.values()) p.texture.destroy();
    for (const p of this.#photos.values()) p.texture.destroy();
    this.context.unconfigure();
  }
}
