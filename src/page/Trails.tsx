/**
 * The paths of moving things, drawn over the canvas while editing.
 * @module
 */
import { useMemo, useState, type PointerEvent } from "react";
import { moved } from "../domain/anim.ts";
import type { El, Step, View } from "../domain/model.ts";

interface Bend {
  x: number;
  y: number;
}
interface Props {
  prev: El[];
  step: Step;
  view: View;
  onBend: (id: string, bend: Bend | null) => void;
}
/** `o` is the bend and `p` the pointer when the drag began. */
type Drag = Bend & { id: string; ox: number; oy: number; px: number; py: number };

/** The one animation-only control: a dashed trail for anything that moved, with a handle to bend its path. */
export function Trails({ prev, step, view, onBend }: Props) {
  const list = useMemo(() => moved(prev, step.elements), [prev, step]),
    [drag, setDrag] = useState<Drag | null>(null);
  const X = (x: number) => (x + view.x) * view.z,
    Y = (y: number) => (y + view.y) * view.z;
  return (
    <svg className="trails" aria-hidden={!list.length}>
      {list.map(({ id, from, to }) => {
        const b = drag?.id === id ? drag : (step.bends?.[id] ?? { x: 0, y: 0 });
        const ax = X(from.x + from.width / 2),
          ay = Y(from.y + from.height / 2),
          cx = X(to.x + to.width / 2),
          cy = Y(to.y + to.height / 2);
        const mx = (ax + cx) / 2,
          my = (ay + cy) / 2,
          bx = b.x * view.z,
          by = b.y * view.z;
        const move = (e: PointerEvent) =>
          drag &&
          setDrag({
            ...drag,
            x: drag.ox + (e.clientX - drag.px) / view.z,
            y: drag.oy + (e.clientY - drag.py) / view.z,
          });
        return (
          <g key={id}>
            <rect
              x={X(from.x)}
              y={Y(from.y)}
              width={from.width * view.z}
              height={from.height * view.z}
              rx="6"
            />
            <path d={`M${ax} ${ay}Q${mx + bx * 2} ${my + by * 2} ${cx} ${cy}`} />
            <circle
              cx={mx + bx}
              cy={my + by}
              r="7"
              data-bend={id}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setDrag({ id, ...b, ox: b.x, oy: b.y, px: e.clientX, py: e.clientY });
              }}
              onPointerMove={move}
              onPointerUp={() => {
                if (drag) {
                  const v = Math.hypot(drag.x, drag.y) < 8 ? null : { x: drag.x, y: drag.y };
                  onBend(id, v);
                  setDrag(null);
                }
              }}
            >
              <title>Drag to curve the path</title>
            </circle>
          </g>
        );
      })}
    </svg>
  );
}
