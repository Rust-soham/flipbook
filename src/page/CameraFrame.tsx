/**
 * The camera of a step, drawn as a frame on the canvas while editing.
 * @module
 */
import { useState, type PointerEvent } from "react";
import type { Box, View } from "../domain/model.ts";

interface Props {
  box: Box;
  view: View;
  onSet: (box: Box) => void;
  onClear: () => void;
}
interface Drag {
  kind: "move" | "size";
  /** Where the pointer went down, and the box at that moment. */
  px: number;
  py: number;
  o: Box;
  b: Box;
}
/** What the audience sees in this step: a frame on the canvas. Drag its tab to move it, its corner to size it. */
export function CameraFrame({ box, view, onSet, onClear }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null),
    b = drag?.b ?? box;
  const down = (kind: Drag["kind"]) => (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ kind, px: e.clientX, py: e.clientY, o: box, b: box });
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const dx = (e.clientX - drag.px) / view.z,
      dy = (e.clientY - drag.py) / view.z,
      o = drag.o,
      w = Math.max(120, o.width + Math.max(dx, (dy * o.width) / o.height));
    setDrag({
      ...drag,
      b:
        drag.kind === "move"
          ? { ...o, x: o.x + dx, y: o.y + dy }
          : { ...o, width: w, height: (w * o.height) / o.width },
    });
  };
  const up = () => {
    if (drag && drag.b !== drag.o) onSet(drag.b);
    setDrag(null);
  };
  return (
    <div
      className="camera"
      style={{
        left: (b.x + view.x) * view.z,
        top: (b.y + view.y) * view.z,
        width: b.width * view.z,
        height: b.height * view.z,
      }}
    >
      <div className="tab" onPointerDown={down("move")} onPointerMove={move} onPointerUp={up}>
        Camera
        <button
          aria-label="Show the whole canvas instead"
          title="Show the whole canvas instead"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClear}
        >
          ×
        </button>
      </div>
      <i
        className="grip"
        title="Drag to resize"
        onPointerDown={down("size")}
        onPointerMove={move}
        onPointerUp={up}
      />
    </div>
  );
}
