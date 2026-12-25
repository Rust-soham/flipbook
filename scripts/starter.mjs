// Draws the board that new users see first, and writes it to src/server/starter.json. Only needed to change that board.
// Run it against a board that may be thrown away:
//   BOARD=/tmp/starter/main.json PORT=3999 pnpm start      and then      PORT=3999 node scripts/starter.mjs
import fs from "node:fs";

/** This function's source is sent to the board as a script, so it only uses the drawing language (src/server/guide.ts). */
const drawing = () => {
  canvas("Start here");
  step("Press Play to see what the next steps change.");
  text("Draw. Change it. Press Play.", { at: [0, 0], size: 40, id: "heading" });
  const you = circle("you", { at: [0, 130], w: 170, h: 170, fill: "yellow", size: 28 });
  const agent = circle("agent", { at: [390, 130], w: 170, h: 170, fill: "violet", size: 28 });
  step("Move something, and it glides there.");
  together(() => {
    move(you, { dx: 70, bend: 60 });
    move(agent, { dx: -70, bend: 60 });
  });
  step("Add something, and it draws itself.");
  const board = box("one board", { at: [180, 390], w: 200, h: 76, fill: "blue", size: 24 });
  arrow(you, board);
  arrow(agent, board);
  step("Your turn: press New step, then change anything.");
  set(board, { text: "your idea", fill: "green" });

  canvas("Connect your agent");
  step("This gives your agent the drawing tools.");
  text("Connect your agent", { at: [0, 0], size: 40, id: "heading" });
  text("Claude Code, in the Flipbook folder", { at: [0, 90], size: 20, color: "muted" });
  text('claude mcp add --scope user flipbook -- node "$PWD/mcp.mjs"', {
    at: [0, 122],
    size: 24,
    id: "claude-command",
  });
  text("Codex, in the Flipbook folder", { at: [0, 190], size: 20, color: "muted" });
  text('codex mcp add flipbook -- node "$PWD/mcp.mjs"', { at: [0, 222], size: 24, id: "codex-command" });
  text("Cursor and others: see the README", { at: [0, 290], size: 20, color: "muted", id: "others" });
  step("Ask for a drawing, and watch it appear here.");
  text("Ask it something like", { at: [0, 380], size: 20, color: "muted", id: "ask" });
  box("Explain on Flipbook, step by step, what happens when I open a web page.", {
    at: [0, 415],
    w: 620,
    h: 110,
    fill: "yellow",
    size: 24,
    wrap: 44,
    id: "prompt",
  });
};

const at = process.env.FLIPBOOK_URL || `http://127.0.0.1:${process.env.PORT || 3220}`;
const post = async (path, body) => {
  const r = await fetch(`${at}/api/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer = await r.json();
  if (!r.ok) throw new Error(answer.error);
  return answer;
};
const { problems, steps } = await post("agent/run", { code: `(${drawing})()`, note: "drew the first board" });
for (const p of problems) console.log("CHECK", p);
const board = await (await fetch(`${at}/api/board`)).json(),
  mine = new Set(steps.map((s) => s.id)),
  scenes = new Set(board.steps.filter((s) => mine.has(s.id)).map((s) => s.scene));
fs.writeFileSync(
  new URL("../src/server/starter.json", import.meta.url),
  `${JSON.stringify({
    ...board,
    folders: [],
    takes: {},
    scenes: board.scenes.filter((s) => scenes.has(s.id)).map((s) => ({ ...s, folder: null })),
    steps: board.steps.filter((s) => mine.has(s.id)),
  })}\n`,
);
console.log(`Wrote ${scenes.size} canvases, ${steps.length} steps.`);
