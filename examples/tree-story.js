canvas("One word, one tree", { folder: "The tree", replace: true })
const WOOD = "#86705f", at0 = {}, hubs = {}, F = {}
const ctext = (t, cx, cy, o = {}) => { const i = text(t, { ...o, at: [0, 0] }); return move(i, { x: cx - i.w / 2, y: cy - i.h / 2 }) }
const cbox = (t, cx, cy, w, h, o = {}) => box(t, { w, h, at: [cx - w / 2, cy - h / 2], ...o })
const stagger = (list, gap, f) => list.map((x, i) => { let r; together(() => { r = f(x, i) }); return r })
const limb = (pts, width, seconds, o = {}) => draw(pts, { width, seconds, color: WOOD, ...o })
// a panel is a leaf of the tree: its twig grows first, while the camera follows it
const leaf = (id, name, cx, cy, color, pts) => {
  const X = cx - 520, Y = cy - 300
  limb([...pts, [cx, cy + 300]], 18, 1.5, { color, id: id + "-twig" })
  together(() => {
    F[id] = box("", { id, at: [X, Y], w: 1040, h: 600, fill: "panel", color })
    text(name, { id: id + "-name", size: 46, color, at: [X + 40, Y + 28] })
  })
  return (dx, dy) => [X + dx, Y + dy]
}

step("You type a few words and press Enter.")
const root = cbox("The cat sat on the", 0, 0, 720, 130, { id: "root", size: 60 })
const enter = box("Enter", { id: "enter", size: 40, fill: "yellow", right: root, gap: 50, h: 100 })
focus(root, enter)

step("What happens next grows like a tree. It has four big branches.")
limb([[0, -138], [-22, -350], [18, -640], [0, -920]], 80, 1.3, { id: "trunk" })
together(() => {
  limb([[0, -860], [-900, -1150], [-2100, -1130], [-3300, -1450]], 50, 1.7, { id: "limb-read" })
  limb([[0, -900], [-260, -1300], [-900, -1550], [-1200, -2050]], 50, 1.7, { id: "limb-think" })
  limb([[0, -900], [260, -1300], [900, -1550], [1200, -2050]], 50, 1.7, { id: "limb-choose" })
  limb([[0, -860], [900, -1150], [2100, -1130], [3300, -1450]], 50, 1.7, { id: "limb-fast" })
})
stagger([["Read", -3300, -1450, "blue"], ["Think", -1200, -2050, "violet"], ["Choose", 1200, -2050, "pink"], ["Be fast", 3300, -1450, "green"]], 0, ([n, x, y, fill]) => (hubs[n] = cbox(n, x, y, n.length * 80 + 170, 230, { size: 130, fill, id: "hub-" + n.toLowerCase().replace(" ", "-") })))
focus(root, ...Object.values(hubs))

/* ---------------- Read */
const words = ["The", "cat", "sat", "on", "the"]
step("First it has to read. It chops your words into pieces, called tokens.")
let P = leaf("tokens", "Chop it up", -4350, -2600, "blue", [[-3380, -1560], [-3500, -1950], [-4200, -2050]])
let tok; together(() => { tok = words.map((w, i) => box(w, { id: "tok-" + i, size: 40, w: 150, h: 100, at: P(145 + i * 150, 230) })) })
focus(F.tokens)
step("Each piece is swapped for its number in a fixed list.")
together(() => tok.forEach((t, i) => move(t, { dx: (i - 2) * 32 })))
together(() => tok.forEach((t) => set(t, { fill: "blue" })))
stagger([464, 3797, 3332, 319, 262], 0, (n, i) => { const c = tok[i]; ctext(String(n), c.x + 75, c.y + 165, { id: "num-" + i, size: 36, color: "blue" }) })

