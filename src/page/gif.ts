/**
 * GIFs, a frame at a time, so they can be part of a painting.
 * @module
 */
/** Load something once and keep it; null when it cannot be loaded. */
export const once = <T>(load: (src: string) => Promise<T>) => {
  const kept = new Map<string, Promise<T | null>>();
  return (src: string) => {
    const known = kept.get(src) ?? load(src).catch(() => null);
    kept.set(src, known);
    return known;
  };
};
/** An opened GIF. Its canvas holds the frame that was asked for last. */
export class Gif {
  /** Holds the frame that was asked for last. */
  readonly canvas = document.createElement("canvas");
  /** Goes up whenever the canvas changes. */
  version = 0;
  /** How long it takes before it starts over, in ms. */
  readonly total: number;
  #decoder: ImageDecoder;
  /** When each frame starts, in ms. */
  #starts: number[];
  #now = -1;
  #busy = false;
  #c: CanvasRenderingContext2D;
  constructor(decoder: ImageDecoder, starts: number[], total: number) {
    this.#decoder = decoder;
    this.#starts = starts;
    this.total = total;
    this.#c = this.canvas.getContext("2d", { willReadFrequently: true })!;
  }
  /** Show the frame for this moment before going on. */
  async exact(ms: number) {
    const t = ms % this.total,
      i = this.#starts.findLastIndex((x) => x <= t);
    if (i === this.#now) return;
    this.#now = i;
    const { image } = await this.#decoder.decode({ frameIndex: i }),
      { canvas } = this,
      [width, height] = [image.displayWidth, image.displayHeight];
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    this.#c.clearRect(0, 0, width, height);
    this.#c.drawImage(image, 0, 0);
    image.close();
    this.version++;
  }
  /** Ask for the frame of this moment. It is there a little later, and until then the one before it stays. */
  seek(ms: number) {
    if (this.#busy) return;
    this.#busy = true;
    this.exact(ms)
      .catch(() => {})
      .finally(() => {
        this.#busy = false;
      });
  }
}
/** Null where the browser cannot open GIFs this way. */
export const gifOf = once(async (src): Promise<Gif> => {
  const decoder = new ImageDecoder({ data: await (await fetch(src)).arrayBuffer(), type: "image/gif" });
  await decoder.tracks.ready;
  await decoder.completed;
  const starts: number[] = [];
  let t = 0;
  for (let i = 0; i < (decoder.tracks.selectedTrack?.frameCount ?? 0); i++) {
    const { image } = await decoder.decode({ frameIndex: i });
    starts.push(t);
    t += (image.duration ?? 100_000) / 1000;
    image.close();
  }
  const gif = new Gif(decoder, starts, t || 1);
  await gif.exact(0);
  return gif;
});
