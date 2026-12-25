/**
 * Reloading without a flicker. When the page is left, it keeps a still of itself; index.html shows that at once, and
 * it goes away when the real page behind it is complete.
 * @module
 */
import type { View } from "../domain/model.ts";
import { pause } from "./drawing.ts";

const KEY = "leaving",
  /** Lists that go back to where they were. */
  LISTS = [".dir .scroll", ".strip .steps"],
  /** Things that will not be there after a reload, or do not work in a still. */
  PASSING =
    ".player, .toast, .lost, .pop, .held, .land, .timing, .scrub, iframe, video, textarea, .selected-shape-actions," +
    " .popover, .Modal, .dropdown-menu, .excalidraw__embeddable-container, canvas:not(.static)",
  /** However slow something is, the page shows after this many ms. */
  LONGEST = 4000;

interface Still {
  w: number;
  h: number;
  html: string;
  scroll: [string, number, number][];
  step: string | null;
  view: View | null;
}
/** How the page was left, if this is a reload. */
export const left = ((): Still | null => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
})();

const cover = () => document.getElementById("boot");
const inSight = (e: Element) => {
  const r = e.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
};
const stillOf = (shell: HTMLElement) => {
  const copy = shell.cloneNode(true) as HTMLElement,
    both = <E extends Element>(q: string) => {
      const theirs = copy.querySelectorAll<E>(q);
      return [...shell.querySelectorAll<E>(q)].map((e, i) => [e, theirs[i]] as const);
    };
  for (const [e, c] of both<HTMLInputElement>("input")) c.setAttribute("value", e.value);
  // Without its font yet, a name may take another number of lines; the list must not move.
  for (const [e, c] of both<HTMLElement>(".item, .fold, .none"))
    c.style.height = `${e.getBoundingClientRect().height}px`;
  for (const [e, c] of both(".thumb")) if (!inSight(e)) c.replaceChildren();
  for (const [e, c] of both<HTMLCanvasElement>("canvas.static")) {
    const img = new Image();
    img.src = e.toDataURL("image/webp", 0.92);
    img.decoding = "sync";
    img.className = e.className;
    img.style.cssText = e.style.cssText;
    c.replaceWith(img);
  }
  for (const e of copy.querySelectorAll(PASSING)) e.remove();
  return copy;
};
/** Keeps a still whenever the page is left. */
export const keepStill = (view: () => View | null) => {
  const leave = () => {
    const shell = document.querySelector<HTMLElement>("#root .shell");
    // Left before it was complete: the last still is better.
    if (!shell || cover()) return;
    try {
      const still: Still = {
        w: innerWidth,
        h: innerHeight,
        html: stillOf(shell).outerHTML,
        scroll: LISTS.flatMap((q) => {
          const e = shell.querySelector(q);
          return e ? [[q, e.scrollLeft, e.scrollTop] as [string, number, number]] : [];
        }),
        step: sessionStorage.getItem("step"),
        view: view(),
      };
      sessionStorage.setItem(KEY, JSON.stringify(still));
    } catch {
      sessionStorage.removeItem(KEY); // too big to keep; the outline shows instead
    }
  };
  addEventListener("pagehide", leave);
  return () => removeEventListener("pagehide", leave);
};

let drawing = 0;
/** The page is not complete while this runs. */
export const waitFor = async (work: Promise<unknown>) => {
  drawing++;
  await work.catch(() => {});
  drawing--;
};
/** The board is on screen. Uncovers the page once the pictures in sight are drawn too. */
export const uncover = async () => {
  const boot = cover();
  if (!boot || boot.className) return;
  for (const [q, x, y] of left?.scroll ?? []) document.querySelector(`#root ${q}`)?.scrollTo(x, y);
  const until = performance.now() + LONGEST;
  // The thumbnails first have to notice that they are in sight.
  for (let calm = 0; calm < 3 && performance.now() < until; calm = drawing ? 0 : calm + 1) await pause(30);
  boot.className = "done";
  await pause(160);
  boot.remove();
};
