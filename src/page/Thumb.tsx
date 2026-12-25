/**
 * Small pictures of steps, for the strip and the sidebar.
 * @module
 */
import { memo, useEffect, useRef } from "react";
import { exportToSvg } from "@excalidraw/excalidraw";
import { live } from "../domain/anim.ts";
import type { El, Files } from "../domain/model.ts";
import { waitFor } from "./boot.ts";
import { bounds, toExcalidraw, toFiles } from "./drawing.ts";

const PAD = 8;

const svgOf = async (els: El[], files: Files, box: string) => {
  // Invisible corner marks give every thumbnail the same frame, so movement is visible in the strip.
  const [x1, y1, x2, y2] = box.split(",").map(Number),
    dot = (x: number, y: number, id: string): El => ({
      ...els[0],
      id,
      index: null,
      type: "rectangle",
      x,
      y,
      width: 1,
      height: 1,
      angle: 0,
      opacity: 0,
      boundElements: null,
      containerId: null,
      frameId: null,
      isDeleted: false,
    });
  const calm = els.map((e): El =>
    e.type === "embeddable"
      ? { ...e, type: "rectangle", link: null, backgroundColor: "#262a35", roughness: 0 }
      : { ...e },
  );
  const all = [...calm, dot(x1, y1, "c1"), dot(x2 - 1, y2 - 1, "c2")];
  const svg = await exportToSvg({
    elements: toExcalidraw(all),
    files: toFiles(files),
    appState: { exportBackground: false },
    exportPadding: PAD,
    skipInliningFonts: true,
  });
  const [left, top] = bounds(all);
  for (const e of els) {
    const m = e.type === "embeddable" ? e.customData?.embed : undefined;
    const href = m && "kind" in m && (m.poster ?? (m.kind === "image" && m.src));
    if (!href) continue;
    const cover = document.createElementNS("http://www.w3.org/2000/svg", "image");
    const place = { href, x: e.x - left + PAD, y: e.y - top + PAD, width: e.width, height: e.height };
    for (const [k, v] of Object.entries({ ...place, opacity: e.opacity / 100 }))
      cover.setAttribute(k, `${v}`);
    svg.append(cover);
  }
  return svg;
};

const seen = new Map<Element, () => void>();
const watcher = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries)
      if (isIntersecting) {
        watcher.unobserve(target);
        seen.get(target)?.();
      }
  },
  // Also a little before it scrolls into sight, in the lists as well.
  { rootMargin: "300px", scrollMargin: "300px" } as IntersectionObserverInit,
);
/** Calls this once, when the element is in sight: a big board has hundreds of pictures, a screen has room for twenty. */
const whenSeen = (e: Element, then: () => void) => {
  seen.set(e, then);
  watcher.observe(e);
  return () => {
    seen.delete(e);
    watcher.unobserve(e);
  };
};

interface Props {
  elements: El[];
  files: Files;
  /** The frame shared by all pictures of a canvas, from frameOf(). */
  box: string;
}
/** A small picture of one step. */
export const Thumb = memo(function Thumb({ elements, files, box }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const drawn = useRef(false);
  useEffect(() => {
    let timer = 0,
      old = false;
    const draw = async () => {
      const els = live(elements),
        svg = els.length ? [await svgOf(els, files, box)] : [];
      if (old) return;
      ref.current?.replaceChildren(...svg);
      drawn.current = els.length > 0;
    };
    const unwatch = whenSeen(ref.current!, () => {
      // While someone is drawing, not for every line.
      if (drawn.current) timer = window.setTimeout(draw, 250);
      else waitFor(draw());
    });
    return () => {
      old = true;
      unwatch();
      clearTimeout(timer);
    };
  }, [elements, files, box]);
  return <span className="thumb" ref={ref} />;
});
