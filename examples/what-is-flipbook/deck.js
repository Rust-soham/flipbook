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
const person = (x, y, h = 420) => stamp("Simple Characters/Presenting", { at: [x, y], h });
/** A pencil that lies at this place. */
const pencil = (x, y) => box("", { at: [x, y], w: 130, h: 24, fill: "yellow", id: "pencil", tilt: -60 });

/* ---- one page ---- */
slide("One page");
beat(); focus(VIEW);
on("Hi", -0.3); robot("me", 1330, 330, 1.1);
on("Flipbook", -0.5); box("", { at: [470, 60], w: 720, h: 600, id: "page" }); say("Flipbook", 600, 110, 120, { id: "name" });
on("human", -0.6); person(120, 240);
beat(); at(0); remove(get("page"), get("name"));
on("finished", -0.4); card("a finished answer", 560, 80, 560, 150, "violet", { size: 48, id: "done" });
on("off", -0.2); ring([1040, 155], 60, 50);
on("explain", -0.3); card("move the arrow a bit", 480, 300, 520, 90, "panel", { id: "ask1" });
on("words", -0.2); card("no, the other arrow", 480, 420, 520, 90, "panel", { id: "ask2" });
on("Again", -0.2); card("no, back to the left", 480, 540, 520, 90, "panel", { id: "ask3" });
beat(); at(0); clear("me-head", "me-l", "me-r", "me-smile", "me-aerial", "me-lamp", "presenting");
on("one", -0.5); box("", { at: [470, 60], w: 720, h: 600, id: "page" });
on("both", -0.4); ink([[560, 520], [560, 330], [680, 220], [800, 330], [800, 520], [560, 520]], { color: "yellow", straight: true, seconds: 0.6 });
on("pen", -0.1); ink([[1000, 520], [1000, 380]], { color: "violet", seconds: 0.3 }); ring([1000, 310], 90, 85, { color: "violet" });

/* ---- live: recordings of the app ---- */
const AT = [190, 0, 1220];
slide("Live");
beat(); focus(VIEW); at(0); pic("live.gif", ...AT); say("recorded in the app, sped up", 1010, 696, 26, { color: MU });
beat(); on("I"); say("the agent draws ->", -20, 300, 28, { color: "violet", id: "who" });
beat(); at(0); remove(get("who")); on("you"); say("you draw ->", 20, 300, 34, { color: "yellow" });
beat(); on("animation", -0.3);  say("it moves!", 40, 380, 34, { color: RED });

/* ---- the trick ---- */
slide("The trick");
beat(); focus(VIEW);
at(0); box("", { at: [60, 60], w: 640, h: 310, id: "one" }); circle("idea", { at: [130, 170], w: 130, h: 130, fill: "blue", size: 30, id: "a" }); say("one drawing", 70, 382, 40, { color: MU });
on("another", -0.7); box("", { at: [900, 60], w: 640, h: 310, id: "two" }); circle("big idea", { at: [1300, 85], w: 210, h: 210, fill: "yellow", size: 38, id: "b" }); together(() => { say("another", 910, 382, 40, { color: MU }); say("what you see", 70, 500, 40, { color: MU }); circle("idea", { at: [130, 590], w: 130, h: 130, fill: "blue", size: 30, id: "ball" }); });
beat();
on("compares", -0.2); point(get("a"), "around", { seconds: 0.5 }); point(get("b"), "around", { seconds: 0.5 });
on("changed", 0.1); together(() => { set(get("ball"), { text: "big idea", fill: "yellow", w: 210, h: 210, size: 38, seconds: 1.3 }); move(get("ball"), { at: [1300, 500], bend: -130, seconds: 1.3 }); });

/* ---- back and forth ---- */
slide("Back and forth");
beat(); focus(VIEW); at(0); pic("back.gif", ...AT); on("carry"); say("the agent draws ->", -20, 300, 28, { color: "violet", id: "who" });
beat(); at(0); remove(get("who")); on("just", -0.3); say("you fix it ->", 10, 300, 34, { color: "yellow" });
beat(); on("later", -0.2); ring([1185, 612], 85, 62);

/* ---- paper ---- */
slide("Paper");
beat(); focus(VIEW);
at(0); robot("me", 1330, 330, 1.1); person(120, 240);
on("sheet", -0.3); box("", { at: [470, 60], w: 720, h: 600, fill: "#f4f1ea", id: "page" });
on("between", -0.3); pencil(1205, 250);
beat();
on("I", -0.2); ink([[960, 540], [960, 380], [1040, 300], [1120, 380], [1120, 540], [960, 540]], { color: "#7a5cd6", straight: true, seconds: 0.7 });
on("Sometimes", -0.5, 2); move(get("pencil"), { at: [345, 170], bend: -120, seconds: 0.7 });
on("you", 0); ink([[540, 540], [540, 330], [660, 220], [780, 330], [780, 540], [540, 540]], { color: "#c98a00", straight: true, seconds: 0.6 });

/* ---- your turn ---- */
slide("Your turn");
beat(); focus(VIEW);
at(0); say("script.txt", 40, 20, 40, { color: MU });
together(() => LINES.slice(9).forEach((l, i) => say(`${i + 10}.  ${l.say}`, 60, 100 + i * 80, 30, { id: "l" + i, seconds: 1.2, ...(i !== 5 && { color: MU }) })));
on("step", -0.3); swoop([1010, 640], [900, 548], -20); say("you are here", 1025, 620, 40, { color: RED });
beat(); at(0); clear();
on("free", -0.3); say("Flipbook", 80, 60, 130, { id: "name" });
on("open", -0.3); say("github.com/Rust-soham/excalidraw-flipbook", 90, 250, 50, { color: "yellow", id: "url" });
on("rough", -0.6); robot("me", 130, 510, 0.9); say("your turn", 380, 530, 90, { id: "turn" });
on("pick", -0.1); ink([[840, 640], [970, 590], [1100, 650], [1260, 560], [1420, 620], [1560, 500]], { color: "yellow", width: 12, seconds: 0.9 });
