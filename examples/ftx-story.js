// FTX: the $8 billion hole. Sources are listed on the second canvas.
canvas("The $8 billion hole", { folder: "Investigation: FTX", replace: true })
const cite = (t, at, o = {}) => text(t, { size: 26, color: "muted", at, ...o })
const head = (t, at, o = {}) => text(t, { size: 46, at, ...o })
const cb = (t, cx, cy, w, h, o = {}) => box(t, { w, h, at: [cx - w / 2, cy - h / 2], size: 38, ...o })
const all = (f) => { let r; together(() => { r = f() }); return r }
const coins = (id, pts) => all(() => pts.map(([x, y], i) => circle("$", { id: id + i, at: [x - 28, y - 28], w: 56, h: 56, size: 24, fill: "yellow" })))
const fly = (cs, pts, bend = 0) => all(() => cs.forEach((c, i) => move(c, { x: pts[i][0] - 28, y: pts[i][1] - 28, bend, seconds: 1.2 })))
const stack = (x, y) => [0, 64, 192, 256].map((d) => [x + d, y])
const note = (t, at, o = {}) => text(t, { size: 28, at, ...o })

/* 1. the map */
step("November 2022. Customers ask the crypto exchange FTX for their money back. Billions of dollars are not there.")
const cust = cb("FTX customers", 170, 330, 340, 150, { id: "customers", fill: "blue" })
const ftx = cb("FTX\nthe exchange", 900, 330, 340, 150, { id: "ftx", fill: "violet" })
const ask = arrow(cust, ftx), askT = note("our money, please", [405, 270])
const gone = text("about $8 billion missing", { id: "missing", size: 44, color: "red", at: [660, 170] })
focus(cust, ftx, gone)

step("To see where it went, go back to 2019. FTX opened without a bank account of its own for customer dollars.")
remove(gone, ask, askT)
const bank = cb("FTX bank account\nfor customers", 900, 620, 340, 120, { id: "no-bank", dashed: true, color: "muted", size: 32 })
mark(bank, "cross")
const c1 = cite("CFTC complaint, para. 46", [740, 700])
focus(cust, ftx, bank, c1)

step("Customers were told to wire their dollars to a company with a dull name: North Dimension.")
all(() => { remove(bank, c1); remove(...items().filter((i) => /cross|mark/.test(i.id))) })
const nd = cb("North Dimension", 900, 720, 360, 130, { id: "north-dimension", fill: "grey" })
arrow(cust, nd, { id: "wire" }); note("wires dollars", [380, 560], { id: "wire-t" })
const c2 = cite("CFTC complaint, para. 46", [740, 800])
let money = coins("coin", stack(42, 470))
fly(money, stack(772, 620))
focus(cust, ftx, nd, c2, ...money)

step("North Dimension belonged to Alameda, a trading firm. FTX and Alameda were both co-founded by Sam Bankman-Fried.")
const ala = cb("Alameda\nthe trading firm", 1640, 720, 340, 150, { id: "alameda", fill: "pink" })
arrow(ala, nd); note("owns", [1225, 665], { id: "owns" })
const sbf = cb("Sam Bankman-Fried", 1640, 330, 420, 130, { id: "sbf", fill: "white" })
all(() => { line(sbf, ftx); line(sbf, ala) })
focus(cust, ftx, nd, ala, sbf)

step("On the FTX screen, each deposit still showed up as normal. The dollars were sitting with Alameda.")
const scr = box("Your FTX balance\n$1,000", { id: "screen", w: 340, h: 130, size: 36, color: "green", at: [730, 40] })
line(scr, ftx)
fly(money, stack(1512, 590))
const c3 = cite("CFTC complaint, para. 47", [1480, 810])
focus(cust, ftx, nd, ala, sbf, scr)

