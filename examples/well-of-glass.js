// "The Well of Glass": an original story, drawn by one script. Characters come from the public Excalidraw library.
const F = { folder: "The Well of Glass", replace: true };
const H = 900, GLASS = "#8ff0e4", GOLD = "#ffd43b", CREAM = "#f4ead2", ROSE = "#ff8f7a", DIM = "#9fb3b8";

// ---- original landscape: a sky gradient, a sun and layered dunes. It runs past the picture on every side, and view() crops it ----
const BANDS = 16, L = -900, R = 2500;
const mix = (cs, t) => { const p = t * (cs.length - 1), i = Math.min(cs.length - 2, Math.floor(p)), f = p - i, n = (c, k) => parseInt(c.slice(1 + 2 * k, 3 + 2 * k), 16); return "#" + [0, 1, 2].map((k) => Math.round(n(cs[i], k) * (1 - f) + n(cs[i + 1], k) * f).toString(16).padStart(2, "0")).join(""); };
const shade = (cs, i) => mix(cs, i / (BANDS - 1));
const sky = (cs) => { for (let i = 0; i < BANDS; i++) box("", { id: "sky" + i, at: [L, i ? i * 48 : -700], w: R - L, h: i ? 160 : 800, fill: shade(cs, i), color: shade(cs, i) }); };
const night = (cs, seconds) => { for (let i = 0; i < BANDS; i++) set(get("sky" + i), { fill: shade(cs, i), color: shade(cs, i), seconds }); };
const dense = (pts) => pts.slice(1).flatMap(([x, y], i) => { const [a, b] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / 24)); return Array.from({ length: n }, (_, k) => [a + ((x - a) * (k + 1)) / n, b + ((y - b) * (k + 1)) / n]); });
const dune = (id, y, amp, bend, phase, fill) => {
  const top = [];
  for (let x = L; x <= R; x += 24) top.push([x, y - amp * Math.sin(x / bend + phase) - amp * 0.35 * Math.sin(x / (bend * 0.37) + phase * 2)]);
  return draw([top[0], ...dense([...top, [R, 1700], [L, 1700], top[0]])], { id, fill, color: fill, straight: true, width: 1, seconds: 0.7 });
};
const sun = (x, y, r, fill, id = "sun") => { [2.6, 1.9, 1.4].forEach((k, i) => circle("", { id: id + "-glow" + i, at: [x - r * k, y - r * k], w: 2 * r * k, h: 2 * r * k, fill, color: fill, opacity: [8, 12, 18][i] })); return circle("", { id, at: [x - r, y - r], w: 2 * r, h: 2 * r, fill, color: fill }); };
const setSun = (dy) => ["sun", "sun-glow0", "sun-glow1", "sun-glow2"].forEach((k) => move(get(k), { dy, seconds: 2.6 }));
const NIGHT = ["#050a14", "#0a1c2c", "#113544", "#1c5058"], DAWN = ["#1b2a4a", "#4b3f6b", "#a8606f", "#f0a878"], DAY = ["#123a4a", "#1d5a66", "#2f7f82", "#6fae9c"], DUSK = ["#1a1030", "#40204a", "#7c3350", "#c2604a"];
const view = () => { box("", { id: "view", at: [50, 50], w: 1500, h: 800, opacity: 0 }); focus(get("view")); };
/** A place: a sky, two far dunes, and a floor to stand on at y = FEET. */
const FEET = 690;
const place = (cs, far, mid, floor) => { sky(cs); dune("far", 560, 30, 230, 0.9, far); dune("mid", 620, 22, 300, 2.6, mid); dune("floor", FEET - 14, 5, 260, 1.2, floor); };
const recolour = (cs, far, mid, floor, seconds = 2.4) => { night(cs, seconds); [["far", far], ["mid", mid], ["floor", floor]].forEach(([k, c]) => set(get(k), { fill: c, color: c, seconds })); };
const say = (t, x, y, size, color, id, o = {}) => text(t, { at: [x, y], size, color, id, ...o });
const who = (name, id, x, h, feet = FEET) => stamp(name, { id, at: [x, feet - h], h });
const SF = "Stick figures/", SC = "Simple Characters/", SP = "Stick people/";
/** The glass bowl, and the hum that comes out of it. (x, y) is the middle of its rim. */
const bowl = (id, x, y, r = 46) => { const p = []; for (let i = 0; i <= 24; i++) { const a = (Math.PI * i) / 24; p.push([x + r * Math.cos(a), y + r * 0.85 * Math.sin(a)]); } return draw([p[0], ...dense([...p, p[0]])], { id, fill: GLASS, color: "#d9fffa", straight: true, width: 5, seconds: 0.6 }); };
const hum = (id, x, y, rs = [70, 125, 190], o = [90, 55, 28]) => rs.forEach((r, i) => circle("", { id: id + i, at: [x - r, y - r], w: 2 * r, h: 2 * r, color: GLASS, opacity: o[i] }));
const swell = (id, x, y, rs, o) => rs.forEach((r, i) => { const e = get(id + i); set(e, { w: 2 * r, h: 2 * r, opacity: o[i], seconds: 1.6 }); move(e, { at: [x - r, y - r], seconds: 1.6 }); });
const talk = (t, id, x, y, w, f = GLASS, h = 130, size = 38) => box(t, { id, at: [x, y], w, h, size, fill: f });
/** A small far-away person. */
const tiny = (id, x, y, c, k = 1) => { circle("", { id: id + "h", at: [x - 11 * k, y - 62 * k], w: 22 * k, h: 22 * k, fill: c, color: c }); box("", { id: id + "b", at: [x - 12 * k, y - 38 * k], w: 24 * k, h: 38 * k, fill: c, color: c }); };
/** The library women always smile. This turns the mouth, part n of the drawing, upside down. */
const frown = (id, n) => { const m = get(id + "-" + n), { x, y, w, h } = m; remove(m); draw([[x, y + h + 2], [x + w / 2, y - 2], [x + w, y + h + 2]], { id: id + "-frown", color: "#1f1f1f", width: 8 }); };
/** A goat, facing left. (x, y) is where its front feet stand. */
const goat = (x, y) => { const c = "#f6f1e4", line = (id, p, w = 9) => draw(p, { id, color: c, width: w }); [0, 26, 104, 130].forEach((d, i) => line("goat-leg" + i, [[x + d, y - 52], [x + d, y]])); box("", { id: "goat-body", at: [x - 14, y - 112], w: 164, h: 74, fill: c, color: "#6b5a48" }); line("goat-tail", [[x + 148, y - 96], [x + 170, y - 122]]); circle("", { id: "goat-head", at: [x - 66, y - 158], w: 76, h: 62, fill: c, color: "#6b5a48" }); draw([[x - 22, y - 154], [x - 10, y - 186], [x + 14, y - 192]], { id: "goat-horn", color: "#c99a63", width: 11 }); draw([[x - 40, y - 156], [x - 34, y - 186], [x - 14, y - 200]], { id: "goat-horn2", color: "#c99a63", width: 11 }); draw([[x - 50, y - 98], [x - 46, y - 78]], { id: "goat-beard", color: c, width: 12 }); draw([[x - 46, y - 138], [x - 40, y - 143], [x - 34, y - 138]], { id: "goat-eye", color: "#1f1f1f", width: 6 }); draw([[x - 58, y - 120], [x - 46, y - 111], [x - 30, y - 116]], { id: "goat-smile", color: "#1f1f1f", width: 6 }); };
const CLOTH = ["#e9b872", "#d98a6a", "#8fc0a9", "#c9a7d8", "#e8d8a8", "#7fa9c9"];

