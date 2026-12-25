// "How transformers work" as a folder of canvases. Adds it to the running board and leaves everything else alone:
//   node examples/transformer.mjs            (FLIPBOOK_URL to use another port)
import { recolor } from "../src/domain/colour.ts";
import { agentChanges, uid } from "../src/domain/shapes.ts";
const URL_ = process.env.FLIPBOOK_URL || `http://127.0.0.1:${process.env.PORT || 3220}`;
const BLUE = "#a5d8ff", GREEN = "#b2f2bb", YEL = "#ffec99", PINK = "#fcc2d7", VIO = "#d0bfff", GREY = "#e9ecef", MUTE = "#868e96", NONE = "transparent";
const folder = { id: uid(), name: "How transformers work" }, scenes = [], steps = [];
let st, clock, busy, together = false, n = 0; // times are written in seconds, then stored as fractions of the step
const nid = (p) => `${p}${++n}`;
const when = (id, dur, at = clock) => { st.when[id] = [at, dur]; busy = Math.max(busy, at + dur); if (!together) clock = at + dur * 0.7; };
const close = () => { if (!st) return; const dur = Math.max(0.6, busy); st.dur = Math.round(dur * 1000); st.timing = Object.fromEntries(Object.entries(st.when).map(([k, [at, d]]) => [k, { at: at / dur, dur: d / dur }])); delete st.when; st.elements = st.elements.filter((e) => !e.isDeleted); };
const scene = (name) => { close(); st = null; scenes.push({ id: uid(), name, folder: folder.id }); };
const step = (name) => { const from = st; close(); st = { id: uid(), scene: scenes.at(-1).id, name, order: "sequence", bends: {}, elements: from ? structuredClone(from.elements) : [], when: {} }; steps.push(st); clock = 0; busy = 0; };
const edit = (o) => { for (const e of agentChanges(st, o)) { const i = st.elements.findIndex((x) => x.id === e.id); if (i < 0) st.elements.push(e); else st.elements[i] = e; } };
const par = (f) => { together = true; f(); together = false; clock = Math.max(clock, busy - 0.15); };
const wait = (s) => (clock += s);
const box = (id, text, x, y, width, height, fill = NONE, fontSize = 20, o = {}) => { id ||= nid("box"); edit({ create: [{ id, type: "rectangle", text, x, y, width, height, fill, fontSize, ...o }] }); when(id, 0.5); return id; };
const text = (t, x, y, fontSize = 20, o = {}) => {
  const { center, ...style } = o, id = nid("text"); edit({ create: [{ id, type: "text", text: t, x, y, fontSize, ...style }] });
  if (center) { const e = st.elements.find((k) => k.id === id); e.x -= e.width / 2; e.textAlign = "center"; }
  when(id, Math.min(1.1, 0.25 + t.length * 0.017)); return id;
};
const arrow = (from, to, o = {}) => { const id = `${from}-${to}`; edit({ create: [{ id, type: "arrow", from, to, ...o }] }); when(id, 0.4); return id; };
const path = (points, o = {}) => { const { type = "arrow", dur = 0.6, ...s } = o, id = nid(type); edit({ create: [{ id, type, points, ...s }] }); when(id, dur); return id; };
const change = (id, o, dur = 0.6, bend) => { edit({ update: [{ id, ...o }] }); if (bend) st.bends[id] = bend; when(id, dur); };
const leave = (...ids) => { edit({ remove: ids }); for (const id of ids) when(id, 0.35); };
const title = (t, x, y) => text(t, x, y, 30);

/* 0 */
scene("Intro");
step("This is the design behind GPT-style models.");
text("How Transformers Work", 0, -210, 64, { center: true });
step("Text goes in, and one next token comes out.");
box("in", '"The cat sat on the"', -490, -50, 280, 90, NONE, 24); box("model", "Transformer", -130, -60, 260, 110, VIO, 30); arrow("in", "model"); wait(0.3);
box("out", '"mat"', 210, -50, 280, 90, YEL, 24); arrow("model", "out");
step("It adds that token to the text, and goes again.");
leave("model-out"); change("out", { x: -420, y: 95, width: 140, height: 64 }, 1.4, { x: 0, y: 110 }); path([[-350, 88], [-350, 48]], { dur: 0.3 }); text("One token at a time, until the answer is finished.", 60, 110, 24, { center: true, color: MUTE });