step("Then each number becomes a place on a map of meaning.")
P = leaf("map", "Give it meaning", -3150, -2600, "blue", [[-3220, -1560], [-3080, -1850], [-3150, -2100]])
const dot = (w, x, y, fill) => { const [a, b] = P(x, y); circle("", { id: "dot-" + w, at: [a - 14, b - 14], w: 28, h: 28, fill }); text(w, { id: "word-" + w, size: 34, at: [a + 26, b - 21] }) }
stagger([["cat", 200, 250, "yellow"], ["kitten", 270, 340, "blue"], ["dog", 160, 430, "blue"], ["mat", 740, 440, "pink"], ["rug", 820, 350, "pink"], ["Monday", 700, 170, "grey"]], 0, (d) => dot(...d))
const [ax, ay] = P(0, 0)
draw(Array.from({ length: 15 }, (_, i) => { const a = -2.2 + (i / 14) * 6.7; return [ax + 270 + Math.cos(a) * (190 + i), ay + 342 + Math.sin(a) * (155 + i)] }), { id: "near", color: "yellow", width: 6, seconds: 1 })
text("close together\n= close in meaning", { id: "near-note", size: 28, color: "muted", at: P(450, 500) })
focus(F.map)

step("Word order matters too, so every piece also gets its place in line.")
P = leaf("order", "Keep the order", -3750, -3550, "blue", [[-3300, -1570], [-3480, -2050], [-3750, -2350], [-3750, -2900]])
const line3 = (ws, y, k) => stagger(ws, 0, (w, i) => { const [a, b] = P(270 + i * 250, y); cbox(w, a, b, 200, 90, { id: `ord-${k}-${i}`, size: 36, fill: w === "dog" ? "pink" : w === "cat" ? "yellow" : undefined }); ctext(String(i + 1), a, b - 66, { id: `pos-${k}-${i}`, size: 30, color: "blue" }) })
line3(["dog", "chased", "cat"], 215, "a"); line3(["cat", "chased", "dog"], 405, "b")
ctext("same words, different story", ...P(520, 525), { id: "ord-note", size: 32, color: "muted" })
focus(F.order)

step("That was only the reading. The next branch does the thinking.")
const readAll = ["tokens", "map", "order"].map((k) => F[k])
const ring = mark(hubs.Think, "circle", { width: 16, seconds: 1.4 })
focus(root, ...readAll, hubs.Read, hubs.Think)

/* ---------------- Think */
step("Every word looks back at the words before it.")
remove(ring)
P = leaf("attention", "Look around", -1750, -3200, "violet", [[-1280, -2160], [-1350, -2500], [-1720, -2600]])
let aw; together(() => { aw = words.map((w, i) => cbox(w, ...P(150 + i * 185, 420), 150, 90, { id: "att-" + i, size: 38, fill: i === 4 ? "yellow" : undefined })) })
const share = [6, 58, 21, 15]
;[3, 2, 1, 0].forEach((i) => { const a = aw[4], b = aw[i], x1 = a.x + 75 - (3 - i) * 14, x2 = b.x + 75, up = 70 + (4 - i) * 42; draw([[x1, a.y - 10], [x1 + (x2 - x1) * 0.2, a.y - up * 0.8], [(x1 + x2) / 2, a.y - up], [x1 + (x2 - x1) * 0.8, a.y - up * 0.8], [x2, a.y - 12]], { id: "gaze-" + i, color: "violet", width: 3 + share[i] / 4, seconds: 0.8 }) })
focus(F.attention)
step("\"cat\" gets the most attention, so most of its meaning flows across.")
together(() => { set(aw[1], { fill: "violet" }); set("gaze-1", { color: "yellow" }) })
stagger(share, 0, (n, i) => ctext(n + "%", aw[i].x + 75, aw[i].y + 125, { id: "share-" + i, size: i === 1 ? 42 : 30, color: i === 1 ? "yellow" : "muted" }))