// 1
canvas("The Well of Glass", F);
step("This story starts with a sound.");
together(() => { place(NIGHT, "#17434d", "#0f303a", "#0a1f28"); for (let i = 0; i < 60; i++) if ((i * 617) % 1580 > 800) circle("", { id: "s" + i, at: [(i * 617) % 1580, 20 + ((i * 283) % 400)], w: 6, h: 6, fill: "#e6fffb", color: "#e6fffb", opacity: 50 + (i % 5) * 10 }); view(); });
bowl("bowl", 1150, 640, 70); together(() => hum("r", 1150, 640));
step("The Well of Glass", { seconds: 3 });
together(() => swell("r", 1150, 640, [190, 340, 520], [60, 35, 16])); say("The Well\nof Glass", 130, 120, 130, CREAM, "title"); say("a story about listening", 138, 470, 42, GLASS, "sub");

// 2
canvas("Oru", F);
step("The village of Tamsin has one well, and it is drying up.");
together(() => { place(DAY, "#3d7f7c", "#2a5f63", "#173b44"); view(); }); together(() => { box("", { id: "well", at: [1180, 600], w: 190, h: 90, fill: "#5a6f78", color: "#2b3a42" }); box("", { id: "post1", at: [1190, 440], w: 16, h: 160, fill: "#7a5a3c", color: "#7a5a3c" }); box("", { id: "post2", at: [1344, 440], w: 16, h: 160, fill: "#7a5a3c", color: "#7a5a3c" }); box("", { id: "roof", at: [1165, 415], w: 220, h: 34, fill: "#a4643f", color: "#5a3420" }); });
step("Oru is nine. Her grandmother is teaching her an old trick.");
together(() => { who(SF + "Grandma", "gran", 300, 330); who(SF + "Child", "oru", 620, 230); });
step("Put a glass bowl on the ground. If there is water below, it hums.");
bowl("bowl", 850, 646); together(() => hum("r", 850, 646, [60, 90, 125]));
step("Most people hear almost nothing. Oru hears a song.", { seconds: 3 });
together(() => { swell("r", 850, 646, [110, 190, 290], [80, 45, 22]); talk("It's loud!", "a", 560, 290, 270, GLASS, 100, 42); });

