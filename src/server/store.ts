/**
 * The board on disk. It is written shortly after a change, to a temporary file first, so a crash cannot leave half a board.
 * @module
 */
import fs from "node:fs";
import path from "node:path";
import type { Board } from "../domain/model.ts";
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
  #timer: NodeJS.Timeout | null = null;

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
  /** Make this the board. It is written a moment later, together with whatever else changes by then. */
  keep(board: Board) {
    this.#board = board;
    this.#timer ??= setTimeout(() => this.#write(), SAVE_AFTER);
  }
  /** Write now if something is waiting to be written. */
  flush() {
    if (this.#timer) this.#write();
  }
  #write() {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.#board));
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
}
