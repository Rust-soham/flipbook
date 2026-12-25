// How Flipbook is built, drawn with Flipbook. Adds a folder to the running board, to play or to edit:
//   node docs/architecture/draw.mjs            (PORT to use another port)
// The pictures beside this file are the last step of each canvas. They are also Excalidraw files: open one at excalidraw.com.

/** This function's source is sent to the board as a script, so it only uses the drawing language (src/server/guide.ts). */
const drawing = () => {
  const start = (name, heading, say) => {
    canvas(name, { folder: "How Flipbook is built", replace: true });
    pointer();
    step(say);
    text(heading, { at: [0, 0], size: 44 });
  };
  const part = (label, x, y, w, h, fill, o = {}) => box(label, { at: [x, y], w, h, fill, size: 24, ...o });
  const note = (words, x, y, o = {}) => text(words, { at: [x, y], size: 21, color: "muted", ...o });

  start("1. The parts", "The parts", "You draw in a browser tab. The server holds the board.");
  const page = part("Page\nReact + Excalidraw", 0, 170, 300, 130, "blue"),
    server = part("Server\nholds the board", 640, 170, 300, 130, "yellow");
  arrow(page, server, { label: "edits, live events", both: true });
  note("src/page", 0, 125);
  note("src/server", 640, 125);
  step("An agent uses tools. They end up at the same server.");
  const mcp = part("MCP tools\nmcp.ts", 1280, 170, 260, 130, "violet"),
    agent = part("Your agent", 1300, 480, 220, 90, "violet");
  arrow(agent, mcp, { label: "run_code, look…" });
  arrow(mcp, server, { label: "requests" });
  step("Everything is kept in files next to the app.");
  const files = part("boards/\nmain.json, media", 480, 500, 260, 110, "grey");
  arrow(server, files, { label: "saves" });
  step("Scripts run in a locked process, and web links are fetched with care.");
  const box_ = part("Sandbox\nno files, no network", 840, 500, 290, 110, "pink"),
    web = part("The web\nvia fetch-safe.ts", 730, -80, 260, 90, "grey");
  arrow(server, box_, { label: "runs a script", both: true });
  arrow(server, web, { label: "links, GIFs" });

  start("2. Who may use whom", "Who may use whom", "At the bottom: what a board is, and what may happen to it.");
  const domain = part("domain\nthe board and its rules. No server, no browser, no files", 0, 560, 1300, 120, "green");
  step("Above it: what the page, the server and the agent tools say to each other.");
  const wire = part("wire\nevery request and live message, as types", 350, 350, 600, 110, "yellow");
  arrow(wire, domain);
  step("On top: the two programs. They never import each other.");
  const top = [
    part("page\nshows and edits the board", 0, 130, 420, 120, "blue"),
    part("server\nkeeps the board, serves agents", 880, 130, 420, 120, "violet"),
  ];
  for (const t of top) arrow(t, wire);
  for (const x of [150, 1150]) {
    draw([[x, 262], [x, 548]], { straight: true, width: 2, color: "muted" });
    draw([[x - 12, 526], [x, 548], [x + 12, 526]], { straight: true, width: 2, color: "muted" });
  }
  note("arrows point at what is imported", 465, 175);

  start("3. A change to the board", "A change to the board", "Someone asks for a change. That is a command.");
  const command = part("Command\n“move this”", 0, 220, 230, 120, "blue");
  step("decide() knows the rules. It answers with events: what then happened.");
  const decide = part("decide()\nthe rules", 340, 220, 230, 120, "yellow"),
    events = part("Events\n“it moved”", 680, 220, 230, 120, "blue");
  arrow(command, decide);
  arrow(decide, events);
  step("Or it refuses, and nothing changes.");
  arrow(decide, part("Problem\nsays why not", 340, 450, 230, 100, "pink"), { label: "or" });
  step("evolve() applies the events and gives the next board.");
  const evolve = part("evolve()\nnever refuses", 1020, 220, 230, 120, "yellow"),
    next = part("Next board", 1360, 220, 210, 120, "green");
  arrow(events, evolve);
  arrow(evolve, next);
  arrow(next, part("store.ts\nwrites the file", 1350, 450, 230, 100, "grey"));
  step("The same events also tell open pages what is new, and how to undo it.");
  const news = part("news.ts\ntells open pages", 610, 450, 230, 100, "grey"),
    past = part("history.ts\nhow to go back", 890, 450, 230, 100, "grey");
  arrow(events, news);
  arrow(events, past);
  note("The page runs the same decide() and evolve(), so your edits show before the server answers.", 0, 620);

  start("4. When an agent draws", "When an agent draws", "The agent sends one script for the whole drawing.");
  const code = part("1. run_code\nmcp.ts", 0, 150, 280, 110, "violet"),
    route = part("2. agent/run\nroutes.ts", 420, 150, 280, 110, "yellow"),
    script = part("3. The script runs\nsandbox.ts, script.ts", 840, 150, 330, 110, "pink");
  arrow(code, route);
  arrow(route, script);
  step("If it needs pictures or library drawings, the server gets them and runs it again.");
  const supply = part("Fetch what it lacks\nmedia.ts, library.ts", 1340, 150, 330, 110, "grey");
  arrow(script, supply, { label: "needs more", both: true });
  step("Its list of changes becomes one command: all of it happens, or nothing.");
  const rules = part("4. decide, evolve\nall or nothing", 850, 420, 310, 110, "green");
  arrow(script, rules, { label: "changes" });
  step("Your page plays the new steps, and you can undo them in one go.");
  const play = part("5. Your page plays it\nsession.ts, Player.tsx", 1340, 420, 330, 110, "blue");
  arrow(rules, play, { label: "events" });
  step("The agent hears what looks wrong, and fixes it.");
  const look = part("6. check()\noverlaps, bad fits", 0, 420, 280, 110, "yellow");
  arrow(rules, look);
  arrow(look, code, { label: "problems" });

  start("5. From drawings to motion", "From drawings to motion", "Nobody writes an animation. Two drawings are compared.");
  const two = column([box("Step before", { w: 210, h: 80, size: 24, fill: "blue" }), box("This step", { w: 210, h: 80, size: 24, fill: "blue" })], { gap: 30, at: [0, 160] }),
    plan = part("schedule()\nwhat changes, and when\nanim.ts", 330, 180, 320, 150, "yellow");
  arrow(get("step-before"), plan);
  arrow(get("this-step"), plan);
  step("For each moment, poses() says where everything is.");
  const pose = part("poses()\nwhere it all is at time t\npose.ts", 770, 180, 320, 150, "yellow");
  arrow(plan, pose);
  step("paint() turns that into shapes on screen, together with the hand.");
  const paint = part("paint()\nshapes, words, pictures\npainter.ts", 1210, 180, 320, 150, "yellow");
  arrow(pose, paint);
  arrow(part("pointer.ts\nwhere the hand is", 1240, -40, 260, 100, "pink"), paint);
  arrow(part("shapes.ts\nkeeps Excalidraw's shapes", 700, 440, 340, 100, "green"), paint);
  step("On the graphics card when you watch, on an ordinary canvas for videos and pictures.");
  const card = part("webgpu.ts\nplaying", 1170, 460, 190, 100, "blue"),
    flat = part("canvas2d.ts\nMP4, pictures", 1400, 460, 210, 100, "blue");
  arrow(paint, card);
  arrow(paint, flat);
  note("Playing falls back to canvas2d.ts without a graphics card.", 1050, 590);
};


const reply = await fetch(`${process.env.FLIPBOOK_URL || `http://127.0.0.1:${process.env.PORT || 3220}`}/api/agent/run`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ code: `(${drawing})()`, note: "drew how Flipbook is built" }),
});
const result = await reply.json();
if (!reply.ok) throw new Error(result.error);
console.log(`Drew ${result.steps.length} steps. Press "Play folder" to watch.`);
for (const p of result.problems) console.log("CHECK", p);