/* 2. the code */
step("That was the first door. The second one was hidden in FTX's own code.")
const door = head("The second door", [2300, 0], { id: "door", color: "yellow" })
draw([[1830, 700], [2000, 640], [2120, 420], [2290, 330]], { id: "to-code", color: "muted", width: 6 })
const n1 = box("Everyone else", { id: "others", fill: "blue", w: 420, h: 90, size: 30, at: [2300, 110] })
const n2 = box("Balance falls too low?\nFTX sells your positions.", { id: "rule", w: 420, h: 140, size: 27, fill: "panel", at: [2300, 220] })
focus(door, n1, n2)

step("Alameda's account carried a special flag: \"allow negative\". It could spend money it did not have.")
const a1 = box("Alameda", { id: "ala-code", fill: "pink", w: 420, h: 90, size: 30, at: [2800, 110] })
const a2 = box("allow negative: yes\nBalance falls too low?\nNothing happens.", { id: "flag", w: 420, h: 140, size: 27, fill: "yellow", at: [2800, 220] })
const c4 = cite("CFTC complaint v. FTX, paras. 61-62. Gary Wang, who\nran FTX's technology, described the same thing at the trial.", [2300, 380])
focus(door, n1, n2, a1, a2, c4)

step("Its credit limit was raised again and again, up to about 65 billion dollars.")
const l0 = text("Alameda's limit", { size: 32, at: [2300, 480] })
const bar = box("", { id: "limit", at: [2300, 525], w: 60, h: 60, fill: "pink" })
all(() => { set(bar, { w: 920 }); move(bar, { x: 2300, y: 525 }) })
const l1 = text("$65 billion", { size: 40, color: "pink", at: [2990, 600] })
const c5 = cite("CFTC complaint v. Singh, para. 57", [2300, 620])
focus(a1, a2, bar, l1, c5)

/* 3. spending */
step("So where did the money go? Into trades and long-term bets, homes, private jets, political donations and advertising.")
const sp = head("Where it went", [2300, 850], { id: "spent" })
draw([[1830, 770], [2020, 840], [2130, 980], [2290, 1010]], { id: "to-spent", color: "muted", width: 6 })
const S = all(() => [["Trades and\nlong-term bets", 2300, 940], ["Homes", 2620, 940], ["Private jets", 2940, 940], ["Personal loans", 2300, 1080], ["Political\ndonations", 2620, 1080], ["Super Bowl ad", 2940, 1080]]
  .map(([t, x, y], i) => box(t, { id: "spend" + i, at: [x, y], w: 290, h: 115, size: 27, fill: i ? "panel" : "pink" })))
const c6 = cite("CFTC complaint, paras. 51, 57 and 58", [2300, 1215])
focus(sp, ...S, c6)

/* 4. the crash */
step("In May 2022 crypto prices crashed. The lenders behind Alameda wanted their loans back.")
const lend = cb("Lenders", 1640, 1120, 340, 130, { id: "lenders", fill: "green" })
const recall = arrow(lend, ala, { id: "recall", color: "red" }); note("pay us back now", [1665, 900], { id: "recall-t", color: "red" }); remove(c3)
focus(sbf, nd, ala, lend)

step("Alameda did not have the cash. It paid them with FTX customers' money.")
const more = coins("more", stack(772, 620))
fly(more, stack(1512, 590), -80)
all(() => { fly(more, stack(1512, 1230), 60); fly(money, stack(1512, 1300), 60) })
const c7 = cite("CFTC complaint, para. 75", [1480, 1345])
focus(nd, ala, lend, c7)

step("By the middle of 2022 Alameda owed FTX about 8 billion dollars. That was more than all the revenue FTX had ever made.")
all(() => { remove(...more, ...money, c7, scr, ...items().filter((i) => i.id.startsWith("screen-"))) })
const hole = circle("-$8 billion", { id: "hole", at: [1010, 960], w: 330, h: 200, size: 44, fill: "red" })
arrow(ala, hole, { id: "owes" })
const c8 = cite("CFTC complaint, para. 76", [1020, 1175])
focus(nd, ala, lend, hole, c8)

