import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { check } from "../src/domain/check.ts";
import { upgrade } from "../src/domain/normal.ts";
import { counting } from "./helpers.ts";
import type { Board } from "../src/domain/model.ts";

const text = fs.readFileSync(new URL("../src/server/starter.json", import.meta.url), "utf8");

test("the first board is already in shape, and has no layout problems", () => {
  const board = JSON.parse(text) as Board;
  assert.deepEqual(upgrade(JSON.parse(text), counting()), board);
  assert.deepEqual(
    board.steps.flatMap((s) => check(s, 6)),
    [],
  );
});
test("it holds nothing personal", () => {
  assert.doesNotMatch(text, /\/home\/|\/Users\/|api\/media/);
});
