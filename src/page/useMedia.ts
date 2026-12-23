/**
 * Adding GIFs, videos and links to the board, however they come in.
 * @module
 */
import { useEffect, useMemo, useState } from "react";
import { messageOf } from "../domain/problem.ts";
import type { Point } from "../domain/model.ts";
import { post } from "./api.ts";
import { canvasEl, type Excali } from "./drawing.ts";
import { fitTelegram, fromFile, isMedia, mediaLink, place } from "./embed.tsx";
import type { Session } from "./session.ts";

/** The "GIF or video" form, while it is open. */
export interface Adding {
  url: string;
  busy?: boolean;
  error?: string | null;
}
/** A GIF copied from a web page arrives as HTML with the picture's address in it. */
const gifIn = (html: string) =>
  /<img[^>]+src="(https?:[^"]+\.gif[^"]*)"/i.exec(html)?.[1].replaceAll("&amp;", "&");

/** GIFs, videos and embeds: from the form, pasted, or dropped on the board. */
export const useMedia = (session: Session, api: Excali | null, fail: (e: unknown) => void) => {
  const [adding, setAdding] = useState<Adding | null>(null),
    [busy, setBusy] = useState(false);
  const { addLink, addFiles } = useMemo(() => {
    const busily = async <T>(work: Promise<T>) => {
      setBusy(true);
      try {
        return await work;
      } finally {
        setBusy(false);
      }
    };
    return {
      /** `p` is where on the board; without it, in the middle. Says whether it worked. */
      addLink: async (url: string, p?: Point) => {
        const at = session.spotAt(p);
        setAdding((a) => a && { ...a, busy: true });
        try {
          place(session.api, await busily(post("embed", { url })), at);
          setAdding(null);
          return true;
        } catch (e) {
          setAdding((a) => a && { ...a, busy: false, error: messageOf(e) });
          if (p) fail(e);
          return false;
        }
      },
      addFiles: async (files: File[], p?: Point) => {
        const [x, y] = session.spotAt(p);
        setAdding(null);
        for (const [k, f] of files.entries())
          try {
            place(session.api, await busily(fromFile(f)), [x + k * 40, y + k * 40]);
          } catch (e) {
            fail(e);
          }
      },
    };
  }, [session]);

  useEffect(() => {
    if (!api) return;
    const board = canvasEl(),
      here = (e: MouseEvent): Point => {
        const r = board.getBoundingClientRect();
        return [e.clientX - r.x, e.clientY - r.y];
      },
      on = (e: Event) => e.target instanceof Node && board.contains(e.target);
    /** Where the mouse is on the board, for pasting under it. */
    let mouse: Point | undefined;
    /** Ours, not Excalidraw's. */
    const take = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const track = (e: PointerEvent) => {
      mouse = on(e) ? here(e) : undefined;
    };
    const paste = (e: ClipboardEvent) => {
      const typing =
        e.target instanceof Element && e.target.closest("input, textarea, [contenteditable=true]");
      if (session.playing || typing || !e.clipboardData) return;
      const files = [...e.clipboardData.files].filter(isMedia),
        url =
          mediaLink(e.clipboardData.getData("text/plain")) ??
          mediaLink(gifIn(e.clipboardData.getData("text/html")));
      if (files.length) {
        take(e);
        addFiles(files, mouse);
      } else if (url) {
        take(e);
        const at = mouse;
        addLink(url, at).then((ok) => {
          if (!ok && !at) fail(new Error("That link could not be added."));
        });
      }
    };
    const drop = (e: DragEvent) => {
      if (!on(e) || !e.dataTransfer) return;
      const files = [...e.dataTransfer.files],
        url = mediaLink(e.dataTransfer.getData("text/uri-list").split("\n")[0]);
      if (files.some(isMedia)) {
        take(e);
        addFiles(files.filter(isMedia), here(e));
      } else if (!files.length && url) {
        take(e);
        addLink(url, here(e));
      }
    };
    const resize = fitTelegram(api);
    addEventListener("paste", paste, true);
    addEventListener("drop", drop, true);
    addEventListener("pointermove", track, true);
    addEventListener("message", resize);
    return () => {
      removeEventListener("paste", paste, true);
      removeEventListener("drop", drop, true);
      removeEventListener("pointermove", track, true);
      removeEventListener("message", resize);
    };
  }, [api]);
  return { adding, setAdding, busy, addLink, addFiles };
};
