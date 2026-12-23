// Put in front of every deck.js by flip.mjs, together with LINES (each line's words and seconds) and FILES (media/ uploads).
let line = -1;
const bare = (s) => s.toLowerCase().replace(/[^a-z0-9$]/g, "");
/** Start the step for the next line of script.txt. Its drawings are squeezed to end before the line after it. */
const beat = () => { line++; if (!LINES[line]) throw new Error("There are more beat() calls than lines in script.txt"); step(LINES[line].say, { within: LINES[line].room }); old = new Set(items().flatMap((i) => i.ids)); went = new Set(); };
/** One thing gets one animation per line, so warn when a second one would be lost. */
let old = new Set(), went = new Set();
const lost = (it, what) => console.log(`CHECK line ${line + 1}: "${it.id}" ${what}`);
const move = (it, ...o) => { if (it.ids?.some((id) => !old.has(id))) lost(it, "is made and moved in the same line, so nobody sees it move. Make it a line earlier."); else if (went.has(it.id)) lost(it, "moves twice in one line; only the last place is shown. Split the line."); went.add(it.id); return globalThis.move(it, ...o); };
const set = (it, ...o) => { if (it.ids?.some((id) => !old.has(id))) lost(it, "is made and changed in the same line, so nobody sees it change. Make it a line earlier."); return globalThis.set(it, ...o); };
/** What follows is drawn when this word of the line is said. off: seconds earlier (-) or later; nth: which time it is said. */
const on = (word, off = 0, nth = 1) => {
  const hits = LINES[line].words.filter((x) => bare(x.w) === bare(word));
  if (!hits[nth - 1]) throw new Error(`"${word}" is not said (${nth}x) in: ${LINES[line].say}`);
  at(Math.max(0, hits[nth - 1].start + off));
};
/** A file from media/. p(u, v) is the board position of a point in it, 0 to 1 each way, so marks land on it even when tilted. */
const pic = (file, x, y, w, tilt = 0) => {
  if (!FILES[file]) throw new Error(`media/${file} does not exist`);
  const it = picture(FILES[file], { at: [x, y], w, tilt }), a = (tilt * Math.PI) / 180;
  return { it, id: it.id, w, h: it.h, p: (u, v) => { const dx = (u - 0.5) * w, dy = (v - 0.5) * it.h; return [x + w / 2 + dx * Math.cos(a) - dy * Math.sin(a), y + it.h / 2 + dx * Math.sin(a) + dy * Math.cos(a)]; } };
};
/** Red marker: a line, a hand-drawn ring, and an arrow. */
const ink = (pts, o = {}) => draw(pts, { color: "pen", width: 9, seconds: 0.4, ...o });
const ring = ([x, y], rx, ry, o = {}) => ink(Array.from({ length: 19 }, (_, i) => { const a = -2.5 + (i / 18) * 6.9, r = 0.98 + i * 0.006; return [x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r]; }), { seconds: 0.55, ...o });
const swoop = (a, b, bend = 40, o = {}) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(dx, dy) || 1, m = [(a[0] + b[0]) / 2 - (dy / L) * bend, (a[1] + b[1]) / 2 + (dx / L) * bend], g = Math.atan2(b[1] - m[1], b[0] - m[0]), tip = (t) => [b[0] - Math.cos(g + t) * 34, b[1] - Math.sin(g + t) * 34];
  ink([a, m, b], o); ink([tip(0.55), b, tip(-0.55)], { straight: true, ...o, seconds: 0.18 });
};
/** Empty the slide, except for these ids. */
const clear = (...ids) => { const keep = new Set(ids.flatMap((id) => get(id).ids)); remove(...items().filter((i) => !i.ids.some((id) => keep.has(id)))); };