// 3: the ground, cut open
const cut = (water) => { sky(DAWN); box("", { id: "earth", at: [L, 330], w: R - L, h: 1300, fill: "#3a2a35", color: "#3a2a35" }); box("", { id: "rock", at: [L, 520], w: R - L, h: 1100, fill: "#2a1e2b", color: "#2a1e2b" }); if (water) draw([[900, water], ...dense([[900, water], [1500, water - 6], [1440, 730], [1180, 750], [960, 725], [900, water]])], { id: "water", fill: "#2fb7c4", color: "#8ff0e4", straight: true, width: 4 }); view(); };
canvas("The first well", F);
step("When the old well dies, she takes the bowl into the desert.");
together(() => cut(640)); together(() => { who(SF + "Child", "oru", 90, 190, 336); bowl("bowl", 250, 302, 36); });
step("One day. Nothing."); together(() => { move(get("oru"), { dx: 260 }); move(get("bowl"), { dx: 260 }); }); say("...", 490, 190, 60, DIM, "n");
step("Two days. Nothing."); together(() => { move(get("oru"), { dx: 260 }); move(get("bowl"), { dx: 260 }); move(get("n"), { dx: 260 }); });
step("On the third morning, the ground sings.", { seconds: 3 }); together(() => { move(get("oru"), { dx: 300 }); move(get("bowl"), { dx: 300 }); remove(get("n")); }); together(() => hum("r", 1070, 302, [70, 130, 200], [90, 60, 30]));
step("They dig where she points."); together(() => ["r0", "r1", "r2"].forEach((k) => remove(get(k)))); box("", { id: "shaft", at: [1180, 332], w: 70, h: 316, fill: "#0d0a12", color: "#0d0a12" });
step("Water.", { seconds: 2.5 }); box("", { id: "col", at: [1186, 420], w: 58, h: 236, fill: "#2fb7c4", color: "#2fb7c4" }); say("WATER!", 1010, 90, 92, GLASS, "yes");

// 4: one sentence travels through a crowd
canvas("One sentence travels", F);
const line5 = ["Stick man", "Girl", "Moustache man", "Guy", "Happy"];
step("Oru says one true thing.");
together(() => { place(DAY, "#3d7f7c", "#2a5f63", "#173b44"); view(); }); who(SF + "Child", "oru", 90, 230); talk("There is water here.", "word", 60, 280, 440);
step("Her neighbour repeats it.");
together(() => line5.forEach((n, i) => who(SF + n, "p" + i, 340 + i * 240, 290))); together(() => { set(get("word"), { text: "She found water." }); move(get("word"), { at: [230, 220], bend: 40 }); });
step("Then the next one."); together(() => { set(get("word"), { text: "She knew it was there." }); move(get("word"), { at: [500, 220], bend: 40 }); });
step("And the next."); together(() => { set(get("word"), { text: "She sees hidden things.", fill: GOLD }); move(get("word"), { at: [770, 220], bend: 40 }); });
step("By evening, it is a different sentence.", { seconds: 3 }); together(() => { set(get("word"), { text: "She sees everything.", fill: ROSE }); move(get("word"), { at: [1060, 220], bend: 40 }); recolour(DUSK, "#6b3550", "#482643", "#251630"); });