/* 1 */
scene("1. Whole model");
const stage = [["text", '"The cat sat\non the"', NONE], ["ids", "Token IDs", GREY], ["embed", "Embedding", BLUE], ["block", "Transformer\nblock × N", VIO], ["norm", "Final norm", GREY], ["head", "Linear +\nsoftmax", YEL], ["next", '"mat"', NONE]];
const under = ["plain text", "464 3797 3332\n319 262", "each ID becomes\na list of numbers", "the heart of\nthe model", "tidy the\nnumbers", "score every token\nin the vocabulary", "pick a likely one"];
const cue = ["Start with plain text.", "Split the text into tokens and look up their ID numbers.", "Each ID becomes a vector: a list of numbers that carries meaning.", "The heart of the model: one block design, stacked N times.", "Tidy the numbers up.", "Then score every token in the vocabulary.", 'Pick a likely one: "mat".'];
let last;
stage.forEach(([id, t, c], i) => {
  step(cue[i]); if (!i) title("1. Whole model", 0, -190);
  if (id === "block") { par(() => [2, 1].forEach((k) => box(`stack${k}`, "", i * 230 + k * 10, -k * 10, 180, 100, "#e5dbff"))); }
  box(id, t, i * 230, 0, 180, 100, c, 22); if (i) arrow(stage[i - 1][0], id); last = text(under[i], i * 230 + 90, 118, 18, { center: true, color: MUTE });
});
step("Add it to the text and run again. That loop is generation.");
leave("head-next", last); change("next", { x: 20, y: 215, width: 140, height: 60, fill: YEL }, 1.8, { x: 0, y: 190 }); path([[90, 208], [90, 172]], { dur: 0.3 }); text("add it and repeat", 180, 232, 22);

/* 2 */
scene("2. Inside one block");
step("Now open up one of those blocks."); title("2. Inside one block", 0, -250); box("block", "Transformer block", 480, 0, 260, 120, VIO, 24);
step("It is a short pipeline with two jobs.");
change("block", { x: 0, y: -170, width: 1290, height: 380, fill: "#f8f5ff", text: "" }, 0.9); wait(0.2);
box("vec", "token\nvectors", 30, 0, 110, 100, NONE, 20);
step("First job: self-attention. Tokens share information.");
box("n1", "Norm", 190, 15, 100, 70, GREY); arrow("vec", "n1"); box("attn", "Self-attention\ntokens share info", 340, 0, 190, 100, GREEN); arrow("n1", "attn");
step("The skip path adds the input back, so attention only learns a change.");
box("add1", "+", 580, 25, 50, 50, NONE, 24); arrow("attn", "add1"); path([[165, 45], [165, -90], [605, -90], [605, 18]], { dur: 0.9 }); text("skip", 385, -122, 20, { center: true });
step("Second job: an MLP. Each token is processed on its own.");
box("n2", "Norm", 710, 15, 100, 70, GREY); arrow("add1", "n2"); box("mlp", "MLP\neach token\nthinks alone", 860, 0, 180, 100, PINK); arrow("n2", "mlp");
step("Another skip, and on to the next block.");
box("add2", "+", 1090, 25, 50, 50, NONE, 24); arrow("mlp", "add2"); path([[670, 45], [670, -90], [1115, -90], [1115, 18]], { dur: 0.9 }); text("skip", 892, -122, 20, { center: true });
path([[1148, 50], [1330, 50]]); text("next\nblock", 1350, 25, 20);
text("The same vectors flow straight through. Each job only adds something to them.", 645, 140, 22, { center: true, color: MUTE });

