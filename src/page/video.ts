/**
 * Turns steps into an MP4 in the browser: every frame is drawn on its own clock, so a slow computer only makes it take longer.
 * @module
 */
import type { AudioBufferSource } from "mediabunny";
import { CUT, fitView, mixView, schedule, type Plan, type Shot } from "../domain/anim.ts";
import { LIGHT } from "../domain/colour.ts";
import { pointer, type Pointer } from "../domain/pointer.ts";
import { poses, type Pose } from "../domain/pose.ts";
import type { El, Files, Media, Point, Take, View } from "../domain/model.ts";
import { Canvas2d } from "./canvas2d.ts";
import { PAGE, pause } from "./drawing.ts";
import { mediaOf } from "./embed.tsx";
import { gifOf, once } from "./gif.ts";
import { paint } from "./painter.ts";
import { artOf, needs, prepare } from "./shapes.ts";

const context = (cv: HTMLCanvasElement) => cv.getContext("2d")!;
const picture = once(async (src) => {
  const i = new Image();
  i.src = src;
  await i.decode();
  return i;
});
const clip = once(async (src) => {
  const M = await import("mediabunny"),
    input = new M.Input({
      source: new M.UrlSource(new URL(src, location.href).href),
      formats: M.ALL_FORMATS,
    }),
    track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("This file has no picture.");
  return {
    sink: new M.CanvasSink(track, { width: Math.min(1280, track.displayWidth), poolSize: 2 }),
    end: await track.computeDuration(),
  };
});
/** How long an embed has been on screen, in ms. */
type Age = (id: string) => number;
type Picture = HTMLImageElement | HTMLCanvasElement | OffscreenCanvas;
const sizeOf = (p: Picture): [number, number] =>
  p instanceof HTMLImageElement ? [p.naturalWidth, p.naturalHeight] : [p.width, p.height];