step("How? One word asks a question. The others each hold up a card.")
P = leaf("qkv", "Ask, match, take", -2350, -4250, "violet", [[-1800, -3500], [-1900, -3720], [-2300, -3780]])
const ask = cbox("the", ...P(170, 260), 190, 100, { id: "ask", size: 40, fill: "yellow" })
ctext("who is this\nabout?", ...P(170, 365), { id: "ask-note", size: 30, color: "yellow" })
const cards = [["cat", "an animal"], ["sat", "an action"], ["on", "a place"]].map(([w, k], i) => { let c; together(() => { c = cbox(k, ...P(590, 185 + i * 135), 230, 90, { id: "key-" + i, size: 32 }); cbox(w, ...P(880, 185 + i * 135), 150, 90, { id: "val-" + i, size: 36, fill: "violet" }) }); return c })
together(() => cards.forEach((c, i) => line(ask, c, { id: "match-" + i, dashed: true, color: "muted" })))
focus(F.qkv)
step("The best match hands over the most.")
set(cards[0], { fill: "yellow" })
together(() => { set("match-0", { color: "yellow", dashed: false }); [1, 2].forEach((i) => { set("match-" + i, { opacity: 30 }); set(cards[i], { opacity: 40 }); set("val-" + i, { opacity: 40 }) }) })
const [vx, vy] = P(95, 440); move("val-0", { x: vx, y: vy, bend: -110, seconds: 1.3 })

step("It does this many times at once, looking for something else each time.")
P = leaf("heads", "Many looks at once", -1150, -4250, "violet", [[-1700, -3500], [-1600, -3720], [-1200, -3780]])
;[["who?", 1], ["did what?", 2], ["where?", 3]].forEach(([q, hit], r) => together(() => { text(q, { id: "head-" + r, size: 36, color: "violet", at: P(60, 172 + r * 135) }); words.slice(0, 4).forEach((w, i) => cbox(w, ...P(400 + i * 165, 195 + r * 135), 140, 84, { id: `h-${r}-${i}`, size: 34, fill: i === hit ? "yellow" : undefined })) }))
focus(F.heads)

step("Then each word thinks alone, using what the model learned in training.")
P = leaf("mlp", "Think it over", -550, -3200, "violet", [[-1120, -2160], [-1050, -2480], [-600, -2600]])
const col = (n, x, gap, k) => Array.from({ length: n }, (_, i) => { const [a, b] = P(x, 345 + (i - (n - 1) / 2) * gap); return circle("", { id: `n-${k}-${i}`, at: [a - 20, b - 20], w: 40, h: 40, fill: k === 1 ? "violet" : "yellow" }) })
let L1, L2, L3; together(() => { L1 = col(3, 300, 95, 0) }); together(() => { L2 = col(6, 520, 68, 1) }); together(() => { L3 = col(3, 740, 95, 2) })
together(() => L1.forEach((a, i) => L2.forEach((b, j) => line(a, b, { id: `w-${i}-${j}`, color: "#6d6390" }))))
together(() => L2.forEach((a, i) => L3.forEach((b, j) => line(a, b, { id: `v-${i}-${j}`, color: "#6d6390" }))))
together(() => { ctext("word in", ...P(150, 345), { id: "mlp-in", size: 34 }); ctext("richer\nword out", ...P(895, 345), { id: "mlp-out", size: 34, color: "yellow" }) })
focus(F.mlp)

step("Look around, think it over, and repeat that dozens of times.")
const tx = hubs.Think
draw(Array.from({ length: 14 }, (_, i) => { const a = 0.5 + (i / 13) * 5.6; return [tx.x + tx.w / 2 + Math.cos(a) * 420, tx.y + tx.h / 2 + Math.sin(a) * 215] }), { id: "loop", color: "yellow", width: 16, seconds: 1.6 })
text("again and again", { id: "loop-note", size: 100, color: "yellow", at: [-2420, -2110] })
focus(tx, ...["attention", "qkv", "heads", "mlp"].map((k) => F[k]))

