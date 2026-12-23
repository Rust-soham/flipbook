const F = { folder: "Dune Messiah: a visual essay", replace: true };
const W = 1600, H = 900, C = "https://upload.wikimedia.org/wikipedia/commons/";
const SAND = "#ffd9a0", EMBER = "#ff9f5a", BLOOD = "#ff6b5e", DIM = "#b8a08c";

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
const dunes = (a, b, c) => { dune("far", 620, 34, 210, 0.4, a); dune("mid", 710, 46, 260, 2.1, b); dune("near", 810, 40, 330, 4.2, c); };
const view = () => { box("", { id: "view", at: [50, 50], w: 1500, h: 800, opacity: 0 }); focus(get("view")); };
const SC = "Simple Characters/"; // from the public Excalidraw library, by Peter Hunter
const say = (t, x, y, size, color, id, o = {}) => text(t, { at: [x, y], size, color, id, ...o });

// 1
canvas("Title", F);
step("Evening on a desert planet.");
together(() => { sky(["#120c22", "#2a1533", "#5a2140", "#a8443c", "#e8874f"]); sun(1130, 400, 105, "#ffd08a"); dunes("#8a3b29", "#5a2521", "#2a1216"); for (let i = 0; i < 26; i++) circle("", { id: "g" + i, at: [-300 + ((i * 331) % 1500), 520 + ((i * 97) % 330)], w: 5 + (i % 4), h: 5 + (i % 4), fill: SAND, color: SAND, opacity: 60 }); view(); });
step("A book that puts its own hero on trial.", { seconds: 3.5 });
together(() => { for (let i = 0; i < 26; i++) move(get("g" + i), { dx: 420 + (i % 5) * 60, dy: -40 - (i % 7) * 22, bend: 40, seconds: 3 }); });
say("DUNE MESSIAH", 110, 120, 128, SAND, "big"); say("a book that argues with its own hero", 118, 300, 42, "#ffb27a", "sub");
step("Not the story. The ideas underneath it.", { seconds: 3 });
together(() => { setSun(270); night(["#07060f", "#120d24", "#241636", "#3f1c3e", "#5e2a42"], 2.6); [["far", "#4a2230"], ["mid", "#2e1523"], ["near", "#150a12"]].forEach(([k, c]) => set(get(k), { fill: c, color: c, seconds: 2.6 })); for (let i = 0; i < 26; i++) move(get("g" + i), { dx: 500 + (i % 5) * 80, dy: 30 - (i % 7) * 18, bend: -50, seconds: 2.8 }); });
set(get("sub"), { text: "a visual essay" });

// 2
canvas("The man who warned us", F);
step("Frank Herbert gave readers a hero. Then he spent a whole book asking if that was wise.");
embed(C + "8/8e/Frank_Herbert_1984_%28square%29.jpg", { at: [0, 0], w: 620, h: 620 });
say("Frank Herbert", 700, 20, 72, SAND, "name"); say("Dune, 1965", 704, 150, 34, DIM, "y1"); say("Dune Messiah, 1969", 704, 205, 34, EMBER, "y2");
step("The warning, in our own words.");
say("Heroes are dangerous,\nbecause we stop\nchecking their work.", 704, 330, 56, "white", "warn"); mark(get("warn"), "underline", { color: BLOOD, width: 8 });

// 3
canvas("The bill", F);
step("One dot is one billion people.");
say("What a legend costs", 0, -130, 60, SAND, "t");
const dot = circle("", { id: "d0", at: [0, 0], w: 60, h: 60, fill: EMBER, color: EMBER }); say("= 1,000,000,000", 90, 12, 34, "white", "key");
step("This is everyone alive on Earth today: about eight.");
together(() => { for (let i = 1; i < 8; i++) circle("", { id: "d" + i, at: [i * 78, 0], w: 60, h: 60, fill: EMBER, color: EMBER }); move(get("key"), { at: [660, 12] }); });
set(get("key"), { text: "everyone on Earth, now" });
step("And this is the death toll the book puts on its hero: sixty-one.", { seconds: 4 });
remove(get("key")); together(() => { for (let i = 0; i < 61; i++) { const x = (i % 16) * 78, y = Math.floor(i / 16) * 78; if (i < 8) set(get("d" + i), { fill: BLOOD, color: BLOOD }); else circle("", { id: "d" + i, at: [x, y], w: 60, h: 60, fill: BLOOD, color: BLOOD }); } });
step("The book asks who should answer for a number like that.");
say("61 billion", 0, 350, 96, BLOOD, "n"); say("Is meaning well\nan excuse?", 560, 362, 38, "white", "w");