/** What an embed looks like ms after it appeared. A site's own player cannot be filmed, so those show their cover. */
const still = async (m: Media, ms: number): Promise<Picture | null> => {
  if (m.kind === "image" && /\.gif$/.test(m.src) && ms > 0 && "ImageDecoder" in window) {
    const g = await gifOf(m.src);
    if (g) {
      await g.exact(ms);
      return g.canvas;
    }
  }
  if (m.kind === "video" && ms > 0) {
    const c = await clip(m.src);
    if (c) {
      const f = await c.sink.getCanvas(Math.min(ms / 1000, c.end - 0.05));
      if (f) return f.canvas;
    }
  }
  const src = m.kind === "image" ? m.src : m.poster;
  return src ? picture(src) : null;
};
/** Films and sites go on top of the drawing. */
const overlay = async (cv: HTMLCanvasElement, embeds: El[], view: View, ms?: Age) => {
  const c = context(cv),
    z = view.z;
  for (const e of embeds) {
    const m = mediaOf(e),
      img = m ? await still(m, ms?.(e.id) ?? 0) : null,
      w = e.width * z,
      h = e.height * z;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = e.opacity / 100;
    c.translate((e.x + view.x) * z + w / 2, (e.y + view.y) * z + h / 2);
    c.rotate(e.angle ?? 0);
    c.beginPath();
    c.roundRect(-w / 2, -h / 2, w, h, Math.min((e.roundness?.value ?? 32) * z, w / 4, h / 4));
    c.clip();
    if (m?.kind !== "image" || !img) {
      c.fillStyle = "#262a35";
      c.fillRect(-w / 2, -h / 2, w, h);
    }
    if (img) {
      const [iw, ih] = sizeOf(img),
        k = Math.min(w / iw, h / ih);
      c.drawImage(img, (-iw * k) / 2, (-ih * k) / 2, iw * k, ih * k);
    }
    if (m?.kind === "frame" || (m?.kind === "video" && !ms)) {
      const r = Math.min(w, h) * 0.11;
      c.fillStyle = "rgba(20,22,28,.7)";
      c.beginPath();
      c.arc(0, 0, r, 0, 7);
      c.fill();
      c.fillStyle = "#fff";
      c.beginPath();
      c.moveTo(-r * 0.3, -r * 0.45);
      c.lineTo(r * 0.5, 0);
      c.lineTo(-r * 0.3, r * 0.45);
      c.fill();
    }
    if (m?.kind === "frame") {
      c.fillStyle = "#eceef4";
      c.font = `600 ${Math.max(10, h * 0.05)}px Assistant, sans-serif`;
      c.fillText(m.site ?? "", -w / 2 + h * 0.05, h / 2 - h * 0.05);
    }
    c.restore();
  }
  return cv;
};
/** Draw a moment as seen through a view (zoom and scroll), at an exact size. */
export const shot = async (
  on: Canvas2d,
  all: Pose[],
  view: View,
  W: number,
  H: number,
  ms?: Age,
  hand?: Pointer | null,
) => {
  for (const p of all) if (p.el.type === "image") await artOf(p.art)?.gif?.exact(ms?.(p.el.id) ?? 0);
  paint(on, all, view, W, H, 1, { hand });
  const embeds = all.map((p) => p.el).filter((e) => e.type === "embeddable");
  return overlay(on.c.canvas, embeds, view, ms);
};
const caption = (c: CanvasRenderingContext2D, text: string, W: number, H: number) => {
  if (!text) return;
  const k = H / 1080;
  c.font = `${34 * k}px Excalifont, Assistant, sans-serif`;
  c.fillStyle = LIGHT;
  c.textAlign = "center";
  c.textBaseline = "middle";
  const lines = [""];
  for (const w of text.split(" ")) {
    const t = `${lines.at(-1)} ${w}`.trim();
    if (c.measureText(t).width > W * 0.8 && lines.at(-1)) lines.push(w);
    else lines[lines.length - 1] = t;
  }
  const wide = Math.max(...lines.map((l) => c.measureText(l).width)) + 44 * k,
    tall = lines.length * 44 * k + 10 * k;
  c.save();
  c.fillStyle = "rgba(20,22,28,.84)";
  c.shadowColor = "rgba(20,22,28,.9)";
  c.shadowBlur = 16 * k;
  c.beginPath();
  c.roundRect(W / 2 - wide / 2, H - 58 * k + 27 * k - tall, wide, tall, 12 * k);
  c.fill();
  c.restore(); // the page colour, to keep words clear of lines passing under them
  lines.forEach((l, i) => c.fillText(l, W / 2, H - 58 * k - (lines.length - 1 - i) * 44 * k));
};
/** When each step starts, in ms: from the voice recording if there is one, otherwise from the steps themselves. */
export const cues = (reel: Shot[], take?: Take) => {
  if (take) {
    const at = take.marks
      .map((m) => ({ i: reel.findIndex((r) => r.step.id === m.step), at: m.at }))
      .filter((m) => m.i >= 0);
    return { at, end: take.dur + 400 };
  }
  let t = 0;
  const at = reel.map((r, i) => {
    const o = { i, at: t };
    t += (r.cut ? CUT : 0) + r.total + r.rest;
    return o;
  });
  return { at, end: t };
};
interface VideoOptions {
  reel: Shot[];
  files: Files;
  take?: Take;
  /** The voice recording itself. */
  audio?: Blob;
  captions?: boolean;
  /** 0 to 1 */
  onProgress?: (done: number) => void;
  signal?: AbortSignal;
  W?: number;
  H?: number;
  fps?: number;
}
/**
 * Paint every frame and pack them into an MP4.
 *
 * @throws Error when this browser cannot encode video, or when `signal` stops it.
 */
