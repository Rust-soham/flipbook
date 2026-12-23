const F = { folder: "Dune Messiah: a guide" };
const small = { size: "s", color: "muted" };

canvas("Where it sits", F); title("Six books by Frank Herbert");
step("Frank Herbert wrote six Dune novels, over twenty years.");
const years = [["Dune", 1965], ["Dune Messiah", 1969], ["Children of Dune", 1976], ["God Emperor of Dune", 1981], ["Heretics of Dune", 1984], ["Chapterhouse: Dune", 1985]];
const books = years.map(([n], i) => box(n, { wrap: 12, w: 170, h: 100, id: "b" + i, fill: "grey" }));
row(books, { gap: 28 });
together(() => years.forEach(([, y], i) => text(String(y), { below: books[i], gap: 14, id: "y" + i, ...small })));
step("This one is the short, dark answer to the first.");
set(books[1], { fill: "yellow" });
const no = text("Book 1: a hero rises", { below: books[0], gap: 80, align: "start", id: "rise" });
const yes = text("Book 2: so, how did that go?", { right: no, gap: 60, color: "yellow", id: "fall" });

canvas("The big idea", F); title("Be careful who you follow");
step("People are scared, so they look for someone to save them.");
const a = circle("Fear", { w: 170, h: 110, fill: "blue" }), b = circle("A saviour", { right: a, gap: 230, w: 170, h: 110, fill: "yellow" });
arrow(a, b, { label: "we need" });
step("They hand over their power, and stop asking questions.");
const c = circle("Total power", { below: b, gap: 150, w: 210, h: 110, fill: "pink" }); arrow(b, c, { label: "yes to all" });
step("Power that nobody questions does harm, and harm makes more fear.");
const d = circle("Harm", { left: c, gap: 230, w: 170, h: 110, fill: "red" }); arrow(c, d, { label: "unchecked" }); arrow(d, a, { label: "more fear" });
step("The book's question: can even the saviour stop the wheel?");
const q = text("Can the person at the centre get off?", { below: row([d, c], { gap: 230, at: [d.x, d.y] }), gap: 60, color: "yellow", size: "l", id: "question" });
mark(q, "underline");

canvas("Seeing the future", F); title("The trouble with knowing");
step("Most of us see many roads ahead.");
const t = tree(["Today", ["Road A", "good day", "odd day"], ["Road B", "bad day", "great day"], ["Road C", "worse day", "quiet day"]], { dir: "right" });
step("Imagine you could see every one of them, all the way to the end.");
together(() => ["good-day", "odd-day", "bad-day", "great-day", "worse-day", "quiet-day"].forEach(i => set(get(i), { fill: "blue" })));
step("Now you choose the least terrible road, and you can never be surprised again.");
highlight(get("today"), get("road-b"), get("bad-day")); set(get("bad-day"), { fill: "yellow" });
step("Is that a gift, or a cage?");
highlight(); text("A satnav that only offers bad routes, and is always right.", { below: group(...items()), gap: 60, size: "l", color: "yellow", id: "satnav" });

canvas("Faith and government", F); title("When belief gets an office");
step("A belief starts small and personal.");
const p = box("A belief", { fill: "green", w: 180 });
step("Then it gets rules, buildings and an army of clerks.");
const g = column(["Rules", "Temples", "Paperwork"].map(x => box(x, { fill: "blue", w: 180 })), { gap: 24, right: p });
move(g, { right: p, gap: 160 });
move(get("when-belief-gets-an-office"), { dy: -90 });
together(() => ["rules", "temples", "paperwork"].forEach(i => arrow(p, get(i))));
step("Soon the machine protects itself, not the belief.");
const m = box("The machine", { right: g, gap: 160, fill: "pink", w: 200, h: 120, size: "l" });
together(() => ["rules", "temples", "paperwork"].forEach(i => arrow(get(i), m)));
set(p, { opacity: 35 });

canvas("Prophet support desk", F); title("Meanwhile, at the prophet help desk");
step("Hello, you have reached the all-seeing help desk.");
const h1 = box("Hi, I would like to\nstop being worshipped.", { fill: "blue" });
step("We knew you would call.");
const h2 = box("We know.\nYou are number 4 in the queue.\nYou were always number 4.", { fill: "grey", below: h1, gap: 40 }); move(h2, { dx: 260 });
step("Cancelling is not possible at this time.");
const h3 = box("Can I speak to a manager?", { fill: "blue", below: h2, gap: 40 }); move(h3, { dx: -260 });
step("There is a small problem with that.");
const h4 = box("Sir, you are the manager.", { fill: "yellow", size: "l", below: h3, gap: 40 }); move(h4, { dx: 300 });

canvas("Watch the trailers", F); title("The film: Dune: Part Three");
step("The studio's own trailers. Click one to play it.");
const v1 = embed("https://www.youtube.com/watch?v=3_9vCamtuPY", { w: 560, h: 315 }), v2 = embed("https://www.youtube.com/watch?v=NdvqHc56lE0", { w: 560, h: 315, right: v1, gap: 50 });
text("Teaser", { below: v1, gap: 16, ...small }); text("Trailer", { below: v2, gap: 16, ...small });
step("While you watch or read, keep three questions in mind.");
row(["Who gains from the legend?", "Who pays for it?", "Could anyone still say no?"].map((x, i) => box(x, { wrap: 16, w: 330, fill: ["yellow", "pink", "blue"][i] })), { below: group(v1, v2), gap: 90 });
