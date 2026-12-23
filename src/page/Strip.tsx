/**
 * The row of steps under the canvas.
 * @module
 */
import { Fragment, useMemo } from "react";
import type { Files, Step } from "../domain/model.ts";
import { frameOf } from "./drawing.ts";
import { Thumb } from "./Thumb.tsx";

interface Props {
  steps: Step[];
  files: Files;
  cur: string | null;
  /** Steps an agent changed and the person has not looked at yet. */
  agentOn: Record<string, boolean>;
  onOpen: (id: string) => void;
  /** Play the change into the step at this index. */
  onPreview: (i: number) => void;
  onAdd: () => void;
}
/** The steps of the canvas in a row, with the change between each two to play. */
export function Strip({ steps, files, cur, agentOn, onOpen, onPreview, onAdd }: Props) {
  const box = useMemo(() => frameOf(steps), [steps]);
  return (
    <div className="strip">
      <div className="steps">
        {steps.map((s, i) => (
          <Fragment key={s.id}>
            {i > 0 && (
              <button
                className="link"
                title={`Preview the change from step ${i} to ${i + 1}`}
                aria-label={`Preview step ${i + 1}`}
                onClick={() => onPreview(i)}
              >
                ▶
              </button>
            )}
            <button
              className={`step${agentOn[s.id] ? " agent" : ""}`}
              aria-current={s.id === cur ? "step" : undefined}
              onClick={() => onOpen(s.id)}
            >
              <Thumb elements={s.elements} files={files} box={box} />
              <span className="cap">
                <i>{i + 1}</i>
                {s.name || (i ? "Untitled" : "Start")}
              </span>
            </button>
          </Fragment>
        ))}
        <button className="new" onClick={onAdd}>
          + New step
        </button>
      </div>
    </div>
  );
}