export const makeVideo = async ({
  reel,
  files,
  take,
  audio,
  captions = true,
  onProgress,
  signal,
  W = 1920,
  H = 1080,
  fps = 30,
}: VideoOptions) => {
  const M = await import("mediabunny"),
    video = await M.getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width: W, height: H });
  if (!video) throw new Error("This browser cannot encode video. Try Chrome or Edge.");
  await document.fonts.load("34px Excalifont");
  const cv = Object.assign(document.createElement("canvas"), { width: W, height: H }),
    c = context(cv),
    out = new M.Output({ format: new M.Mp4OutputFormat(), target: new M.BufferTarget() }),
    src = new M.CanvasSource(cv, { codec: video, bitrate: 10e6 });
  out.addVideoTrack(src, { frameRate: fps });
  let sound: AudioBufferSource | undefined, buf: AudioBuffer | undefined;
  if (audio) {
    const ac = new AudioContext({ sampleRate: 48000 });
    buf = await ac.decodeAudioData(await audio.arrayBuffer());
    ac.close();
    const codec = await M.getFirstEncodableAudioCodec(["aac", "opus"], {
      numberOfChannels: buf.numberOfChannels,
      sampleRate: 48000,
    });
    if (!codec) throw new Error("This browser cannot encode the voice track. Try Chrome or Edge.");
    sound = new M.AudioBufferSource({ codec, bitrate: 160e3 });
    out.addAudioTrack(sound);
  }
  await out.start();
  if (sound && buf) {
    await sound.add(buf);
    sound.close();
  }
  const { at, end } = cues(reel, take),
    total = Math.ceil((end / 1000) * fps);
  /** When each embed first showed, so its film starts there. */
  const born = new Map<string, number>();
  const film = new Canvas2d(document.createElement("canvas"));
  let k = 0,
    drawn = "",
    last: HTMLCanvasElement | null = null,
    plan: Plan | undefined,
    planned = -1,
    hand: Point | null = null,
    rest: Point | null = null;
  for (let n = 0; n < total; n++) {
    if (signal?.aborted) {
      await out.cancel();
      throw new Error("cancelled");
    }
    const T = (n * 1000) / fps;
    while (k < at.length - 1 && at[k + 1].at <= T) k++;
    const m = at[k],
      r = reel[m.i],
      el = T - m.at - (r.cut && k ? CUT : 0);
    if (planned !== m.i) {
      plan = schedule(r.prev, r.step);
      await prepare(needs(plan), files);
      planned = m.i;
      if (r.cut) born.clear(); // another canvas may use the same ids
      rest = hand;
    }
    const moving = r.step.elements.some(
      (e) =>
        !e.isDeleted &&
        (e.type === "embeddable" ? mediaOf(e)?.kind !== "frame" : e.type === "image" && !!artOf(e)?.gif),
    );
    if (el >= 0)
      for (const e of r.step.elements)
        if (/^(embeddable|image)$/.test(e.type) && !born.has(e.id)) born.set(e.id, T);
    const id =
      (moving || r.step.pointer) && el >= 0
        ? `t${n}`
        : el < 0
          ? `cut${k}:${Math.round(el)}`
          : `${k}:${Math.min(el, r.total)}`;
    if (id !== drawn) {
      drawn = id;
      c.globalAlpha = 1;
      c.fillStyle = PAGE;
      c.fillRect(0, 0, W, H);
      if (el < 0) {
        if (last) {
          c.globalAlpha = Math.max(0, (-el - 150) / (CUT - 150));
          c.drawImage(last, 0, 0);
          c.globalAlpha = 1;
        }
      } else {
        const a = fitView(r.from, W, H),
          z = fitView(r.to, W, H),
          t = Math.min(1, el / r.step.dur),
          els = poses(r.prev, r.step, t, plan),
          seen = (ms: number) => (r.pan ? mixView(a, z, ms / r.cam, W, H) : z),
          pen = pointer(r.step, plan!, el, rest ?? [W * 0.6, H * 1.1], seen, [W, H]);
        hand = pen?.at ?? null;
        last = els.length
          ? await shot(film, els, seen(el), W, H, (x) => Math.max(1, T - (born.get(x) ?? T)), pen)
          : null;
        if (last) c.drawImage(last, 0, 0);
      }
      if (captions) caption(c, r.step.name, W, H);
    }
    await src.add(n / fps, 1 / fps);
    if (n % 5 === 0) {
      onProgress?.(n / total);
      await pause();
    }
  }
  await out.finalize();
  onProgress?.(1);
  return new Blob([out.target.buffer!], { type: "video/mp4" });
};
