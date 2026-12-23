const VIEW = { at: [-45, -5], w: 1690, h: 798 }; // content stays inside 1600 x 740; captions go below it
canvas("Short", { folder: "Flipbook story example", replace: true }); pointer();

beat(); focus(VIEW);
text("Short", { at: [0, 0], size: 76, id: "title" });
on("coin", -0.5); together(() => { box("somebody", { at: [20, 330], w: 230, h: 110, fill: "panel", size: 34 }); circle("coin", { at: [87, 212], w: 96, h: 96, fill: "yellow", size: 28, id: "coin" }); });
on("fall"); ink([[1150, 230], [1270, 215], [1400, 330], [1560, 420]]);

beat(); // the coin was made one line earlier, so now it can be seen to move
on("You", -0.3); box("you", { at: [480, 330], w: 180, h: 110, fill: "yellow", size: 34 });
on("borrow"); move(get("coin"), { at: [522, 212], bend: -80 });

beat();
on("You", -0.3); box("the market", { at: [860, 330], w: 230, h: 110, fill: "panel", size: 34 });
on("sell"); move(get("coin"), { at: [927, 212], bend: -80 });
on("$100", -0.2); box("$100", { at: [500, 480], w: 140, h: 64, fill: "green", size: 34, id: "cash" });

beat();
on("$60"); text("$60", { at: [1480, 440], size: 44, color: "pen" });
on("buy"); move(get("coin"), { at: [522, 212], bend: 80 }); set(get("cash"), { text: "$40 left", w: 200 });

beat();
on("return"); move(get("coin"), { at: [87, 212], bend: 80 });
on("$40"); ring([570, 512], 140, 62);
on("short"); point(get("title"), "under");
