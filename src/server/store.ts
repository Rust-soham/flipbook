/**
 * The board on disk. It is written shortly after a change, to a temporary file first, so a crash cannot leave half a board.
 * @module
 */
import fs from "node:fs";
import path from "node:path";
import type { Board, Step } from "../domain/model.ts";
import { newBoard, upgrade } from "../domain/normal.ts";
import { random } from "../domain/shapes.ts";

const SAVE_AFTER = 300;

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
    this.#board = fs.existsSync(file)
      ? upgrade(JSON.parse(fs.readFileSync(file, "utf8")), random)
      : newBoard(random);
  }
  /** The board as it is now. */
  get board() {
    return this.#board;
  }
  /** Goes up with every change. */
  get version() {
    return this.#version;
  }
  /** The board as JSON. */
  json() {
    const { steps, ...rest } = this.#board,
      parts: Buffer[] = [Buffer.from(`${JSON.stringify(rest).slice(0, -1)},"steps":[`)],
      comma = Buffer.from(",");
    steps.forEach((s, i) => {
      let text = this.#written.get(s);
      if (!text) this.#written.set(s, (text = Buffer.from(JSON.stringify(s))));
      if (i) parts.push(comma);
      parts.push(text);
    });
    parts.push(Buffer.from("]}"));
    return Buffer.concat(parts);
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