/* ---------------- Choose */
step("Now it has to choose. It gives every word it knows a score.")
P = leaf("scores", "Score every word", 650, -3200, "pink", [[1120, -2160], [1050, -2480], [700, -2600]])
const picks = [["mat", 52], ["floor", 21], ["sofa", 14], ["roof", 9], ["moon", 4]]
picks.forEach(([w, n], i) => together(() => { const [a, b] = P(60, 135 + i * 88); text(w, { id: "s-" + w, size: 38, at: [a, b + 10] }); box("", { id: "bar-" + w, at: [a + 160, b], w: n * 12, h: 64, fill: i ? "pink" : "yellow" }); text(n + "%", { id: "p-" + w, size: 34, color: "muted", at: [a + 180 + n * 12, b + 12] }) }))
focus(F.scores)

step("Then it picks at random, but likely words get more room.")
P = leaf("pick", "Pick one", 1850, -3200, "pink", [[1290, -2160], [1360, -2500], [1800, -2600]])
let sx = 60; const slices = picks.map(([w, n], i) => { let s; together(() => { s = box(n > 5 ? w : "", { id: "slice-" + w, at: P(sx, 250), w: n * 9.2, h: 110, size: n > 12 ? 38 : 26, fill: ["pink", "#d987a4", "#b8748e", "#946077", "grey"][i] }) }); sx += n * 9.2; return s })
const ptr = diamond("", { id: "pointer", w: 46, h: 60, at: P(950, 175), fill: "white" })
focus(F.pick)
step("This time it lands on \"mat\".")
move(ptr, { x: P(270, 0)[0], seconds: 1.8 })
set(slices[0], { fill: "yellow" })
const word = box("mat", { id: "new-word", at: P(203, 420), w: 180, h: 110, size: 48, fill: "yellow" })

step("There is a dial for this, called temperature. Low means play it safe.")
P = leaf("heat", "Turn the dial", 1250, -4250, "pink", [[1800, -3500], [1700, -3720], [1300, -3780]])
const cool = [330, 110, 65, 35, 14], hot = [185, 150, 125, 105, 80], base = P(0, 500)[1]
const bars = stagger(cool, 0, (h, i) => { const [a] = P(330 + i * 135, 0), w = picks[i][0]; ctext(w, a + 50, base + 34, { id: "t-" + w, size: 32, color: "muted" }); return box("", { id: "heat-" + w, at: [a, base - h], w: 100, h, fill: "blue" }) })
const mode = text("low", { id: "mode", size: 60, color: "blue", at: P(90, 280) })
focus(F.heat)
step("Turn it up, and the unlikely words get a real chance.")
together(() => { set(mode, { text: "high", color: "orange" }); bars.forEach((b, i) => { set(b, { h: hot[i], fill: "orange", seconds: 1.3 }); move(b, { y: base - hot[i], seconds: 1.3 }) }) })

/* ---------------- Be fast */
step("All that work for one word. So the last branch is about speed.")
const ring2 = mark(hubs["Be fast"], "circle", { width: 16, seconds: 1.4 })
focus(...Object.values(hubs), root, ...Object.values(F))
step("It keeps its notes on the old words, so only the new word needs work.")
remove(ring2)
P = leaf("cache", "Keep the notes", 3150, -2600, "green", [[3220, -1560], [3080, -1850], [3150, -2100]])
const cw = stagger(words, 0, (w, i) => { const c = cbox(w, ...P(120 + i * 160, 230), 135, 90, { id: "c-" + i, size: 36, fill: i < 4 ? undefined : "yellow" }); if (i < 4) cbox("note", ...P(120 + i * 160, 380), 125, 74, { id: "note-" + i, size: 28, fill: "green" }); return c })
const busy1 = ctext("work", ...P(760, 380), { id: "work", size: 34, color: "yellow" })
ctext("saved, never redone", ...P(360, 500), { id: "saved", size: 34, color: "green" })
focus(F.cache)
step("When the next word arrives, the notes are already there.")
together(() => { set(cw[4], { fill: "none" }); cbox("note", ...P(760, 380), 125, 74, { id: "note-4", size: 28, fill: "green" }); move(busy1, { dx: 160 }) })
cbox("mat", ...P(920, 230), 135, 90, { id: "c-5", size: 36, fill: "yellow" })

