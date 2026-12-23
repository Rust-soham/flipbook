/**
 * The bar for one step: its caption, length and order.
 * @module
 */
import type { Step } from "../domain/model.ts";

interface Props {
  step: Step;
  /** Its number, counted from 1. */
  n: number;
  of: number;
  open: boolean;
  /** Someone chose when things happen, instead of an automatic order. */
  custom: boolean;
  timing: boolean;
  onOpen: (open: boolean) => void;
  onChange: (change: { name?: string; dur?: number; order?: Step["order"]; timing?: null }) => void;
  onTiming: () => void;
  onCamera: () => void;
  /** Missing when this is the only step there is. */
  onDelete?: () => void;
}
/** Everything about the step on screen. */
export function StepBar({ step, n, of, open, custom, timing, ...p }: Props) {
  const label = open ? "Hide steps" : "Show steps";
  return (
    <div className={`opts${open ? "" : " shut"}`}>
      <button
        className="ghost fold-bar"
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => p.onOpen(!open)}
      >
        <i>{open ? "»" : "«"}</i>
      </button>
      <span className="num count">
        Step {n}
        <i> of {of}</i>
      </span>
      {!open && <span className="now">{step.name}</span>}
      {open && (
        <>
          <input
            type="text"
            aria-label="Step name"
            placeholder="What happens in this step?"
            value={step.name}
            onChange={(e) => p.onChange({ name: e.target.value })}
          />
          <label>
            Speed
            <input
              type="range"
              min="300"
              max="5000"
              step="100"
              value={step.dur}
              onChange={(e) => p.onChange({ dur: +e.target.value })}
            />
            <span className="num">{(step.dur / 1000).toFixed(1)} s</span>
          </label>
          <div className="seg" role="group" aria-label="How new things appear">
            <button
              aria-pressed={!custom && step.order !== "together"}
              onClick={() => p.onChange({ order: "sequence", timing: null })}
            >
              One by one
            </button>
            <button
              aria-pressed={!custom && step.order === "together"}
              onClick={() => p.onChange({ order: "together", timing: null })}
            >
              All together
            </button>
            <button
              aria-pressed={custom}
              aria-expanded={timing}
              title="Choose when each thing happens"
              onClick={p.onTiming}
            >
              {custom ? "Custom timing" : "Timing"} {timing ? "▾" : "▸"}
            </button>
          </div>
          <button
            className="ghost small"
            aria-pressed={!!step.camera}
            title="Zoom into one part of the canvas for this step"
            onClick={p.onCamera}
          >
            {step.camera ? "Zoomed in" : "Add camera"}
          </button>
          {p.onDelete && (
            <button className="quiet" onClick={p.onDelete}>
              Delete step
            </button>
          )}
        </>
      )}
    </div>
  );
}
