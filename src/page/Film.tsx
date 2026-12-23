/**
 * The screen that steps are played on: a painted canvas, with GIFs, videos and sites laid over it.
 * @module
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { El, View } from "../domain/model.ts";
import type { Pointer } from "../domain/pointer.ts";
import type { Pose } from "../domain/pose.ts";
import { Canvas2d } from "./canvas2d.ts";
import { playingEmbed } from "./embed.tsx";
import { ahead, paint, type Surface } from "./painter.ts";
import { graphicsCard, WebGpu } from "./webgpu.ts";

/** Pixels per point. The card paints finer than an ordinary screen shows, which smooths the edges, unless that turns
 * out to be too much for it. */
const FINE = 2,
  SLOW = 22,
  HALF_SECOND = 30;
/** What the player can do with the screen. */
export interface Screen {
  size: () => [number, number];
  /** Put a moment on screen. False when it is worth showing again, to sharpen it. */
  show: (poses: Pose[], view: View, hand?: Pointer | null) => boolean;
  /** Get ready to show these, a little per call. True when everything is. */
  ahead: (els: El[], view: View) => boolean;
}
const isEmbed = (p: Pose) => p.el.type === "embeddable";
/** Excalidraw's corners: fixed for big boxes, in proportion for small ones. */
const cornerOf = (e: El) =>
  e.roundness ? Math.min(e.roundness.value ?? 32, Math.min(e.width, e.height) / 4) : 0;

/** The screen itself. Calls `onReady` once it knows how it will paint. */
export function Film({ onReady }: { onReady: (screen: Screen) => void }) {
  const box = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    // a canvas keeps its first kind of painting for life, so changing over takes a new one
    [kind, setKind] = useState<"webgpu" | "2d" | null>(null),
    [embeds, setEmbeds] = useState<El[]>([]),
    /** When each picture appeared, so that a GIF starts at its beginning. */
    born = useRef(new Map<string, number>()),
    last = useRef<{ poses: Pose[]; view: View } | null>(null);
  const lay = () => {
    const now = last.current;
    if (!now) return;
    for (const { el: e } of now.poses.filter(isEmbed)) {
      const d = box.current?.querySelector<HTMLElement>(`[data-embed="${CSS.escape(e.id)}"]`);
      if (!d) continue;
      const { x, y, z } = now.view;
      Object.assign(d.style, {
        width: `${e.width}px`,
        height: `${e.height}px`,
        opacity: `${e.opacity / 100}`,
        transform: `translate(${(e.x + x) * z}px, ${(e.y + y) * z}px) scale(${z}) translate(${e.width / 2}px, ${e.height / 2}px) rotate(${e.angle}rad) translate(${-e.width / 2}px, ${-e.height / 2}px)`,
      });
      d.style.setProperty("--embeddable-radius", `${cornerOf(e)}px`);
    }
  };
  useEffect(() => {
    let gone = false;
    graphicsCard().then((card) => {
      if (gone) return;
      setKind(card ? "webgpu" : "2d");
      card?.lost.then(() => gone || setKind("2d"));
    });
    return () => {
      gone = true;
    };
  }, []);
  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !kind) return;
    let surface: Surface | null = null,
      gone = false,
      sharp = kind === "webgpu" ? Math.max(FINE, devicePixelRatio) : 0,
      before = 0,
      slow = 0;
    const pace = () => {
      const now = performance.now(),
        took = now - before;
      before = now;
      if (took > 200 || !sharp) return; // it was resting
      slow = took > SLOW ? slow + 1 : Math.max(0, slow - 1);
      if (slow > HALF_SECOND) sharp = 0;
    };
    const start = async () => {
      const card = kind === "webgpu" ? await graphicsCard() : null;
      if (gone) return;
      if (kind === "webgpu" && !card) return setKind("2d");
      try {
        surface = card ? new WebGpu(cv, card) : new Canvas2d(cv);
      } catch {
        return setKind("2d");
      }
      const on = surface,
        size = (): [number, number] => [
          box.current?.clientWidth || innerWidth,
          box.current?.clientHeight || innerHeight,
        ];
      onReady({
        size,
        ahead: (els, view) => ahead(on, els, view, ...size(), sharp || devicePixelRatio || 1),
        show: (poses, view, hand) => {
          const now = performance.now(),
            shown = born.current,
            ids = new Set(poses.flatMap((p) => (p.el.type === "image" ? [p.el.id] : [])));
          for (const id of shown.keys()) if (!ids.has(id)) shown.delete(id);
          for (const id of ids) if (!shown.has(id)) shown.set(id, now);
          last.current = { poses, view };
          const here = poses.filter(isEmbed).map((p) => p.el);
          // by id, so that React never moves one in the page: a site that is moved starts loading again
          setEmbeds((was) =>
            was.length === here.length && here.every((e) => was.some((w) => w.id === e.id))
              ? was
              : here.sort((a, b) => (a.id < b.id ? -1 : 1)),
          );
          lay();
          pace();
          return paint(on, poses, view, ...size(), sharp || devicePixelRatio || 1, {
            age: (id) => now - shown.get(id)!,
            hand,
          });
        },
      });
    };
    start();
    return () => {
      gone = true;
      surface?.close();
    };
  }, [kind]);
  useLayoutEffect(lay, [embeds]);
  return (
    <div className="film" ref={box}>
      {kind && <canvas key={kind} ref={canvas} data-painter={kind} />}
      {embeds.map((e) => (
        <div className="embed" key={e.id} data-embed={e.id}>
          {playingEmbed(e)}
        </div>
      ))}
    </div>
  );
}