// 5
canvas("Dace sells tickets", F);
step("Dace never lies. He just sells tickets.");
together(() => { place(DUSK, "#6b3550", "#482643", "#251630"); view(); }); together(() => { who(SF + "Child", "oru", 160, 230); who(SP + "Stick man with a hat", "dace", 1250, 340); talk("ONE QUESTION\nONE COIN", "sign", 1130, 170, 340, GOLD, 130, 38); });
step("People ask about love."); who(SF + "Girl", "q1", 520, 290); talk("Will I marry?", "ask", 500, 230, 400, CREAM, 110, 42);
step("People ask about goats."); together(() => { goat(830, FEET); remove(get("q1")); who(SF + "Moustache man", "q2", 520, 300); set(get("ask"), { text: "Is my goat happy?" }); });
step("Oru answers honestly. Nobody writes it down."); talk("I only do water.", "ans", 60, 320, 330, GLASS, 110, 38);
step("Dace writes something down.", { seconds: 2.5 }); together(() => { set(get("sign"), { text: "THE GOAT\nIS BLESSED" }); set(get("ans"), { opacity: 30 }); });

// 6: tower up, water down
canvas("The tower", F);
const floorsAt = (n) => box("", { id: "f" + n, at: [1010 + n * 9, 330 - 52 * (n + 1)], w: 250 - n * 18, h: 54, fill: n % 2 ? "#b98a56" : "#c99a63", color: "#6b4a2b" });
const drop = (y, h) => { set(get("lake"), { h, seconds: 1.6 }); move(get("lake"), { at: [620, y], seconds: 1.6 }); };
step("They build a tower over the well.");
together(() => { sky(DAY); box("", { id: "earth", at: [L, 330], w: R - L, h: 1300, fill: "#2c3a40", color: "#2c3a40" }); box("", { id: "lake", at: [620, 430], w: 860, h: 300, fill: "#2fb7c4", color: "#8ff0e4" }); box("", { id: "shaft", at: [1118, 332], w: 36, h: 392, fill: "#0b1216", color: "#0b1216" }); view(); });
floorsAt(0); say("the well", 120, 190, 44, CREAM, "up"); say("the water", 120, 540, 44, GLASS, "down");
step("Every year, the tower grows.", { seconds: 3 }); floorsAt(1); floorsAt(2); together(() => { set(get("up"), { text: "the tower" }); drop(530, 200); });
step("Every year, more people come to drink.", { seconds: 3 }); together(() => { for (let i = 0; i < 9; i++) tiny("t" + i, 480 + i * 56, 332, CLOTH[i % 6]); }); floorsAt(3); drop(620, 110);
step("Everybody looks up. Nobody looks down.", { seconds: 3 }); floorsAt(4); drop(696, 34); set(get("down"), { color: ROSE });

// 7
canvas("The bowl goes quiet", F);
step("Twenty years pass. Oru has not touched the bowl in ten.");
together(() => { place(NIGHT, "#17434d", "#0f303a", "#0a1f28"); for (let i = 0; i < 20; i++) circle("", { id: "s" + i, at: [(i * 617) % 1580, 20 + ((i * 283) % 260)], w: 6, h: 6, fill: "#e6fffb", color: "#e6fffb", opacity: 70 }); view(); }); who(SP + "Stick woman thinking", "oru", 380, 380);
step("One night she puts it down, just to hear the song again."); bowl("bowl", 900, 640, 64); together(() => hum("r", 900, 640, [90, 150, 220], [70, 40, 20]));
step("It is very faint."); together(() => swell("r", 900, 640, [80, 100, 120], [25, 14, 7]));
step("Then it stops.", { seconds: 3 }); together(() => { ["r0", "r1", "r2"].forEach((k) => remove(get(k))); set(get("bowl"), { fill: "#3c5a60", color: "#6d8a90" }); frown("oru", 3); }); say("...", 880, 440, 90, DIM, "n");

// 8
canvas("The truth", F);
step("She tells them, as plainly as she can.");
together(() => { place(DUSK, "#6b3550", "#482643", "#251630"); view(); }); who(SP + "Stick woman standard", "oru", 60, 340); frown("oru", 4); talk("The well is dying.\nWe have to leave.", "t", 60, 160, 440, GLASS, 150, 42);
step("The crowd is delighted."); together(() => line5.slice(0, 4).forEach((n, i) => who(SF + n, "p" + i, 640 + i * 160, 280))); talk("So deep!", "c1", 640, 230, 260, CREAM, 100, 40);
step("They have theories."); talk("The well is...\nour hearts?", "c2", 930, 210, 330, GOLD, 130, 38);
step("Dace has a new price."); together(() => { who(SP + "Stick man with a hat", "dace", 1310, 340); talk("RIDDLES\n2 COINS", "sign", 1290, 190, 240, ROSE, 130, 38); });