// 4
canvas("Storms do not take orders", F);
step("This is a real sandstorm, seen from space.");
embed(C + "3/37/NOAA-20_Watches_Sandstorm_Blow_Over_Canary_Islands_%28NESDIS_2020-02-24_2020-02-24_CanaryIslandDustStorm%29.gif", { at: [0, 0], w: 1400, h: 688 });
say("Storms do not take orders", 0, -120, 72, SAND, "t");
step("A mass movement is like that: a small push starts it.");
row(["A push", "A crowd", "A storm"].map((x, i) => box(x, { id: "p" + i, size: 44, w: 420, h: 110, fill: ["#7ddb92", "#ffd43b", "#ff9f5a"][i] })), { at: [0, 730], gap: 70 });
step("Nobody can steer it, not even the one who started it.");
say("Easy to start. Impossible to steer.", 0, 870, 60, EMBER, "offer");

// 5
canvas("Seeing is a cage", F);
const starAt = (i) => [(i * 617) % 1560 + 10, (i * 283) % 330 + 12];
const stars = Array.from({ length: 26 }, (_, i) => i).filter((i) => starAt(i)[0] > 860 || starAt(i)[1] > 180); // none behind the title
step("Night. Nothing to do but look ahead.");
together(() => { sky(["#060916", "#0d1530", "#18284f", "#2b4478"]); for (const i of stars) circle("", { id: "s" + i, at: starAt(i), w: 7, h: 7, fill: "white", color: "white" }); dunes("#26345c", "#1a2546", "#0f1730"); stamp(SC + "Look", { id: "seer", at: [70, 400], h: 330 }); view(); });
step("Imagine seeing the whole future. It sounds like freedom.");
const roads = [-300, -190, -80, 80, 190, 300]; together(() => roads.forEach((d, i) => draw([[330, 500], [600, 540 + d * 0.3], [1000, 560 + d * 0.8], [1450, 560 + d]], { id: "r" + i, color: ["#74b9f5", "#7ddb92", "#ffd43b", "#f795b8", "#b49dfa", "#ff9f5a"][i], width: 14 })));
say("every road ahead", 110, 80, 84, "white", "t");
step("But each choice closes roads, and knowing them does not open any.");
together(() => [0, 1, 3, 4, 5].forEach((i) => set(get("r" + i), { opacity: 14 }))); set(get("t"), { text: "one road left" });
step("If you already know every step, are you still choosing?", { seconds: 3 });
together(() => { night(["#030305", "#08080c"], 2.4); for (const i of stars) set(get("s" + i), { opacity: 0 }); set(get("far"), { fill: "#0b0c12", color: "#0b0c12" }); set(get("mid"), { fill: "#08090d", color: "#08090d" }); set(get("near"), { fill: "#050508", color: "#050508" }); });
set(get("t"), { text: "still choosing?", color: "yellow" });

