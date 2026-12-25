/**
 * Opening without a wait. When the page is left, it keeps a still of itself; index.html shows that at once, and it
 * goes away when the real page behind it is complete. A reload finds the still of its own tab, a new tab the latest one.
 * @module
 */
import type { View } from "../domain/model.ts";
import { frame, pause } from "./drawing.ts";

const KEY = "leaving",
  /** Lists that go back to where they were. */
  LISTS = [".dir .scroll", ".strip .steps"],
  /** Things that will not be there after a reload, or do not work in a still. */
  PASSING =
    ".player, .toast, .lost, .pop, .held, .land, .timing, .scrub, iframe, video, textarea, .selected-shape-actions," +
    " .popover, .Modal, .dropdown-menu, .excalidraw__embeddable-container, canvas:not(.static)",
  /** However slow something is, the page shows after this many ms. */
  LONGEST = 4000,
  /** Canvases this close to the edge of the sidebar count as in sight. */
  NEARBY = 200;

interface Still {
  html: string;
  scroll: [string, number, number][];
  step: string | null;
  view: View | null;
}
/** How the page was left. */
export const left = ((): Still | null => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
})();

/** The canvases that were in sight in the sidebar. null when that is not known. */
export const near = ((): Set<string> | null => {
  const ids = sessionStorage.getItem("near") ?? localStorage.getItem("near");
  return ids ? new Set(ids.split(",")) : null;
})();

const cover = () => document.getElementById("boot");
const inSight = (e: Element, margin = 0) => {
  const r = e.getBoundingClientRect();
  return r.bottom > -margin && r.top < innerHeight + margin && r.right > 0 && r.left < innerWidth;
};
const stillOf = (shell: HTMLElement) => {
  const copy = shell.cloneNode(true) as HTMLElement,
    both = <E extends Element>(q: string) => {
      const theirs = copy.querySelectorAll<E>(q);
      return [...shell.querySelectorAll<E>(q)].map((e, i) => [e, theirs[i]] as const);
    };
  for (const [e, c] of both<HTMLInputElement>("input")) c.setAttribute("value", e.value);
  // Without its font yet, a name may take another number of lines; the list must not move.
  for (const [e, c] of both<HTMLElement>(".fold, .none"))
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
  // Last, because it changes what there is to find.
  for (const [e, c] of both(".item")) if (!inSight(e)) c.replaceChildren();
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
        html: stillOf(shell).outerHTML,
        scroll: LISTS.flatMap((q) => {
          const e = shell.querySelector(q);
          return e ? [[q, e.scrollLeft, e.scrollTop] as [string, number, number]] : [];
        }),
        step: sessionStorage.getItem("step"),
        view: view(),
      };
      const text = JSON.stringify(still);
      // Where a new tab opens: always the step that is in the picture.
      if (still.step) localStorage.setItem("step", still.step);
      // The canvases whose pictures will be in sight, so those can come first.
      const rows = [...shell.querySelectorAll<HTMLElement>("[data-row^='scene:']")],
        close = rows.filter((e) => inSight(e, NEARBY)).map((e) => e.dataset.row!.slice("scene:".length));
      for (const place of [sessionStorage, localStorage]) {
        place.setItem("near", close.join());
        try {
          place.setItem(KEY, text);
        } catch {
          place.removeItem(KEY); // too big to keep; the outline shows instead
        }
      }
    } catch {
      // Then the next page starts without it.
    }
  };
  const hidden = () => {
    if (document.hidden) leave();
  };
  addEventListener("pagehide", leave);
  // A new tab may open while this one stays.
  document.addEventListener("visibilitychange", hidden);
  return () => {
    removeEventListener("pagehide", leave);
    document.removeEventListener("visibilitychange", hidden);
  };
};

let drawing = 0;
/** The page is not complete while this runs. */
export const waitFor = async (work: Promise<unknown>) => {
  drawing++;
  await work.catch(() => {});
  drawing--;
};
let shown = () => {};
/** The person can see the page. What they did not have to wait for can be done now. */
export const uncovered = new Promise<void>((done) => (shown = done));
/** The board is on screen. Uncovers the page once the pictures in sight are drawn too. */
export const uncover = async () => {
  const boot = cover();
  if (!boot || boot.className) return;
  for (const [q, x, y] of left?.scroll ?? []) document.querySelector(`#root ${q}`)?.scrollTo(x, y);
  const until = performance.now() + LONGEST;
  // The thumbnails first have to notice that they are in sight.
  for (let calm = 0; calm < 3 && performance.now() < until; calm = drawing ? 0 : calm + 1) await frame();
  boot.className = "done";
  await pause(160);
  boot.remove();
  shown();
};
