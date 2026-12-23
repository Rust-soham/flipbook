/**
 * The ordinary canvas: for videos and pictures, and for playing where the graphics card is out of reach.
 * @module
 */
import type { View } from "../domain/model.ts";
import { PAGE } from "./drawing.ts";
import { EDGE, startOf, type Look, type Matrix, type Surface } from "./painter.ts";
import type { Shape, Words } from "./shapes.ts";

const clear = (c: CanvasRenderingContext2D, colour: string) => {
  c.fillStyle = colour;
  const known = c.fillStyle;
  return typeof known === "string" && known[0] === "#" ? `${known.slice(0, 7)}00` : "transparent";
};
/** A Surface on an ordinary 2D canvas. */
export class Canvas2d implements Surface {
  /** What it paints with, for those who add something of their own on top. */
  readonly c: CanvasRenderingContext2D;
  constructor(cv: HTMLCanvasElement) {
    this.c = cv.getContext("2d", { alpha: false })!;
  }
  begin(v: View, W: number, H: number, sharp: number) {
    const { c } = this,
      { canvas } = c,
      [w, h] = [Math.round(W * sharp), Math.round(H * sharp)],
      k = sharp * v.z;
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = PAGE;
    c.fillRect(0, 0, w, h);
    c.setTransform(k, 0, 0, k, v.x * k, v.y * k);
    c.lineCap = "round";
    c.lineJoin = "round";
    c.textBaseline = "alphabetic";
    c.textRendering = "geometricPrecision";
  }
  shape(s: Shape, at: Matrix, { pen, dash, rule, colour, alpha, hole }: Look) {
    const { c } = this;
    c.save();
    if (hole) {
      const gap = new Path2D();
      gap.rect(-1e6, -1e6, 2e6, 2e6);
      gap.rect(hole.x, hole.y, hole.width, hole.height);
      c.clip(gap, "evenodd");
    }
    c.transform(...at);
    c.globalAlpha = alpha;
    if (pen === null) {
      c.fillStyle = colour;
      c.fill(s.path, rule);
    } else {
      c.strokeStyle = colour;
      c.lineWidth = pen;
      c.setLineDash(dash);
      c.stroke(s.path);
    }
    c.restore();
  }
  words(w: Words, at: Matrix, colour: string, alpha: number, edge = Infinity) {
    const { c } = this;
    c.save();
    c.transform(...at);
    c.globalAlpha = alpha;
    c.font = w.font;
    const none = clear(c, colour);
    c.fillStyle = colour;
    for (const l of w.lines) {
      if (edge <= 0) break;
      const x = startOf(w, l.wide),
        step = l.wide / (l.text.length || 1);
      if (edge < l.text.length + EDGE) {
        const g = c.createLinearGradient(x + (edge - EDGE) * step, 0, x + edge * step, 0);
        g.addColorStop(0, colour);
        g.addColorStop(1, none);
        c.fillStyle = g;
      } else c.fillStyle = colour;
      c.fillText(l.text, x, l.y);
      edge -= l.text.length;
    }
    c.restore();
  }
  picture(p: HTMLCanvasElement, at: Matrix, w: number, h: number, alpha: number) {
    const { c } = this;
    c.save();
    c.transform(...at);
    c.globalAlpha = alpha;
    c.drawImage(p, 0, 0, w, h);
    c.restore();
  }
  ahead() {
    return true;
  }
  end() {
    return true;
  }
  close() {}
}
