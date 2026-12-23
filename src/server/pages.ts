/**
 * The open browser tabs: sending them events, and asking one of them for things only a browser can do.
 * @module
 */
import type { ServerResponse } from "node:http";
import { Problem } from "../domain/problem.ts";
import { uid } from "../domain/shapes.ts";
import type { Answer, Question, ServerEvent } from "../wire/messages.ts";

const ANSWER_WITHIN = 20_000;
const line = (event: ServerEvent) => `data: ${JSON.stringify(event)}\n\n`;

/** All open tabs. */
export class Pages {
  /** Each tab, and whether it runs the current page code. */
  readonly #tabs = new Map<ServerResponse, { current: boolean }>();
  readonly #waiting = new Map<string, (answer: Answer) => void>();
  readonly #build: string;

  constructor(build: string) {
    this.#build = build;
  }
  /** Is the board open anywhere? */
  get open() {
    return this.#tabs.size > 0;
  }
  /**
   * Keep a tab's connection open for events.
   *
   * @param current Whether the tab runs page code that can answer today's questions.
   */
  connect(res: ServerResponse, current: boolean) {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    res.write(line({ type: "build", build: this.#build }));
    this.#tabs.set(res, { current });
    res.on("close", () => this.#tabs.delete(res));
  }
  /** Tell every tab. */
  emit(event: ServerEvent) {
    for (const tab of this.#tabs.keys()) tab.write(line(event));
  }
  /** @throws Problem when no tab is open. */
  mustBeOpen() {
    if (!this.open) throw new Problem("The board is not open in a browser. Ask the user to open it.", 409);
  }
  /** Ask the newest up-to-date tab, and wait for its answer. */
  ask(question: Question): Promise<Answer> {
    this.mustBeOpen();
    const tab = [...this.#tabs].findLast(([, t]) => t.current)?.[0];
    if (!tab)
      throw new Problem(
        "The open Flipbook tab is running an older version of the page. Ask the user to refresh it.",
        409,
      );
    const id = uid();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id);
        reject(new Problem("The browser did not answer in time.", 504));
      }, ANSWER_WITHIN);
      this.#waiting.set(id, (answer) => {
        clearTimeout(timer);
        this.#waiting.delete(id);
        if (answer.error) reject(new Problem(answer.error));
        else resolve(answer);
      });
      tab.write(line({ ...question, reply: id }));
    });
  }
  /**
   * Ask a tab for a picture.
   *
   * @returns A PNG, in base64.
   */
  async picture(question: Question): Promise<string> {
    const { png } = await this.ask(question);
    if (!png) throw new Problem("The browser sent no picture.", 502);
    return png;
  }
  /** Pass on what a tab answered to whoever asked. */
  answer(answer: Answer) {
    this.#waiting.get(answer.reply)?.(answer);
  }
}
