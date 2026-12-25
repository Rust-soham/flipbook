/**
 * The board on disk. It is written shortly after a change, to a temporary file first, so a crash cannot leave half a board.
 * @module
 */
import fs from "node:fs";
import path from "node:path";
import type { Board, Step } from "../domain/model.ts";
import { newBoard, upgrade } from "../domain/normal.ts";
import { random } from "../domain/shapes.ts";

const SAVE_AFTER = 300,
  /** What a new user sees: how it works and how to connect an agent. Made by scripts/starter.mjs. */
  STARTER = path.join(import.meta.dirname, "starter.json");

const joined = (before: string, list: Buffer[], after: string) => {
  const comma = Buffer.from(",");
  return Buffer.concat([
    Buffer.from(before),
    ...list.flatMap((b, i) => (i ? [comma, b] : [b])),
    Buffer.from(after),
  ]);
};

/** Holds the board in memory, and keeps the file up to date. */
export class Store {
  /** The JSON file. */
  readonly file: string;
  /** Where recordings, GIFs and videos are kept: next to the board. */
  readonly media: string;
  #board: Board;
  #version = Date.now();
  #timer: NodeJS.Timeout | null = null;
  /** Steps never change in place, so each has to be written out only once. */
  readonly #written = new WeakMap<Step, Buffer>();

  constructor(file: string) {
    this.file = file;
    this.media = path.join(path.dirname(file), "media");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const from = [file, STARTER].find((f) => fs.existsSync(f));
    this.#board = from ? upgrade(JSON.parse(fs.readFileSync(from, "utf8")), random) : newBoard(random);
  }
  /** The board as it is now. */
  get board() {
    return this.#board;
  }
  /** Goes up with every change. */
  get version() {
    return this.#version;
  }
  /**
   * The board as JSON.
   *
   * @param full Which steps to include in full. The others come without their elements, and are listed in `bare`.
   */
  json(full?: (step: Step) => boolean) {
    const { steps, ...rest } = this.#board,
      bare = full && new Set(steps.filter((s) => !full(s)).map((s) => s.id)),
      top = bare ? { ...rest, bare: [...bare] } : rest,
      list = steps.map((s) =>
        bare?.has(s.id) ? Buffer.from(JSON.stringify({ ...s, elements: [] })) : this.#text(s),
      );
    return joined(`${JSON.stringify(top).slice(0, -1)},"steps":[`, list, "]}");
  }
  /** These steps as a JSON list, without the ones that are gone. */
  stepsJson(ids: Set<string>) {
    const list = this.#board.steps.filter((s) => ids.has(s.id));
    return joined(
      "[",
      list.map((s) => this.#text(s)),
      "]",
    );
  }
  #text(s: Step) {
    let text = this.#written.get(s);
    if (!text) this.#written.set(s, (text = Buffer.from(JSON.stringify(s))));
    return text;
  }
  /** Make this the board. It is written a moment later, together with whatever else changes by then. */
  keep(board: Board) {
    this.#board = board;
    this.#version++;
    this.#timer ??= setTimeout(() => this.#write(), SAVE_AFTER);
  }
  /** Write now if something is waiting to be written. */
  flush() {
    if (this.#timer) this.#write();
  }
  #write() {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    fs.writeFileSync(`${this.file}.tmp`, this.json());
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
}
