/**
 * The timing panel: every change of a step as a bar.
 * @module
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { schedule, type Track } from "../domain/anim.ts";
import { poses } from "../domain/pose.ts";
import type { El, Files, Slot, Step, View } from "../domain/model.ts";
import { Film, type Screen } from "./Film.tsx";
import { needs, prepare } from "./shapes.ts";

type Slots = Record<string, Slot>;
interface Props {
  prev: El[];
  step: Step;
  files: Files;
  view: View;
  selected: Set<string>;
  onSelect: (ids: string[]) => void;
  onTiming: (slots: Slots) => void;
  /** True while a moment of the step is on show. */
  onBusy: (busy: boolean) => void;
}
/** Dragging a bar, or its end. */
interface Drag {
  x: number;
  end: boolean;
  set: Track[];
}

const KIND = { in: "appears", move: "changes", out: "leaves" };
const NAMES: Record<string, string> = {
  rectangle: "Box",
  ellipse: "Circle",
  diamond: "Diamond",
  arrow: "Arrow",
  line: "Line",
  freedraw: "Sketch",
  text: "Text",
  image: "Image",
};
/** When things happen inside one step. Each change is a bar: drag it to say when, drag its end to say how long. */
export function Timing({ prev, step, files, view, selected, onSelect, onTiming, onBusy }: Props) {
  const plan = useMemo(() => schedule(prev, step), [prev, step]),
    [screen, setScreen] = useState<Screen | null>(null),
    [set, setSet] = useState(0),
    [t, setT] = useState<number | null>(null),
    [drag, setDrag] = useState<(Drag & { next: Slots | null }) | null>(null),
    lane = useRef<HTMLDivElement>(null),
    raf = useRef(0);
  const now = useRef(step);
  now.current = step;
  const busy = t != null;
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy]);
  useEffect(() => {
    let gone = false;
    prepare(needs(plan), files, () => gone)
      .then(() => gone || setSet((n) => n + 1))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [plan, files]);
  useEffect(() => {
    if (!screen || t == null) return;
    let raf = 0;
    const draw = () => {
      if (!screen.show(poses(prev, step, t, plan), view)) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [screen, t, prev, step, plan, view, set]);
  const stop = () => {
    cancelAnimationFrame(raf.current);
    setT(null);
  };
  const run = () => {
    cancelAnimationFrame(raf.current);
    let t0 = 0;
    const f = (at: number) => {
      t0 ||= at;
      const v = (at - t0) / now.current.dur;
      if (v > 1.15) return setT(null);
      setT(Math.min(1, v));
      raf.current = requestAnimationFrame(f);
    };
    raf.current = requestAnimationFrame(f);
  };
  useEffect(() => stop, [step.id]);
  const at = (e: PointerEvent) => {
    const b = lane.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - b.left) / b.width));
  };
  const snap = (v: number) => Math.round(v * 100) / 100;
  const place = (d: Drag, x: number): Slots => {
    const dx = x - d.x;
    return Object.fromEntries(
      d.set.map((k) => [
        k.id,
        d.end
          ? { at: k.at, dur: snap(Math.max(0.03, Math.min(1 - k.at, k.dur + dx))) }
          : { at: snap(Math.max(0, Math.min(1 - k.dur, k.at + dx))), dur: k.dur },
      ]),
    );
  };
  const down = (e: PointerEvent, k: Track, end: boolean) => {
    e.stopPropagation();
    e.preventDefault();
    stop();
    e.currentTarget.setPointerCapture(e.pointerId);
    const many = selected.has(k.id);
    setDrag({ x: at(e), end, set: many ? plan.tracks.filter((x) => selected.has(x.id)) : [k], next: null });
    if (!many) onSelect([k.id]);
  };
  const move = (e: PointerEvent) => drag && setDrag({ ...drag, next: place(drag, at(e)) });
  const up = () => {
    if (drag?.next) {
      onTiming(drag.next);
      setTimeout(run, 60);
    }
    setDrag(null);
  };
  const nudge = (e: KeyboardEvent, k: Track) => {
    const d = e.key === "ArrowLeft" ? -0.05 : e.key === "ArrowRight" ? 0.05 : 0;
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    onTiming(place({ x: 0, end: e.shiftKey, set: [k] }, d));
  };
  const scrub = (e: PointerEvent) => {
    if (e.buttons) setT(at(e));
  };
  return (
    <>
      <div className="scrub" style={{ visibility: busy ? "visible" : "hidden" }} aria-hidden>
        <Film onReady={setScreen} />
      </div>
      <section className="timing" aria-label="Timing">
        <div className="row head">
          <button className="ghost" onClick={busy ? stop : run}>
            {busy ? "Stop" : "Play step"}
          </button>
          <div
            className="ruler"
            ref={lane}
            title="Drag to scrub"
            onPointerDown={(e) => {
              cancelAnimationFrame(raf.current);
              e.currentTarget.setPointerCapture(e.pointerId);
              setT(at(e));
            }}
            onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && scrub(e)}
            onPointerUp={stop}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((v) => (
              <span key={v} className="num" style={{ left: `${v * 100}%` }}>
                {((v * step.dur) / 1000).toFixed(1)}s
              </span>
            ))}
            {t != null && <i style={{ left: `${t * 100}%` }} />}
          </div>
        </div>
        <div className="rows">
          {plan.tracks.map((k) => {
            const v = drag?.next?.[k.id] ?? k;
            return (
              <div key={k.id} className={`row${selected.has(k.id) ? " on" : ""}`}>
                <button
                  className="who"
                  title={`${NAMES[k.type] ?? "Item"} ${KIND[k.kind]}`}
                  onClick={(e) => onSelect(e.shiftKey ? [...selected, k.id] : [k.id])}
                >
                  {k.text || NAMES[k.type] || "Item"}
                </button>
                <div className="lane">
                  <div
                    className={`bar ${k.kind}`}
                    tabIndex={0}
                    role="slider"
                    aria-label={`${k.text || NAMES[k.type]} ${KIND[k.kind]}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(v.at * 100)}
                    style={{ left: `${v.at * 100}%`, width: `${v.dur * 100}%` }}
                    onKeyDown={(e) => nudge(e, k)}
                    onPointerDown={(e) => down(e, k, false)}
                    onPointerMove={move}
                    onPointerUp={up}
                  >
                    <span>{KIND[k.kind]}</span>
                    <b onPointerDown={(e) => down(e, k, true)} onPointerMove={move} onPointerUp={up} />
                  </div>
                </div>
              </div>
            );
          })}
          {!plan.tracks.length && (
            <p>Nothing changes in this step yet. Move, add or recolour something and it shows up here.</p>
          )}
        </div>
      </section>
    </>
  );
}
