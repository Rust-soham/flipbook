/**
 * Where something dragged in the sidebar would land. Only sums on the visible rows, so it can be tested without a browser.
 *   Inside a folder: only when aimed at its name.
 *   Between two rows: a gap, on the level the dragged thing came from unless the pointer moves sideways.
 * @module
 */
export type Kind = "scene" | "folder";
export interface Row {
  kind: Kind;
  id: string;
  /** The folder it is in. */
  parent: string | null;
  depth: number;
  top: number;
  bottom: number;
  /** A folder that shows what is in it. */
  open?: boolean;
  /** The dragged thing itself, or something in it. */
  own?: boolean;
}
export interface Held {
  kind: Kind;
  /** The level it was on. */
  depth: number;
  /** How far the pointer went sideways since it was picked up. */
  shift: number;
}
export interface Landing {
  parent: string | null;
  /** The one it goes in front of, or last when null. */
  before: string | null;
  /** What shows it: a folder that lights up, or a line in the gap. */
  mark: { folder: string } | { y: number; depth: number };
}
/** How much further right each level starts. The same as .inside in style.css. */
export const INDENT = 23;
/** This far below the last row is the empty space at the end. */
const CLEAR = 24;

const folderLanding = (rows: Row[], held: Held, y: number): Landing | null => {
  const others = rows.filter((r) => r.kind === "folder" && !r.own);
  if (!others.length) return null;
  const on = others.find((r) => y >= r.top && y < r.bottom),
    part = on ? (y - on.top) / (on.bottom - on.top) : 0;
  if (on && part >= 0.3 && part <= 0.7) return { parent: on.id, before: null, mark: { folder: on.id } };
  const i = others.filter((r) => (r.top + r.bottom) / 2 < y).length,
    above: Row | undefined = others[i - 1],
    below: Row | undefined = others[i],
    end = Math.max(...rows.map((r) => r.bottom));
  // In the gap it came from, its old level is one of the choices, also when it was the only one in its folder.
  const at = rows.findIndex((x) => x.own),
    me: Row | undefined = rows[at],
    home = !!me && (above ? rows[at - 1]?.id === above.id : at === 0);
  const low = below?.depth ?? 0,
    high = Math.max(above?.depth ?? 0, low, home ? me.depth : 0),
    wanted = y > end + CLEAR ? 0 : held.depth + Math.round(held.shift / INDENT),
    depth = Math.max(low, Math.min(high, wanted)),
    mark = { y: above?.bottom ?? below!.top, depth };
  if (home && depth === me.depth) return { parent: me.parent, before: me.id, mark };
  if (below?.depth === depth) return { parent: below.parent, before: below.id, mark };
  // After the one above, or after a folder it is in.
  let mate = above!;
  while (mate.depth > depth) mate = others.find((r) => r.id === mate.parent)!;
  return { parent: mate.parent, before: null, mark };
};
const canvasLanding = (rows: Row[], y: number): Landing | null => {
  const others = rows.filter((r) => !r.own);
  if (!others.length) return null;
  const loose = others.filter((r) => r.kind === "scene" && r.parent === null),
    top: Landing = {
      parent: null,
      before: null,
      mark: { y: loose.at(-1)?.bottom ?? others[0].top, depth: 0 },
    };
  const i = others.findLastIndex((r) => r.top <= y),
    on = others[Math.max(i, 0)],
    next: Row | undefined = others[Math.max(i, 0) + 1];
  if (y > others.at(-1)!.bottom + CLEAR || (i < 0 && on.kind === "folder")) return top;
  const first = next?.kind === "scene" && next.parent === on.id ? next.id : null;
  if (on.kind === "folder") return { parent: on.id, before: first, mark: { folder: on.id } };
  if (y < (on.top + on.bottom) / 2)
    return { parent: on.parent, before: on.id, mark: { y: on.top, depth: on.depth } };
  const mate = next?.kind === "scene" && next.parent === on.parent ? next.id : null;
  return { parent: on.parent, before: mate, mark: { y: on.bottom, depth: on.depth } };
};
/**
 * @param rows What is visible, from the top down. While a folder is dragged, only folders.
 * @param y The pointer, measured like the rows.
 */
export const landingOf = (rows: Row[], held: Held, y: number) =>
  held.kind === "folder" ? folderLanding(rows, held, y) : canvasLanding(rows, y);