/* 5. hide it */
step("Then the debt was moved to an account that did not carry Alameda's name. A note on it said \"FTX fiat old\".")
const rug = box("Account note: \"FTX fiat old\"\nCalled \"our Korean friend's account\"", { id: "rug", at: [220, 1000], w: 640, h: 140, size: 34, dashed: true })
move(hole, { x: 375, y: 1165, bend: 80, seconds: 1.4 })
all(() => { set(hole, { opacity: 45 }); remove(get("owes"), c8) })
const c9 = cite("CFTC complaint, para. 80", [385, 1385])
focus(nd, rug, hole, c9)

step("When a lender asked to see the books, Alameda's boss Caroline Ellison made seven versions. She says Bankman-Fried told her to.")
const bk = head("Seven versions of the books", [240, 1500], { id: "books" })
const V = all(() => [1, 2, 3, 4, 5, 6, 7].map((n, i) => box(String(n), { id: "v" + n, at: [240 + i * 135, 1590], w: 115, h: 150, size: 44, fill: "panel" })))
const c10 = cite("Ellison's court testimony, 10-11 October 2023", [240, 1770])
focus(bk, ...V, c10)

step("She testified that they sent number seven, the one that looked safest.")
all(() => { set(V[6], { fill: "yellow" }); V.slice(0, 6).forEach((v) => set(v, { opacity: 40 })) })
move(V[6], { dy: -30 })
focus(bk, ...V, c10)

/* 6. the leak */
step("On 2 November 2022, the news site CoinDesk published a leaked Alameda balance sheet.")
const lk = head("The leak", [1500, 1500], { id: "leak", color: "yellow" })
draw([[1190, 1660], [1290, 1620], [1390, 1620], [1490, 1650]], { id: "to-leak", color: "muted", width: 6 })
const tot = box("Alameda's assets: $14.6 billion", { id: "assets", at: [1500, 1590], w: 1000, h: 100, size: 30, fill: "grey" })
const c11 = cite("CoinDesk, 2 Nov 2022. Figures as of 30 June 2022.", [1500, 1890])
focus(lk, tot, c11)

step("About 40 percent of it was FTT, a token that FTX itself had created.")
const ftt = box("FTT: $5.8 billion", { id: "ftt", at: [1500, 1710], w: 400, h: 100, size: 30, fill: "yellow" })
const rest = box("everything else: $8.8 billion", { id: "rest", at: [1900, 1710], w: 600, h: 100, size: 30, fill: "panel" })
focus(lk, tot, ftt, rest, c11)

/* 7. nine days */
step("Nine days later it was over.")
const nd9 = head("Nine days", [2850, 1500], { id: "nine" })
draw([[2520, 1700], [2620, 1660], [2730, 1660], [2830, 1690]], { id: "to-nine", color: "muted", width: 6 })
const D = [["2 Nov", "The leak"], ["6 Nov", "Rival Binance says it\nwill sell its FTT"], ["8 Nov", "Binance offers to buy FTX"], ["9 Nov", "Binance walks away"], ["11 Nov", "FTX files for bankruptcy"]]
  .map(([d, t], i) => all(() => [box(d, { id: "d" + i, at: [2850, 1590 + i * 100], w: 150, h: 80, size: 28, fill: i == 4 ? "red" : "blue" }), text(t, { id: "dt" + i, size: 28, at: [3030, 1590 + i * 100 + (i == 1 ? 4 : 22)] })])).flat()
const c12 = cite("CFTC complaint, paras. 87-106; ABC and Bloomberg timelines", [2850, 2100])
focus(nd9, ...D, c12)

/* 8. the verdict */
step("In 2023 a jury found Bankman-Fried guilty on seven counts. He was sentenced to 25 years in prison.")
const ct = head("In court", [1500, 2230], { id: "court" })
draw([[2840, 2080], [2600, 2140], [2450, 2240], [2320, 2330]], { id: "to-court", color: "muted", width: 6 })
const g = box("Guilty: 7 of 7\n25 years", { id: "guilty", at: [1500, 2320], w: 320, h: 150, size: 34, fill: "red" })
const lossH = text("Losses the judge found", { size: 28, at: [1880, 2320], id: "loss" })
const L = [["Customers", "$8.0 bn", 420], ["Investors", "$1.7 bn", 90], ["Lenders", "$1.3 bn", 68]].map(([n, v, w], i) => all(() => [text(n, { id: "ln" + i, size: 25, at: [1880, 2375 + i * 48] }), box("", { id: "lb" + i, at: [2020, 2375 + i * 48], w, h: 34, fill: i ? "grey" : "yellow" }), text(v, { id: "lv" + i, size: 25, at: [2035 + w, 2375 + i * 48] })])).flat()
const c13 = cite("US Justice Department and court reports, 28 March 2024", [1500, 2530])
focus(ct, g, lossH, ...L, c13)