/* 3 */
scene("3. Inside self-attention");
step("Now look inside self-attention."); title("3. Inside self-attention", 0, -110); box("attn", "Self-attention", 480, 180, 260, 110, GREEN, 24);
step("Every token vector goes in.");
change("attn", { x: 0, y: -40, width: 1270, height: 530, fill: "#f6fdf7", text: "" }, 0.9); box("vec", "token\nvectors", 30, 170, 120, 100);
step("Query: what am I looking for?"); box("q", "Query\nwhat am I\nlooking for?", 230, 0, 180, 100, BLUE); arrow("vec", "q");
step("Key: what do I contain?"); box("k", "Key\nwhat do I\ncontain?", 230, 170, 180, 100, YEL); arrow("vec", "k");
step("Value: what do I pass on if you pick me?"); box("v", "Value\nwhat do I\npass on?", 230, 340, 180, 100, PINK); arrow("vec", "v");
step("Compare every Query with every Key to get scores."); box("score", "scores\nQ · Kᵀ / √d", 500, 85, 180, 100, GREEN); par(() => { arrow("q", "score"); arrow("k", "score"); });
step("Hide the future tokens, so the model cannot peek ahead."); box("mask", "causal mask\nhide the future", 760, 85, 190, 100, GREY); arrow("score", "mask");
step("Softmax turns scores into weights that add up to 1."); box("soft", "softmax\neach row\nsums to 1", 1030, 85, 200, 100, GREEN); arrow("mask", "soft");
step("Use those weights to mix the Values."); box("mix", "output =\nweights × Values", 1030, 340, 200, 100, VIO); par(() => { arrow("soft", "mix"); arrow("v", "mix"); });
step("Do all of that several times in parallel. Those are the heads.");
par(() => [1, 2, 3].forEach((i) => { box(`headcard${i}`, `Head ${i}`, 60 + (i - 1) * 270, 520, 220, 60, [BLUE, GREEN, PINK][i - 1]); st.when[`headcard${i}`][0] += i * 0.15; })); wait(0.3);
box("join", "joined and projected", 960, 520, 270, 60, VIO); arrow("headcard3", "join");

/* 4 */
scene("4. Who looks at whom");
{
  const W = ["The", "cat", "sat", "down"], V = [[1], [0.3, 0.7], [0.1, 0.6, 0.3], [0.1, 0.3, 0.4, 0.2]], C = ["#ebfbee", "#d3f9d8", "#b2f2bb", "#8ce99a", "#69db7c"], S = 90;
  const say = ['Rows ask, columns get read. "The" can only read itself.', '"cat" reads "The" and itself.', '"sat" mostly looks at "cat": who sat?', "Every row adds up to 1, and the future stays hidden."];
  W.forEach((w, i) => {
    step(say[i]);
    if (!i) { title("4. Who looks at whom", 0, -110); par(() => W.forEach((t, j) => { text(t, 100 + j * S + S / 2, -36, 20, { center: true }); text(t, 20, i + 33 + j * S, 20); })); }
    W.forEach((_, j) => { const v = V[i][j]; box(`c${i}${j}`, v == null ? "" : v.toFixed(1), 100 + j * S, i * S, S, S, v == null ? "#ced4da" : C[Math.min(4, Math.floor(v * 5))], 22); wait(-0.15); });
    if (!i) text("Row: the token asking\nColumn: the token being read\nDark grey: the future, masked out\n\n(The weights are made up.)", 540, 60, 22, { color: MUTE });
  });
  step('Those weights decide how much of each Value ends up in "sat".');
  par(() => { [0, 1, 3].forEach((i) => W.forEach((_, j) => change(`c${i}${j}`, { opacity: 25 }, 0.5))); });
  box("mixsat", 'new "sat" = 0.1 × The\n+ 0.6 × cat + 0.3 × sat', 540, 260, 330, 90, VIO, 22); path([[468, 225], [532, 285]]);
}