step("One chip serves many people at once, like seats on a bus.")
P = leaf("batch", "Share the ride", 4350, -2600, "green", [[3380, -1560], [3500, -1950], [4200, -2050]])
box("", { id: "bus", at: P(300, 130), w: 440, h: 420, dashed: true, color: "green" })
const seat = (n, x, y, fill) => cbox(n, ...P(x, y), 300, 90, { id: "rider-" + n.toLowerCase(), size: 38, fill })
seat("Ana", 520, 210, "blue"); const ben = seat("Ben", 520, 340, "violet"); seat("Caro", 520, 470, "pink")
const dan = cbox("Dan", ...P(150, 340), 170, 90, { id: "rider-dan", size: 38 })
ctext("waiting", ...P(150, 420), { id: "waiting", size: 30, color: "muted" })
focus(F.batch)
step("When one answer is done, the next person hops straight in.")
together(() => { move(ben, { x: P(735, 0)[0], seconds: 1 }); set(ben, { w: 170, text: "Ben" }) })
together(() => { const [a, b] = P(370, 295); set(dan, { w: 300, fill: "yellow" }); move(dan, { x: a, y: b, seconds: 1 }); remove("waiting") })
ctext("done!", ...P(885, 425), { id: "done", size: 32, color: "green" })

step("And a small, quick model guesses ahead. The big one only checks.")
P = leaf("ahead", "Guess ahead", 3750, -3550, "green", [[3300, -1570], [3480, -2050], [3750, -2350], [3750, -2900]])
text("small one\nguesses", { id: "small", size: 34, color: "green", at: P(50, 175) })
const gs = stagger(["mat", "and", "fell", "moon"], 0, (w, i) => cbox(w, ...P(345 + i * 175, 215), 150, 90, { id: "g-" + i, size: 36, dashed: true }))
text("big one\nchecks", { id: "big", size: 34, color: "yellow", at: P(50, 345) })
;[0, 1, 2].forEach((i) => { const x = gs[i].x + 75, y = gs[i].y + 180; draw([[x - 26, y], [x - 8, y + 24], [x + 34, y - 32]], { id: "ok-" + i, color: "green", width: 9, seconds: 0.35 }) })
{ const x = gs[3].x + 75, y = gs[3].y + 178; together(() => { draw([[x - 24, y - 24], [x + 24, y + 24]], { id: "no-a", color: "red", width: 9, seconds: 0.35 }); draw([[x + 24, y - 24], [x - 24, y + 24]], { id: "no-b", color: "red", width: 9, seconds: 0.35 }) }) }
ctext("three words for the price of one check", ...P(520, 510), { id: "ahead-note", size: 34, color: "muted" })
focus(F.ahead)

/* ---------------- The whole tree */
step("Now lean back. All of this happened for one single word.")
focus()
step("That word drops from its branch, back down to the root.")
remove(enter)
together(() => { set(word, { text: "mat", size: 110, w: 330, h: 190, seconds: 2.4 }); move(word, { x: 420, y: -95, bend: 700, seconds: 2.4 }) })
step("It joins your sentence, and that is the new starting point.")
wait(1.2)
together(() => { set(root, { text: "The cat sat on the mat", w: 860, fill: "yellow", seconds: 0.9 }); remove(word) })
focus(root)
step("Then the whole tree runs again, for the next word. And the next.")
together(() => set("trunk", { color: "yellow", seconds: 0.9 }))
together(() => ["read", "think", "choose", "fast"].forEach((k) => set("limb-" + k, { color: "yellow", seconds: 1 })))
together(() => Object.keys(F).forEach((k) => set(k + "-twig", { color: "yellow", seconds: 1 })))
focus()