// 9
canvas("Two ways out", F);
const card = (t, id, x, f) => box(t, { id, at: [x, 250], w: 660, h: 330, size: 40, fill: f });
step("So she has two ways to save them.");
together(() => { place(NIGHT, "#17434d", "#0f303a", "#0a1f28"); view(); }); say("Two ways out", 110, 90, 84, CREAM, "t");
step("One: be the prophet. Order them to follow."); card("Order them.\n\nThey will all live,\nand never think\nfor themselves again.", "one", 110, GOLD);
step("Two: give the trick away. Then nobody needs a prophet."); card("Teach them.\n\nThey may not listen.\nBut they would know,\nnot just believe.", "two", 830, GLASS);
step("She sleeps badly. In the morning she buys every bowl in the city.", { seconds: 3 }); together(() => { set(get("one"), { opacity: 22 }); recolour(DAWN, "#7a5068", "#573a58", "#2f2340"); }); set(get("t"), { text: "She teaches them" });

// 10
canvas("A thousand bowls", F);
step("She hands them out, and shows people how to kneel.");
together(() => { place(DAWN, "#7a5068", "#573a58", "#2f2340"); view(); });
const spots = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) spots.push([150 + c * 160 + (r % 2) * 60, 600 - r * 105, 1.25 - r * 0.25]);
together(() => spots.forEach(([x, y, k], i) => tiny("m" + i, x, y + 60, CLOTH[(i * 5) % 6], k * 1.35)));
step("A thousand bowls touch the ground."); together(() => spots.forEach(([x, y, k], i) => bowl("b" + i, x + 44 * k, y + 60 - 17 * k, 20 * k)));
step("For the first time, the whole city is quiet.", { seconds: 3 }); say("shhh", 660, 120, 120, CREAM, "sh");
step("And everybody hears it: nothing.", { seconds: 3 }); together(() => { spots.forEach((_, i) => set(get("b" + i), { fill: "#4a5b66", color: "#7d929a", seconds: 1.6 })); set(get("sh"), { text: "oh.", color: ROSE }); });

// 11
canvas("The long walk", F);
step("That night the city empties.");
together(() => { place(NIGHT, "#17434d", "#0f303a", "#0a1f28"); view(); who(SC + "Broken Tower", "tower", 60, 330); set(get("tower-71"), { color: "#1f1f1f" }); });
const walkers = Array.from({ length: 16 }, (_, i) => i);
together(() => walkers.forEach((i) => { tiny("w" + i, 420 + i * 34, 684, CLOTH[i % 6], 0.9); if (i % 3 === 0) circle("", { id: "l" + i, at: [420 + i * 34 + 12, 640], w: 16, h: 16, fill: GOLD, color: GOLD }); }));
const march = (dx) => together(() => walkers.forEach((i) => { ["h", "b"].forEach((k) => move(get("w" + i + k), { dx, seconds: 3 })); if (i % 3 === 0) move(get("l" + i), { dx, seconds: 3 }); }));
step("Nobody leads. Every few steps, somebody stops to listen.", { seconds: 3.5 }); march(260);
step("On the ninth day, a goat farmer's bowl begins to hum.", { seconds: 4 }); march(150); bowl("bowl", 1420, 650, 34); together(() => { hum("r", 1420, 650, [80, 160, 260], [90, 55, 28]); recolour(DAWN, "#7a5068", "#573a58", "#2f2340"); });
step("The goat, for the record, is very happy.", { seconds: 3 }); together(() => { swell("r", 1420, 650, [140, 260, 400], [70, 40, 18]); goat(620, FEET); });

// 12
canvas("The last question", F);
step("Many years later, a child finds an old woman by a well.");
together(() => { place(DAY, "#3d7f7c", "#2a5f63", "#173b44"); view(); }); together(() => { who(SF + "Grandma", "oru", 380, 330); who(SF + "Child", "kid", 760, 220); });
step("The child has heard a story."); talk("Were you\nthe prophet?", "q", 690, 300, 340, CREAM, 130, 42);
step("Oru laughs."); talk("No. I just\nlistened first.", "a", 260, 190, 360, GLASS, 130, 42);
step("Then she hands over the bowl."); together(() => { remove(get("q")); set(get("a"), { text: "Now you try." }); }); bowl("bowl", 1010, 646, 50);
step("And the ground sings.", { seconds: 4 }); together(() => { hum("r", 1010, 646, [130, 250, 400], [90, 55, 28]); recolour(NIGHT, "#17434d", "#0f303a", "#0a1f28", 3); }); say("the end", 1160, 130, 80, CREAM, "end");
step("Drawn for this board. Characters from the Excalidraw library, by Youri Tjang, David Hurt and Peter Hunter (MIT).", { seconds: 3 }); together(() => swell("r", 1010, 646, [200, 380, 600], [50, 28, 12]));
