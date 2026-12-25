/**
 * Dragging canvases and folders in the sidebar. While it goes on, the marks are moved directly in the page, so a long
 * list does not have to be drawn again for every move of the pointer.
 * @module
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as Press,
  type RefObject,
} from "react";
import type { Board } from "../domain/model.ts";
import { pathOf } from "../domain/queries.ts";
import { INDENT, landingOf, type Kind, type Landing, type Row } from "./landing.ts";

/** This far from the top or bottom of the list, it starts to scroll; fastest at the edge itself. */
const EDGE = 64,
  FASTEST = 1.1, // pixels per ms
  /** Resting this long on a closed folder opens it. */
  REST = 650;

export interface Dragged {
  kind: Kind;
  id: string;
}
interface Options {
  doc: Board;
  list: RefObject<HTMLElement | null>;
  /** The line in the gap, and the label at the pointer. */
  line: RefObject<HTMLElement | null>;
  label: RefObject<HTMLElement | null>;
  isShut: (folder: string) => boolean;
  open: (folder: string) => void;
  onDrop: (what: Dragged, to: Landing) => void;
}

const nameOf = (doc: Board, id: string | null) =>
  (doc.folders.find((f) => f.id === id) ?? doc.scenes.find((s) => s.id === id))?.name || "Untitled";
/** What follows it now. Landing in front of that one changes nothing. */
const nextOf = (doc: Board, { kind, id }: Dragged) => {
  const all: { id: string; in: string | null }[] =
      kind === "folder"
        ? doc.folders.map((f) => ({ id: f.id, in: f.parent }))
        : doc.scenes.map((s) => ({ id: s.id, in: s.folder })),
    me = all.find((x) => x.id === id),
    mates = all.filter((x) => x.in === me?.in);
  return { parent: me?.in ?? null, before: mates[mates.findIndex((x) => x.id === id) + 1]?.id ?? null };
};

