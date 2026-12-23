/**
 * A voice recording in progress, with the moment each step was reached.
 * @module
 */
import type { Take } from "../domain/model.ts";
import { upload } from "./api.ts";
import { messageOf } from "../domain/problem.ts";

/** One recording, from opening the microphone to saving or discarding it. */
export class Recording {
  /** When each step was reached. */
  readonly marks: Take["marks"] = [];
  /** When it started, on the clock of performance.now(). */
  t0 = 0;
  private readonly stream: MediaStream;
  private readonly recorder: MediaRecorder;
  private readonly parts: Blob[] = [];
  private constructor(stream: MediaStream) {
    this.stream = stream;
    this.recorder = new MediaRecorder(stream);
    this.recorder.ondataavailable = (e) => e.data.size && this.parts.push(e.data);
  }
  /** Asks for the microphone. */
  static async open() {
    const audio = { echoCancellation: true, noiseSuppression: true };
    return new Recording(await navigator.mediaDevices.getUserMedia({ audio }));
  }
  /** Starts recording. Done when the browser really has started. */
  async start() {
    await new Promise((started) => {
      this.recorder.onstart = started;
      this.recorder.start(1000);
    });
    this.t0 = performance.now();
  }
  /** How long it has been going, in ms. */
  get length() {
    return performance.now() - this.t0;
  }
  /** Note that this step begins now. */
  mark(step: string) {
    this.marks.push({ step, at: Math.round(this.length) });
  }
  private async stop() {
    await new Promise((stopped) => {
      this.recorder.onstop = stopped;
      this.recorder.stop();
    });
    for (const track of this.stream.getTracks()) track.stop();
  }
  /** Stops, and keeps nothing. */
  async discard() {
    await this.stop();
  }
  /** Stops and saves it with the board. */
  async save(): Promise<Take> {
    const dur = Math.round(this.length);
    await this.stop();
    const file = await upload(new Blob(this.parts, { type: "audio/webm" }));
    return { file, dur, marks: this.marks };
  }
}
/** What to tell someone whose microphone did not open. */
export const whyNoMicrophone = (e: unknown) => {
  const name = e instanceof Error ? e.name : "";
  if (name === "NotAllowedError")
    return "The browser blocked the microphone. Allow it for this page, then try again.";
  return name === "NotFoundError" ? "No microphone was found." : messageOf(e);
};
