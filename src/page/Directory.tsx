/**
 * The sidebar: canvases and folders, to open, rename, sort, play and delete.
 * @module
 */
import { useState, type DragEvent, type KeyboardEvent } from "react";
import type { Board, Folder, Scene } from "../domain/model.ts";
import { frameOf } from "./drawing.ts";
import { Thumb } from "./Thumb.tsx";

/** What can be renamed here. */
export type Named = "scene" | "folder";
interface Props {
  doc: Board;
  /** The canvas on screen. */
  scene: string | undefined;
  /** Steps an agent changed and the person has not looked at yet. */
  agentOn: Record<string, boolean>;
  /** The canvas or folder whose name is being typed. */
  naming: string | null;
  setNaming: (id: string) => void;
  onOpen: (scene: string) => void;
  onNew: (folder: string | null) => void;
  onFolder: () => void;
  onRename: (kind: Named, id: string, name: string) => void;
  onMove: (scene: string, to: { folder?: string | null; before: string | null }) => void;
  onDelete: (scene: string) => void;
  onUnfolder: (folder: string) => void;
  onPlay: (folder: string) => void;
  onHide: () => void;
}

const NOTHING: never[] = [];

/** The canvas directory: every drawing, with folders. A folder plays as one explanation, top to bottom. */
export function Directory({
  doc,
  scene,
  agentOn,
  naming,
  setNaming,
  onOpen,
  onNew,
  onFolder,
  onRename,
  onMove,
  onDelete,
  onUnfolder,
  onPlay,
  onHide,
}: Props) {
  const [shut, setShut] = useState<Record<string, boolean>>({}),
    [drag, setDrag] = useState<string | null>(null),
    [over, setOver] = useState<string | null>(null);
  const edit = (x: Scene | Folder, kind: Named, hint: string) => (
    <input
      className="rename"
      autoFocus
      aria-label={`${kind} name`}
      placeholder={hint}
      defaultValue={x.name}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") e.currentTarget.value = x.name;
        if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
      }}
      onBlur={(e) => onRename(kind, x.id, e.target.value.trim())}
    />
  );
  const target = (id: string, act: (dragged: string) => void) => ({
    onDragOver: (e: DragEvent) => {
      if (drag) {
        e.preventDefault();
        e.stopPropagation();
        setOver(id);
      }
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (drag && drag !== id) act(drag);
      setDrag(null);
      setOver(null);
    },
  });
  const canvas = (s: Scene, i: number, list: Scene[]) => {
    const steps = doc.steps.filter((x) => x.scene === s.id),
      last = steps.slice(-1);
    const key = (e: KeyboardEvent) => {
      if (e.target !== e.currentTarget) return;
      if (["Enter", " ", "F2", "ArrowUp", "ArrowDown"].includes(e.key)) e.stopPropagation();
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onOpen(s.id);
      }
      if (e.key === "F2") setNaming(s.id);
      if (e.altKey && e.key === "ArrowUp" && i > 0) {
        e.preventDefault();
        onMove(s.id, { before: list[i - 1].id });
      }
      if (e.altKey && e.key === "ArrowDown" && i < list.length - 1) {
        e.preventDefault();
        onMove(s.id, { before: list[i + 2]?.id ?? null });
      }
    };
    return (
      <li
        key={s.id}
        className={`item${drag === s.id ? " drag" : ""}${over === s.id && drag !== s.id ? " over" : ""}${steps.some((x) => agentOn[x.id]) ? " agent" : ""}`}
        aria-current={s.id === scene}
        draggable={naming !== s.id}
        onDragStart={(e) => {
          setDrag(s.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => {
          setDrag(null);
          setOver(null);
        }}
        {...target(s.id, (d) => onMove(d, { folder: s.folder, before: s.id }))}
      >
        <div
          className="open"
          role="button"
          tabIndex={0}
          title="Double-click to rename, drag to move"
          onClick={() => onOpen(s.id)}
          onDoubleClick={() => setNaming(s.id)}
          onKeyDown={key}
        >
          <Thumb elements={last[0]?.elements ?? NOTHING} files={doc.files} box={frameOf(last)} />
          <span className="meta">
            {naming === s.id ? (
              edit(s, "scene", "Canvas name")
            ) : (
              <b className={s.name ? "" : "un"}>{s.name || "Untitled canvas"}</b>
            )}
            <small>
              {steps.length} {steps.length === 1 ? "step" : "steps"}
            </small>
          </span>
        </div>
        {naming !== s.id && doc.scenes.length > 1 && (
          <button
            className="x"
            aria-label={`Delete ${s.name || "untitled canvas"}`}
            title="Delete canvas"
            onClick={() => onDelete(s.id)}
          >
            ×
          </button>
        )}
      </li>
    );
  };
  const list = (id: string | null) => doc.scenes.filter((s) => (s.folder ?? null) === id),
    loose = list(null);
  return (
    <nav className="dir" aria-label="Canvases">
      <header>
        <b>Canvases</b>
        <button className="ghost" onClick={() => onFolder()}>
          New folder
        </button>
        <button className="ghost" aria-label="Hide canvases" title="Hide" onClick={onHide}>
          «
        </button>
      </header>
      <button className="newc" onClick={() => onNew(null)}>
        + New canvas
      </button>
      <div className="scroll" {...target("root", (d) => onMove(d, { folder: null, before: null }))}>
        <ul>{loose.map(canvas)}</ul>
        {doc.folders.map((f) => {
          const l = list(f.id),
            hid = shut[f.id];
          return (
            <section key={f.id} className={over === f.id ? "over" : ""}>
              <div
                className="fold"
                {...target(f.id, (d) => {
                  onMove(d, { folder: f.id, before: null });
                  setShut({ ...shut, [f.id]: false });
                })}
              >
                {naming === f.id ? (
                  edit(f, "folder", "Folder name")
                ) : (
                  <button
                    className="fname"
                    aria-expanded={!hid}
                    title="Double-click to rename"
                    onClick={() => setShut({ ...shut, [f.id]: !hid })}
                    onDoubleClick={() => setNaming(f.id)}
                    onKeyDown={(e) => e.key === "F2" && setNaming(f.id)}
                  >
                    <i>{hid ? "▸" : "▾"}</i>
                    {f.name || "Untitled folder"}
                  </button>
                )}
                {l.length > 0 && (
                  <button
                    className="mini"
                    title="Play this folder"
                    aria-label={`Play ${f.name || "folder"}`}
                    onClick={() => onPlay(f.id)}
                  >
                    ▶
                  </button>
                )}
                <button
                  className="mini"
                  title="New canvas in this folder"
                  aria-label={`New canvas in ${f.name || "folder"}`}
                  onClick={() => onNew(f.id)}
                >
                  +
                </button>
                <button
                  className="mini"
                  title="Remove folder, keep its canvases"
                  aria-label={`Remove folder ${f.name}`}
                  onClick={() => onUnfolder(f.id)}
                >
                  ×
                </button>
              </div>
              {!hid && (
                <ul>
                  {l.map(canvas)}
                  {!l.length && <li className="none">Drag canvases here</li>}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </nav>
  );
}
