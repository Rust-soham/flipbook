/**
 * How ink and fills behave on a dark page.
 * @module
 */
import { SHAPES } from "./shapes.ts";
import type { El } from "./model.ts";

/** Plain ink on the dark page. */
export const LIGHT = "#e8eaf0",
  /** Plain ink on a bright fill. Also what Excalidraw itself starts with. */
  DARK = "#1e1e1e";
const filled = (e: El) =>
  e.backgroundColor !== "transparent" && (e.opacity ?? 100) > 0 && SHAPES.includes(e.type);
const bright = ({ backgroundColor: c, opacity = 100 }: El) => {
  const h = /^#([0-9a-f]{6})/i.exec(c)?.[1];
  if (!h) return true;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return ((0.299 * r + 0.587 * g + 0.114 * b) * opacity) / 100 > 115;
};
/**
 * Plain ink picks its own shade: dark on a bright fill, light everywhere else. Only the two default inks
 * are touched, so a colour someone chose stays.
 *
 * @param mark Supplies the random number that marks each new version.
 * @returns New versions of the elements that have to change, and only those.
 */
export const inked = (elements: El[], mark: () => number): El[] => {
  const all = new Map(elements.map((e) => [e.id, e])),
    under: El[] = [];
  /** What this element's ink lies on. */
  const paper = (e: El) => {
    const box = e.containerId && all.get(e.containerId);
    if (box && SHAPES.includes(box.type)) return filled(box) ? box : undefined;
    if (filled(e)) return e;
    if (e.type !== "text") return undefined;
    const x = e.x + e.width / 2,
      y = e.y + e.height / 2;
    return under.findLast((b) => x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height);
  };
  return elements.flatMap((e) => {
    if (e.isDeleted) return [];
    const below = paper(e);
    if (filled(e)) under.push(e);
    const strokeColor = below && bright(below) ? DARK : LIGHT;
    if ((e.strokeColor !== DARK && e.strokeColor !== LIGHT) || e.strokeColor === strokeColor) return [];
    return [{ ...e, strokeColor, version: (e.version ?? 1) + 1, versionNonce: mark() }];
  });
};
/** Colours drawn for a white page, moved to ones that read on a dark page: accents stronger, quiet things darker. */
const NIGHT: Record<string, string> = {
  "#ffec99": "#ffd43b",
  "#a5d8ff": "#74b9f5",
  "#b2f2bb": "#7ddb92",
  "#fcc2d7": "#f795b8",
  "#d0bfff": "#b49dfa",
  "#e9ecef": "#39404f",
  "#ced4da": "#232833",
  "#f8f5ff": "#1f1c2e",
  "#f6fdf7": "#18241f",
  "#e5dbff": "#66589c",
  "#ebfbee": "#1f3a2b",
  "#d3f9d8": "#2a5a3d",
  "#8ce99a": "#5cc177",
  "#69db7c": "#8ff0a4",
};
const NIGHTLINE: Record<string, string> = {
  "#868e96": "#a3abba",
  "#adb5bd": "#596275",
  "#ced4da": "#4b5466",
};
/** Move a drawing made for a white page to the dark one. Colours it does not know stay. */
export const recolor = (elements: El[]): El[] =>
  elements.map((e) => ({
    ...e,
    backgroundColor: NIGHT[e.backgroundColor] ?? e.backgroundColor,
    strokeColor: NIGHTLINE[e.strokeColor] ?? e.strokeColor,
  }));