step("His defence: the money could have been paid back. And the bankruptcy plan does pay most customers about 118 percent of their claims.")
const df = box("The defence\nAlameda's investments could\nhave repaid everyone.", { id: "defence", at: [2850, 2320], w: 440, h: 150, size: 27, fill: "blue" })
const pay = cite("But claims are fixed at November 2022 prices,\nbefore crypto rose again.", [2850, 2490], { size: 24 })
focus(ct, g, ...L, df, pay)

step("In June 2026 an appeals court said that does not matter. Taking the money by lying was already the fraud.")
const ap = box("Appeal rejected, 12 June 2026\n\"Whether the assets ... appreciated in value is irrelevant\nas to whether he committed fraud.\"", { id: "appeal", at: [1880, 2620], w: 960, h: 170, size: 29, fill: "yellow" })
draw([[2845, 2400], [2790, 2450], [2770, 2530], [2770, 2612]], { id: "to-appeal", color: "muted", width: 6 })
const c14 = cite("US Court of Appeals, Second Circuit, no. 24-961, as quoted in press reports", [1880, 2805])
focus(ct, g, df, ap, c14)

step("Two hidden doors, one moved debt, seven versions of the books. One leaked balance sheet started the run.")
all(() => set(hole, { opacity: 100 }))
focus(cust, door, a1, ap, c14, c12)

canvas("Sources and limits", { folder: "Investigation: FTX", replace: true })
step("Where each claim comes from, and what this board does not prove.")
title("Sources and limits")
const src = column([
  text("Court papers", { size: 30, color: "yellow", id: "h1" }),
  text("CFTC v. Bankman-Fried, amended complaint, 21 Dec 2022, case 22-cv-10503 (cftc.gov/media/8021)", { size: 22, id: "s1" }),
  text("CFTC v. Singh, complaint, 28 Feb 2023, case 23-cv-01684 (cftc.gov/media/8226)", { size: 22, id: "s2" }),
  text("US Justice Department, sentencing release, 28 March 2024 (read through press reports)", { size: 22, id: "s3" }),
  text("Second Circuit, US v. Bankman-Fried, no. 24-961, 12 June 2026 (read through press reports)", { size: 22, id: "s4" }),
  text("News", { size: 30, color: "yellow", id: "h2" }),
  text("CoinDesk, 2 Nov 2022: the leaked balance sheet", { size: 22, id: "s5" }),
  text("Cointelegraph, Oct 2023: Gary Wang's testimony", { size: 22, id: "s6" }),
  text("The Block and Blockworks, Oct 2023: Caroline Ellison's testimony", { size: 22, id: "s7" }),
  text("The Block and TechCrunch, 2024 to 2026: repayments to customers", { size: 22, id: "s8" }),
], { gap: 18, align: "start" })
column([
  text("Limits", { size: 30, color: "yellow", id: "h3" }),
  text("A complaint is one side's claim. The core fraud was later proven to a jury,\nbut not every detail in the complaint was tested there.", { size: 22, id: "m1" }),
  text("Testimony is what a witness said under oath. Ellison, Wang and Singh\nhad admitted crimes and were helping prosecutors.", { size: 22, id: "m2" }),
  text("The code card is a plain-words sketch, not FTX's real code.", { size: 22, id: "m3" }),
  text("The coins show direction only. They are not amounts.", { size: 22, id: "m4" }),
], { gap: 18, below: src, align: "start" })
