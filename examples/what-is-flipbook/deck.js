const VIEW = { at: [-45, -5], w: 1690, h: 798 }, MU = "muted", RED = "pen";
const slide = (name) => { canvas(name, { folder: "What is Flipbook?", replace: true }); pointer(); };
const say = (t, x, y, size, o = {}) => text(t, { at: [x, y], size, ...o });
const card = (t, x, y, w, h, fill, o = {}) => box(t, { at: [x, y], w, h, fill, size: 34, ...o });
/** The agent: a head with a face. */
const robot = (id, x, y, k = 1) => together(() => {
  box("", { at: [x, y], w: 190 * k, h: 150 * k, fill: "violet", id: id + "-head" });
  circle("", { at: [x + 42 * k, y + 42 * k], w: 26 * k, h: 30 * k, fill: "#1e1e1e", id: id + "-l" });
  circle("", { at: [x + 122 * k, y + 42 * k], w: 26 * k, h: 30 * k, fill: "#1e1e1e", id: id + "-r" });
  draw([[x + 58 * k, y + 100 * k], [x + 95 * k, y + 116 * k], [x + 132 * k, y + 100 * k]], { width: 5, color: "#1e1e1e", id: id + "-smile" });
  draw([[x + 95 * k, y - 4], [x + 95 * k, y - 38 * k]], { width: 4, id: id + "-aerial" });
  circle("", { at: [x + 82 * k, y - 62 * k], w: 26 * k, h: 26 * k, fill: "yellow", id: id + "-lamp" });
});

/* ---- why ---- */
slide("Why");
beat(); focus(VIEW);
on("Hi", -0.3); say("Hi.", 690, 90, 130, { id: "hi" });
on("coding", -0.4); robot("me", 685, 350, 1.2);
on("everything"); swoop([1130, 230], [950, 340], 40); say("I drew this", 1140, 190, 44, { color: RED, id: "drew" });
beat(); at(0); clear();
on("explain", -0.3); robot("me", 40, 330, 0.8);
on("get", -0.2); {
  const wall = "Certainly! To understand this topic, it helps to first consider several important points. The system has many parts, and each part depends on the others in ways that are easy to miss. In summary, it depends. There are also a number of trade-offs, which are listed below, together with some background and a few notes about the notes. ";
  together(() => { for (let i = 0; i < 3; i++) text(wall, { at: [290 + i * 440, 50], size: 30, wrap: 25, color: MU, id: "wall" + i, seconds: 1 }); });
}
on("wall", -0.1); ink([[330, 80], [1500, 640]], { width: 16, seconds: 0.35 }); ink([[1500, 80], [330, 640]], { width: 16, seconds: 0.35 });
beat(); at(0); clear();
on("whiteboard", -0.5); box("", { at: [500, 60], w: 900, h: 600, id: "board" });
on("someone", -0.3); stamp("Simple Characters/Presenting", { at: [170, 240], h: 420 });
on("draws", -0.2); ink([[620, 540], [760, 430], [880, 480], [1040, 270], [1260, 170]], { color: "yellow" }); ink([[1195, 165], [1262, 168], [1238, 232]], { color: "yellow", straight: true, seconds: 0.2 });
on("talk", -0.1); say("aha!", 1080, 420, 80, { color: "yellow" });
beat(); at(0); clear("board", "presenting");
on("Flipbook", -0.4); say("Flipbook", 690, 100, 130, { id: "name" });
on("you", -0.3); point(get("presenting"), "around", { seconds: 0.4 });
ink([[620, 400], [700, 330], [780, 400], [780, 520], [620, 520], [620, 400]], { color: "yellow", straight: true, id: "house" });
on("agent", -0.3); robot("me", 1430, 330, 0.8);
ink([[960, 520], [960, 420], [1010, 370], [1060, 420], [1060, 520], [960, 520]], { color: "violet", straight: true }); ink([[1170, 520], [1170, 400]], { color: "violet" }); ring([1170, 380], 55, 50, { color: "violet" });

/* ---- the trick ---- */
slide("The trick");
beat(); focus(VIEW);
at(0); box("", { at: [60, 60], w: 640, h: 310, id: "one" });
on("something", -0.4); circle("idea", { at: [130, 170], w: 130, h: 130, fill: "blue", size: 30, id: "a" });
on("step", -0.2); say("step 1", 70, 382, 40, { color: MU, id: "s1" });
beat(); at(0); box("", { at: [900, 60], w: 640, h: 310, id: "two" });
on("step", -0.3); say("step 2", 910, 382, 40, { color: MU, id: "s2" });
on("change", -0.3); circle("big idea", { at: [1300, 85], w: 210, h: 210, fill: "yellow", size: 38, id: "b" });
on("drawing", 0.1); together(() => { say("what you see", 70, 500, 40, { color: MU }); circle("idea", { at: [130, 590], w: 130, h: 130, fill: "blue", size: 30, id: "ball" }); });
beat();
on("compares", -0.2); point(get("a"), "around", { seconds: 0.5 }); point(get("b"), "around", { seconds: 0.5 });
on("changed", 0.1); together(() => { set(get("ball"), { text: "big idea", fill: "yellow", w: 210, h: 210, size: 38, seconds: 1.3 }); move(get("ball"), { at: [1300, 500], bend: -130, seconds: 1.3 }); });