/* 5 */
scene("5. Why Q, K and V?");
step("Why three vectors? First, try using just one."); title("5. Why Query, Key and Value, not one vector?", 0, -90);
const pair = (p, dx, h, a, b, c) => { text(h, dx, 0, 24); par(() => { box(`${p}sat`, "sat", dx, 65, 120, 80, GREY, 22); box(`${p}cat`, "cat", dx + 330, 65, 120, 80, GREY, 22); }); path([[dx + 128, 88], [dx + 322, 88]]); text(a, dx + 225, 56, 20, { center: true }); path([[dx + 322, 122], [dx + 128, 122]]); text(b, dx + 225, 130, 20, { center: true }); text(c, dx, 168, 20); };
pair("one", 0, "One shared vector", "0.8", "0.8", 'The score is the same both ways,\nso "sat" cannot need "cat" more\nthan "cat" needs "sat".');
step("Split it into Query and Key, and each direction gets its own score.");
pair("two", 600, "Separate Query and Key", "0.9", "0.1", '"sat" asks: who did it? "cat" answers.\n"cat" asks something else, so it\nbarely looks at "sat".');
step("Think of a library. The Query is what you search for."); text("Like using a library:", 0, 280, 24); box("libq", "Query\nwhat you search for", 0, 325, 290, 90, BLUE, 22);
step("The Key is the label on the spine. Compare them to get a weight."); box("libk", "Key\nthe label on the spine", 380, 325, 290, 90, YEL, 22); arrow("libq", "libk"); text("they match, so\nthe weight is high", 335, 428, 20, { center: true });
step("The Value is the text inside: what you actually take away."); box("libv", "Value\nthe text inside the book", 760, 325, 290, 90, PINK, 22); arrow("libk", "libv"); text("the weight decides how\nmuch Value you take", 715, 428, 20, { center: true });

/* 6 */
scene("6. KV cache");
{
  const T = ["The", "cat", "sat", "on", "the", "mat"], cx = (j) => j * 150;
  const guess = (j) => { const id = `t${j}`; box(id, T[j], 1130, 190, 130, 80, NONE, 24); arrow("lm", id); };
  step("Watch the cache while the model writes."); title("6. KV cache, one token at a time", 0, -130);
  par(() => { box("key1", "", 0, -65, 28, 28, YEL); text("computed now", 40, -63, 20); box("key2", "", 210, -65, 28, 28, BLUE); text("read from cache", 250, -63, 20); text("each cell holds one token's Key and Value", 470, -63, 20, { color: MUTE }); });
  par(() => { for (let j = 0; j < 6; j++) box(`slot${j}`, "", cx(j), 0, 130, 80, NONE, 20, { dashed: true, color: "#ced4da" }); });
  step('The prompt fills the first two cells, and the model predicts "sat".');
  par(() => { box("t0", T[0], cx(0), 0, 130, 80, YEL, 24); box("t1", T[1], cx(1), 0, 130, 80, YEL, 24); }); box("lm", "Transformer", 780, 175, 230, 110, VIO, 26); path([[280, 90], [280, 230], [770, 230]], { dur: 0.7 }); guess(2);
  const say = ['"sat" joins the cache. The old cells are read, not redone.', "Again: one new token, everything else comes from the cache.", "The cache keeps growing, one cell per token."];
  [2, 3, 4].forEach((j) => { step(say[j - 2]); leave(`lm-t${j}`); par(() => { for (let k = 0; k < j; k++) if (k === j - 1 || j === 2) change(`t${k}`, { fill: BLUE }, 0.4); change(`t${j}`, { x: cx(j), y: 0, fill: YEL }, 1, { x: 40, y: -70 }); }); wait(0.2); guess(j + 1); });
  step("So every step processes one token instead of the whole text.");
  par(() => { box("bad", "Without a cache: redo every token, every step", 0, 340, 600, 70, PINK, 22); box("good", "With a cache: process one new token per step", 660, 340, 600, 70, GREEN, 22); });
  step("The price is memory: one more cell per token, in every layer."); text("Old Keys and Values never change, so they are safe to keep. The cost is memory that grows with the text.", 630, 435, 22, { center: true, color: MUTE });
}