// 6
canvas("Dinner with an oracle", F);
const bubble = (t, id, x, f) => box(t, { id, at: [x, 40], w: 600, h: 170, size: 46, fill: f });
step("The practical side of knowing everything.");
say("Dinner with an oracle", 0, -110, 76, SAND, "t"); together(() => { stamp(SC + "Wave", { id: "guest", at: [130, 270], h: 500 }); stamp(SC + "Wizard", { id: "oracle", at: [900, 250], h: 520 }); });
step("A fair question."); bubble("You see the future?\nWhat's for dinner?", "q", 0, "#74b9f5");
step("A long silence.", { seconds: 2 }); together(() => { remove(get("guest")); stamp(SC + "Not Sure", { id: "guest2", at: [130, 270], h: 500 }); }); bubble("...", "ans", 760, "#ff9f5a");
step("There are no surprises left."); set(get("ans"), { text: "Lentils. Every road\nleads to lentils." });
step("Omniscience is overrated."); together(() => { remove(get("guest2")); stamp(SC + "Annoyed", { id: "guest3", at: [130, 270], h: 500 }); }); set(get("q"), { text: "I'll eat out." });
step("The oracle saw that coming too.", { seconds: 2.5 }); together(() => { remove(get("guest3")); remove(get("q")); set(get("ans"), { text: "I know." }); });
canvas("Reader support group", F);
step("Me, before chapter one.");
say("How it feels to read this book", 0, -130, 76, SAND, "t");
stamp(SC + "Superhero", { id: "fan", at: [80, 40], h: 520 }); say("what a hero!", 130, 590, 52, "green", "b");
step("Me, after the last page.");
stamp(SC + "Moody", { id: "sad", at: [820, 0], h: 560 }); say("oh no.", 930, 590, 52, BLOOD, "a");
step("Mars, before and after its own bad week.");
together(() => { ["fan", "sad", "b", "a"].forEach((k) => remove(get(k))); embed(C + "7/76/Mars_Before_and_After_Dust_Storm_-_PIA22487.gif", { at: [0, 0], w: 1160, h: 653 }); });
say("same energy", 0, 680, 52, EMBER, "same");
canvas("A chart of hope", F);
step("Strictly scientific.");
say("Hope for a happy ending, by page", 0, -110, 64, SAND, "t");
together(() => { draw([[0, 0], [0, 520]], { id: "axis-y", color: "white", width: 5 }); draw([[0, 520], [1200, 520]], { id: "axis-x", color: "white", width: 5 }); say("page 1", 10, 540, 36, DIM, "p1"); say("last page", 1050, 540, 36, DIM, "p2"); });
step("It starts well.");
draw([[10, 40], [150, 60], [300, 170]], { id: "l1", color: "green", width: 10 }); say("a hero! what could go wrong", 330, 50, 40, "green", "n1");
step("It does not stay well.");
draw([[300, 170], [420, 340], [600, 420], [700, 330], [780, 440], [1000, 495], [1180, 505]], { id: "l2", color: BLOOD, width: 10 }); say("somebody smiled once", 600, 255, 40, "yellow", "n2"); say("this is fine", 1240, 540, 40, BLOOD, "n3"); together(() => { stamp(SC + "Blank Face", { id: "calm", at: [1240, 250], h: 270 }); stamp(SC + "Fire", { id: "fire", at: [1470, 330], h: 190 }); });

// 7
canvas("Can a legend retire", F);
step("Can someone who is worshipped ever just stop?");
together(() => { sky(["#2b1533", "#5b2440", "#a34a3f", "#f0a05c"]); sun(800, 540, 140, "#ffe6b0"); dunes("#a9512f", "#74331f", "#3a1814"); view(); });
say("Can a legend retire?", 110, 80, 92, SAND, "t");
const card = (a, b, i, f) => box(a + "\n\n" + b, { id: "c" + i, at: [70 + i * 500, 250], w: 460, h: 250, size: 33, fill: f, color: "#1e1e1e" });
step("Stepping down could be a sacrifice."); card("A sacrifice", "Give up power so others\ncan be free of you.", 0, "#ffd43b");
step("It could be an escape."); card("An escape", "Leave the mess\nto somebody else.", 1, "#7ddb92");
step("Or it could be the best publicity of all."); card("One last show", "Vanish, and become\nan even bigger legend.", 2, "#f795b8");
step("All three can be true at once, and the legend wins either way.", { seconds: 3 });
together(() => { setSun(330); night(["#0d0817", "#241331", "#4d2140", "#7d3a41"], 2.6); [["far", "#5a2a26"], ["mid", "#38181a"], ["near", "#1a0b0e"]].forEach(([k, c]) => set(get(k), { fill: c, color: c, seconds: 2.6 })); }); set(get("t"), { text: "And the legend wins." }); stamp(SC + "Wave", { id: "bye", at: [1180, 540], h: 270 });

// 8
canvas("Trailers and credits", F);
step("The studio's teaser and trailer. Click to play.");
say("The film, from the studio", 0, -120, 72, SAND, "t");
const v1 = embed("https://www.youtube.com/watch?v=3_9vCamtuPY", { at: [0, 0], w: 640, h: 360 }), v2 = embed("https://www.youtube.com/watch?v=NdvqHc56lE0", { at: [690, 0], w: 640, h: 360 });
step("Pictures: Frank Herbert 1984, public domain. Storm films: NOAA and NASA, public domain.");
say("Photo of Frank Herbert (1984): public domain, Wikimedia Commons\nSandstorm: NOAA satellites. Mars dust storm: NASA. Both public domain.\nCharacters: Simple Characters by Peter Hunter, Excalidraw library (MIT).\nLandscapes and jokes: made for this board.", 0, 410, 28, DIM, "credits");