/* ---- together ---- */
slide("Together");
beat(); focus(VIEW);
at(0); const app = pic("app.png", 180, 0, 1300);
on("tools", -0.4); ring(app.p(0.595, 0.131), 285, 42);
on("steps", -0.4); ring(app.p(0.53, 0.89), 520, 85);
beat(); at(0); clear();
on("script", -0.5); box("", { at: [20, 90], w: 720, h: 470, fill: "panel", id: "paper" });
on("box", -0.5); say('const a = box("you")', 60, 150, 42, { id: "c1" }); card("you", 850, 110, 210, 120, "yellow", { id: "a" });
on("circle", -0.5); say('const b = circle("me")', 60, 270, 42, { id: "c2" }); circle("me", { at: [1290, 360], w: 180, h: 180, fill: "violet", size: 34, id: "b" });
on("arrow", -0.5); say("arrow(a, b)", 60, 390, 42, { id: "c3" }); arrow(get("a"), get("b"));
beat();
on("grab", -0.5); point(get("b"), "around", { seconds: 0.5 });
on("made", -0.2); move(get("b"), { at: [1330, 80], bend: 60, seconds: 0.9 });
on("move"); say("and I see that you did", 880, 600, 42, { color: MU });

/* ---- how this was made ---- */
slide("How this was made");
beat(); focus(VIEW);
at(0); say("script.txt", 40, 20, 40, { color: MU, id: "file" });
on("same", -0.2); together(() => LINES.slice(8, 14).forEach((l, i) => say(`${i + 9}.  ${l.say}`, 60, 110 + i * 92, 34, { id: "l" + i, seconds: 1.1, ...(i !== 2 && { color: MU }) })));
on("One", -0.2); point(get("l2"), "under", { seconds: 0.7 });
on("step"); swoop([1190, 405], [1090, 345], -20); say("you are here", 1200, 382, 38, { color: RED });
beat(); at(0); clear();
{
  const me = LINES[line + 1].words, t0 = me[0].start, x = (s) => 40 + ((s - t0) / (me.at(-1).start + 0.5 - t0)) * 1500;
  together(() => {
    for (const [i, m] of me.entries()) {
      const a = x(m.start), z = i < me.length - 1 ? x(me[i + 1].start) : 1540;
      box("", { at: [a + 2, 300], w: z - a - 6, h: 120, fill: "blue", id: "w" + i });
      say(m.w, a + 2, 236, 40, { id: "t" + i });
      say((m.start - t0).toFixed(2) + " s", a + 2, 440, 28, { color: MU, id: "n" + i });
    }
  });
}
beat();
LINES[line].words.forEach((m, i) => { at(m.start); set(get("w" + i), { fill: "yellow", seconds: 0.15 }); });
beat(); at(0); clear();
at(0.05); say('on("circle");\nring([1100, 340], 300, 220);', 40, 270, 40, { color: MU, seconds: 0.6 });
on("circle", -0.05); ring([1100, 340], 300, 220, { width: 14 });
on("circle", 0, 2); say("this one", 980, 305, 64, { color: "yellow" });
beat(); at(0); clear();
on("board", -0.2); box("", { at: [500, 210], w: 400, h: 150, fill: "panel", id: "small" }); say("Excalidraw draws each shape once", 380, 262, 36, { id: "long" });
on("words", -0.4); say("CHECK  Label does not fit its box:\nneeds about 427x72, has 400x100", 400, 470, 40, { color: RED, id: "check" });
beat();
on("So", -0.1); together(() => { set(get("small"), { w: 700, seconds: 0.5 }); set(get("check"), { opacity: 25, seconds: 0.5 }); });
on("it", 0.1); ink([[1130, 290], [1170, 340], [1270, 190]], { color: "green", straight: true, width: 14 });

/* ---- your turn ---- */
slide("Your turn");
beat(); focus(VIEW);
on("explain", -0.5); say("a transformer", 30, 60, 48, { color: "yellow" }); box("", { at: [20, 140], w: 770, h: 440, id: "f1" }); pic("transformer.png", 45, 165, 720);
on("how", -0.3, 2); say("your own code", 830, 60, 48, { color: "yellow" }); box("", { at: [820, 140], w: 770, h: 440, id: "f2" }); pic("code.png", 845, 240, 720);
beat(); at(0); clear();
on("Play", -0.2); card("Play", 180, 270, 420, 160, "violet", { size: 76, id: "play" });
on("save", -0.2); card("Export video", 720, 270, 640, 160, "panel", { size: 76, id: "export" });
on("this"); swoop([1130, 610], [1050, 445], 40); say("this one", 1150, 580, 48, { color: RED });
beat(); at(0); clear();
on("free", -0.3); say("Flipbook", 80, 60, 130, { id: "name" }); 
on("open", -0.3); say("github.com/Rust-soham/excalidraw-flipbook", 90, 250, 50, { color: "yellow", id: "url" });
on("you", -0.6); robot("me", 130, 510, 0.9); say("your turn", 380, 530, 90, { id: "turn" });
on("something", -0.1); ink([[840, 640], [970, 590], [1100, 650], [1260, 560], [1420, 620], [1560, 500]], { color: "yellow", width: 12, seconds: 0.9 });
