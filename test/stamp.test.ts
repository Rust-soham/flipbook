import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { check } from "../src/domain/check.ts";
import { stampFrom } from "../src/domain/stamp.ts";
import { Library } from "../src/server/library.ts";
import type { Fetch } from "../src/server/fetch-safe.ts";
import { build } from "../src/server/script.ts";
import { counting, World } from "./helpers.ts";

const line = (o: object = {}) => ({ type: "line", x: 10, y: 20, width: 40, height: 0, points: [[0, 0], [40, 0]], strokeColor: "#000000", ...o }); // prettier-ignore
const head = { type: "ellipse", x: 0, y: 0, width: 60, height: 60, strokeColor: "#000000", backgroundColor: "#ffffff" }; // prettier-ignore

test("a library drawing keeps its shapes and loses everything that is not a shape", () => {
  const { elements } = stampFrom(
    "P/A",
    [line({ link: "https://evil.example", customData: { x: 1 }, onclick: "x" }), { type: "image", fileId: "f" }, { type: "iframe", link: "https://evil.example" }, null, line({ points: "no" })],
    counting(),
  ); // prettier-ignore
  assert.equal(elements.length, 1);
  assert.equal(elements[0].link, null);
  assert.ok(!("onclick" in elements[0]) && !elements[0].customData);
  assert.deepEqual([elements[0].x, elements[0].y], [0, 0]);
  assert.throws(() => stampFrom("P/B", [{ type: "image" }], counting()), /picture/);
  assert.throws(() => stampFrom("P/C", Array(301).fill(head), counting()), /too many/);
});
test("black ink turns light on the page and stays dark on a bright fill", () => {
  const { elements } = stampFrom("P/A", [head, line(), line({ y: 200 })], counting());
  const [face, eye, leg] = elements.map((e) => parseInt(e.strokeColor.slice(1, 3), 16));
  assert.ok(face < 60 && eye < 60 && leg > 200);
  const sign = stampFrom("P/S", [head, { type: "text", text: "Hi", x: 20, y: 20, width: 20, height: 20, strokeColor: "#1e1e1e", backgroundColor: "#333333" }], counting()); // prettier-ignore
  assert.equal(sign.elements[1].strokeColor, "#1f1f1f", "words on a white sign stay dark");
  const hatched = stampFrom("P/B", [{ ...head, fillStyle: "hachure" }, line(), line({ backgroundColor: "#ff0000" })], counting()); // prettier-ignore
  assert.ok(
    hatched.elements.every((e) => e.strokeColor === "#e7e9ef" && e.backgroundColor === "transparent"),
  );
});
test("a stamp is placed, moved and checked as one thing", () => {
  const w = new World(),
    stamps = { man: stampFrom("P/Man", [head, line()], counting()) };
  const { api, finish, needs } = build(structuredClone(w.board), stamps);
  api.canvas("A");
  api.step("1");
  const m = api.stamp("man", { h: 300, at: [100, 100] });
  assert.deepEqual([m.x, m.y, m.h], [100, 100, 300]);
  api.step("2");
  api.move(api.get("man"), { dx: 50 });
  assert.equal(api.get("man").x, 150);
  assert.equal(needs.size, 0);
  w.do({ type: "run-script", ops: finish() });
  const s = w.board.steps[w.board.steps.length - 1];
  assert.equal(s.elements.length, 2);
  assert.deepEqual(check(s), []);
});
test("a drawing that is not here yet is asked for", () => {
  const { api, needs } = build(structuredClone(new World().board));
  api.canvas("A");
  api.stamp("P/Man");
  api.stamp("constructor");
  assert.deepEqual([...needs], ["P/Man", "constructor"]);
});
test("the library finds a drawing by pack, number or name, saves the pack, and suggests close names", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "library-")),
    asked: string[] = [];
  const files: Record<string, unknown> = {
    "libraries.json": [{ name: "Folk", source: "me/folk.excalidrawlib", itemNames: ["Man", "Tall man"], authors: [{ name: "Ann" }] }, { name: "Bad", source: "../../secret" }], // prettier-ignore
    "libraries/me/folk.excalidrawlib": { library: [[head], [head, line()]] },
  };
  const fetch: Fetch = async (url) => {
    const name = url.replace("https://libraries.excalidraw.com/", "");
    asked.push(name);
    return { url, status: 200, headers: {}, body: Buffer.from(JSON.stringify(files[name])), cut: false, type: "" };
  }; // prettier-ignore
  const lib = new Library(folder, fetch);
  try {
    assert.equal((await lib.find("folk/tall man")).stamp.elements.length, 2);
    assert.equal((await lib.find("Folk/2")).stamp.name, "Folk/Tall man");
    assert.equal((await lib.find("man")).credit, "Folk by Ann");
    assert.equal(asked.length, 2, "read once, then from disk");
    await assert.rejects(lib.find("short man"), /Close: Folk\/Man/);
    await assert.rejects(lib.find("Folk/9"), /It has: Man, Tall man/);
    await assert.rejects(lib.find("Bad/1"), /no "Bad\/1"/);
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
});