/** @returns What is being dragged, and what a row needs so that it can be. */
export const useSorting = (options: Options) => {
  const [held, setHeld] = useState<Dragged | null>(null),
    now = useRef(options),
    /** Where on screen the dragged row was, or was let go: it stays there when the list gets shorter or longer. */
    anchor = useRef<{ what: Dragged; y: number } | null>(null),
    stop = useRef<(() => void) | null>(null);
  now.current = options;
  useEffect(() => () => stop.current?.(), []);

  const rowOf = (what: Dragged): HTMLElement | null => {
    const { doc, list } = now.current,
      find = (w: Dragged) => list.current?.querySelector<HTMLElement>(`[data-row="${w.kind}:${w.id}"]`);
    const own = find(what);
    if (own) return own;
    // It went into a closed folder.
    const home =
      what.kind === "folder"
        ? doc.folders.find((f) => f.id === what.id)?.parent
        : doc.scenes.find((s) => s.id === what.id)?.folder;
    return pathOf(doc, home).flatMap((f) => find({ kind: "folder", id: f.id }) ?? [])[0] ?? null;
  };
  useLayoutEffect(() => {
    const el = now.current.list.current,
      a = anchor.current;
    if (!el || !a) return;
    el.style.paddingTop = "";
    el.style.paddingBottom = held ? `${el.clientHeight}px` : "";
    const row = rowOf(a.what);
    if (!row) return;
    const off = () => row.getBoundingClientRect().top - a.y;
    el.scrollTop += off();
    if (held && off() < 0) el.style.paddingTop = `${-off()}px`;
    if (held) return;
    anchor.current = null;
    row.animate([{ background: "rgba(168, 165, 255, 0.55)" }, { background: "transparent" }], 900);
  }, [held]);

  const grab = (what: Dragged) => (down: Press<HTMLElement>) => {
    if (down.button || down.pointerType === "touch" || stop.current) return;
    if ((down.target as Element).closest(".acts, .x, input")) return;
    down.stopPropagation();
    const row = down.currentTarget,
      from = { x: down.clientX, y: down.clientY },
      grip = from.y - row.getBoundingClientRect().top;
    let { x, y } = from,
      active = false,
      frame = 0,
      last = 0,
      way = { up: false, down: false },
      landing: Landing | null = null,
      lit: Element[] = [],
      rest = { on: "", since: 0 };

    const rows = (): Row[] => {
      const { doc, list, isShut } = now.current;
      return [...list.current!.querySelectorAll<HTMLElement>("[data-row]")].flatMap((el) => {
        const [kind, id] = el.dataset.row!.split(":") as [Kind, string];
        if (what.kind === "folder" && kind === "scene") return [];
        const { top, bottom } = el.getBoundingClientRect(),
          parent =
            kind === "folder"
              ? doc.folders.find((f) => f.id === id)?.parent
              : doc.scenes.find((s) => s.id === id)?.folder,
          path = pathOf(doc, parent);
        return {
          kind,
          id,
          parent: parent ?? null,
          depth: path.length,
          top,
          bottom,
          open: kind === "folder" && !isShut(id),
          own: id === what.id || path.some((f) => f.id === what.id),
        };
      });
    };
    const scroll = (all: Row[], ms: number) => {
      const el = now.current.list.current!,
        box = el.getBoundingClientRect();
      way = { up: way.up || y < from.y - 8, down: way.down || y > from.y + 8 };
      const up = way.up ? Math.min(1, (box.top + EDGE - y) / EDGE) : 0,
        below =
          way.down && (all.at(-1)?.bottom ?? 0) > box.bottom - EDGE
            ? Math.min(1, (y - box.bottom + EDGE) / EDGE)
            : 0;
      if (up > 0) el.scrollTop -= up * FASTEST * ms;
      if (below > 0) el.scrollTop += below * FASTEST * ms;
      return up > 0 || below > 0;
    };
    const show = (all: Row[]) => {
      const { doc, list, line, label } = now.current,
        el = list.current!,
        find = (id: string | null) => el.querySelector(`[data-row="folder:${id}"]`);
      for (const e of lit) e.removeAttribute("data-land");
      lit = [];
      const same = nextOf(doc, what),
        stays =
          !landing ||
          (landing.parent === same.parent && (landing.before === same.before || landing.before === what.id)),
        gap = landing && "y" in landing.mark ? landing.mark : null;
      if (stays) landing = null;
      line.current!.hidden = !landing || !gap;
      if (landing) {
        const target = find(landing.parent);
        if (target) {
          target.setAttribute("data-land", gap ? "home" : "inside");
          lit.push(target);
        }
        if (gap) {
          const box = el.getBoundingClientRect(),
            left = 12 + gap.depth * INDENT;
          line.current!.style.transform = `translate(${left}px, ${gap.y - box.top + el.scrollTop}px)`;
          line.current!.style.width = `${el.clientWidth - left - 12}px`;
        }
      }
      const where = !landing
        ? "Stays where it is"
        : landing.parent === null
          ? "Top level"
          : `${gap ? "In" : "Inside"} ${pathOf(doc, landing.parent)
              .map((f) => f.name || "Untitled folder")
              .join(" / ")}`;
      const [title, to] = label.current!.children;
      title.textContent = nameOf(doc, what.id);
      to.textContent = where;
      // Beside the list, so it does not cover the names to aim at.
      const beside = Math.max(x + 14, el.getBoundingClientRect().right + 10);
      label.current!.style.transform = `translate(${beside}px, ${Math.min(Math.max(8, y - 26), innerHeight - 64)}px)`;
      return all;
    };
    const tick = (time: number) => {
      frame = requestAnimationFrame(tick);
      const ms = Math.min(40, time - (last || time));
      last = time;
      if (!now.current.label.current || !now.current.list.current) return; // not drawn yet
      let all = rows();
      const moving = scroll(all, ms);
      if (moving) all = rows();
      const depth = all.find((r) => r.id === what.id)?.depth ?? 0;
      landing = landingOf(all, { kind: what.kind, depth, shift: x - from.x }, y);
      const aim = landing && "folder" in landing.mark ? landing.mark.folder : "";
      show(all);
      if (rest.on !== aim || moving) rest = { on: aim, since: time };
      const { doc, isShut, open } = now.current;
      // A folder only has to open for a folder when there are folders in it.
      const more = what.kind === "scene" || doc.folders.some((f) => f.parent === aim);
      if (aim && more && isShut(aim) && time - rest.since > REST) open(aim);
    };
    const move = (e: PointerEvent) => {
      ({ clientX: x, clientY: y } = e);
      if (active || Math.hypot(x - from.x, y - from.y) < 6) return;
      active = true;
      anchor.current = { what, y: from.y - grip };
      document.body.classList.add("sorting");
      setHeld(what);
      frame = requestAnimationFrame(tick);
    };
    const end = (drop: boolean) => {
      stop.current = null;
      cancelAnimationFrame(frame);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", cancel);
      removeEventListener("blur", cancel);
      removeEventListener("keydown", key, true);
      if (!active) return;
      for (const e of lit) e.removeAttribute("data-land");
      document.body.classList.remove("sorting");
      // Letting go is not a click on whatever is under the pointer.
      const hush = (e: Event) => (e.stopPropagation(), e.preventDefault());
      addEventListener("click", hush, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", hush, true));
      anchor.current = { what, y: drop && landing ? y - grip : from.y - grip };
      if (drop && landing) now.current.onDrop(what, landing);
      setHeld(null);
    };
    const up = () => end(true),
      cancel = () => end(false),
      key = (e: KeyboardEvent) => {
        if (!active || e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        end(false);
      };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel);
    addEventListener("blur", cancel);
    addEventListener("keydown", key, true);
    stop.current = cancel;
  };
  return { held, grab };
};