/* 7 */
scene("7. Many heads");
{
  const W = ["The", "cat", "sat", "because", "it"], H = [["Head 1", 'who is "it"?', 1, BLUE, 'One head can link "it" back to "cat".'], ["Head 2", "what happened?", 2, GREEN, "Another looks for the action."], ["Head 3", "what came just before?", 3, PINK, "Another just reads the previous word."]];
  H.forEach(([h, q, t, c, say], i) => {
    step(say); if (!i) title("7. What do many heads add?", 0, -120); const y = i * 130; text(h, 0, y, 24); text(q, 0, y + 34, 20, { color: MUTE });
    par(() => W.forEach((w, j) => box(`h${i}${j}`, w, 290 + j * 165, y, 140, 60, j === 4 ? YEL : NONE, 22)));
    const a = 290 + 4 * 165 + 70, b = 290 + t * 165 + 70; path([[a, y - 6], [a, y - 34], [b, y - 34], [b, y - 6]], { dur: 0.8 }); change(`h${i}${t}`, { fill: c }, 0.4);
  });
  step("One head must blend everything. Many heads keep separate answers.");
  par(() => { box("onehead", "One head: a single set of weights\nmust blend all three into one average", 0, 390, 510, 90, GREY, 22); box("manyheads", "Many heads: each keeps its own answer,\nthen a final layer combines them", 580, 390, 510, 90, VIO, 22); });
  step("It is usually the same total width, just split up."); text("For example, 512 numbers = 8 heads × 64 each. Real heads are rarely this tidy.", 545, 505, 22, { center: true, color: MUTE });
}

/* 8 */
scene("8. Sliding window");
{
  const L = ["After layer 3", "After layer 2", "After layer 1", "Input tokens"], lo = [8, 6, 4, 2], C = [VIO, BLUE, GREEN, YEL], x = (j) => 170 + j * 105, y = (i) => i * 110;
  step("Now each token may only read itself and the two before it."); title("8. Sliding window: how far can it see?", 0, -90);
  par(() => L.forEach((l, i) => { text(l, 0, y(i) + 15, 20); for (let j = 0; j < 9; j++) box(`w${i}-${j}`, String(j + 1), x(j), y(i), 85, 54, NONE, 20, { color: j < lo[i] ? "#adb5bd" : "#1e1e1e" }); }));
  change("w0-8", { fill: C[0] }, 0.4);
  ["One layer down, token 9 reads tokens 7, 8 and 9.", "But token 7 had already read token 5.", "And token 5 had read token 3. So token 9 reaches token 3."].forEach((say, i) => {
    step(say); par(() => { for (let j = lo[i]; j < 9; j++) for (let d = 0; d < 3; d++) path([[x(j) + 42, y(i) + 58], [x(j - d) + 42, y(i + 1) - 4]], { type: "line", color: MUTE, strokeWidth: 1 }); });
    par(() => { for (let j = lo[i + 1]; j < 9; j++) change(`w${i + 1}-${j}`, { fill: C[i + 1] }, 0.4); });
  });
  step("Reach grows with depth."); box("reach", "reach = layers × (window − 1)      here: 3 × 2 = 6 tokens back", 100, 415, 900, 60, YEL, 22);
  step("The trade: the cache stays a fixed size, but distant detail can fade."); text("Far information arrives second-hand, passed along by the tokens in between.", 550, 495, 22, { center: true, color: MUTE });
}

/* 9 */
scene("9. Serving it");
{
  step("Three ideas that make all this cheaper to run."); title("9. Making it cheaper to run", 0, -90);
  const row = (i, id, name, what, why, c) => { box(id, name, 0, i * 130, 280, 90, c, 24); box(`${id}2`, what, 370, i * 130, 400, 90, NONE, 20); arrow(id, `${id}2`); text(why, 800, i * 130 + 20, 20, { color: MUTE }); };
  row(0, "kv", "KV cache", "store past Keys and Values", "a new token only\ncomputes its own", YEL);
  step("A sliding window stops the cache from growing."); row(1, "sw", "Sliding window", "read only the last W tokens", "the cache has a\nfixed maximum size", GREEN);
  step("Mixture of experts: many MLPs, but each token uses only a few."); row(2, "moe", "Mixture of experts", "swap the MLP for many,\nsend each token to a few", "a bigger model without\nrunning all of it", PINK);
}
close(); steps.forEach((s) => { s.elements = recolor(s.elements); }); // the palette above is written for paper; this is its dark version
const r = await fetch(`${URL_}/api/scene/insert`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ folders: [folder], scenes, steps }) });
const j = await r.json(); if (!r.ok) throw new Error(j.error);
console.log(`Added ${scenes.length} canvases, ${steps.length} steps, ${(JSON.stringify(steps).length / 1e6).toFixed(1)} MB.`);
