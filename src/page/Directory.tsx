/**
 * The sidebar: canvases and folders, to open, rename, sort, play and delete.
 * @module
 */
import {
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import type { Board, Folder, Scene, Step } from "../domain/model.ts";
import { canvasesUnder, foldersIn, pathOf } from "../domain/queries.ts";
import { near, uncovered } from "./boot.ts";
import { frameOf } from "./drawing.ts";
import {
  CaretIcon,
  CrossIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  PlayIcon,
  PlusIcon,
  ScribbleIcon,
} from "./icons.tsx";
import { Thumb } from "./Thumb.tsx";
import { useSorting } from "./useSorting.ts";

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
  onFolder: (parent: string | null) => void;
  onRename: (kind: Named, id: string, name: string) => void;
  onMove: (scene: string, to: { folder?: string | null; before: string | null }) => void;
  onMoveFolder: (folder: string, to: { parent: string | null; before: string | null }) => void;
  onDelete: (scene: string) => void;
  onUnfolder: (folder: string) => void;
  onPlay: (folder: string) => void;
  onHide: () => void;
}

const NOTHING: never[] = [];
/** While the page opens, only the rows in sight are filled in. */
let opening = near !== null;
uncovered.then(() => (opening = false));
const SHUT = "shut-folders";

/** What a + offers. It hangs from the button that opened it. */
function NewMenu({
  at,
  onPick,
  onClose,
}: {
  at: DOMRect;
  onPick: (kind: Named) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.querySelector("button")?.focus();
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) onClose();
    };
    addEventListener("pointerdown", outside, true);
    addEventListener("wheel", outside, true);
    addEventListener("resize", onClose);
    return () => {
      removeEventListener("pointerdown", outside, true);
      removeEventListener("wheel", outside, true);
      removeEventListener("resize", onClose);
      if (document.activeElement === document.body) back?.focus();
    };
  }, []);
  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Tab") onClose();
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...e.currentTarget.querySelectorAll("button")];
    items[(items.indexOf(document.activeElement as HTMLButtonElement) + 1) % items.length].focus();
  };
  const HEIGHT = 92,
    top = at.bottom + 4 + HEIGHT > innerHeight ? at.top - 4 - HEIGHT : at.bottom + 4;
  return (
    <div
      ref={box}
      className="pop new-menu"
      role="menu"
      aria-label="New"
      style={{ top, left: Math.max(12, Math.min(at.left, 272 - 172)) }}
      onKeyDown={key}
    >
      <button role="menuitem" onClick={() => onPick("scene")}>
        <ScribbleIcon />
        Canvas
      </button>
      <button role="menuitem" onClick={() => onPick("folder")}>
        <FolderPlusIcon />
        Folder
      </button>
    </div>
  );
}

/** The canvas directory: every drawing, in folders that can hold folders. A folder plays as one explanation, top to bottom. */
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
  onMoveFolder,
  onDelete,
  onUnfolder,
  onPlay,
  onHide,
}: Props) {
  const [shut, setShut] = useState<Record<string, boolean>>(() => {
      try {
        return JSON.parse(localStorage.getItem(SHUT) ?? "{}");
      } catch {
        return {};
      }
    }),
    [menu, setMenu] = useState<{ into: string | null; at: DOMRect } | null>(null);
  useEffect(() => localStorage.setItem(SHUT, JSON.stringify(shut)), [shut]);
  const reveal = (folder: string | null | undefined) =>
    setShut((s) => ({ ...s, ...Object.fromEntries(pathOf(doc, folder).map((f) => [f.id, false])) }));
  // Whoever opened a canvas, its place in the list shows. After that the person may shut its folder again.
  useEffect(() => reveal(doc.scenes.find((s) => s.id === scene)?.folder), [scene]);
  const [partly, setPartly] = useState(opening);
  useEffect(() => {
    if (partly) uncovered.then(() => startTransition(() => setPartly(false)));
  }, []);
  const stepsOf = useMemo(() => {
    const by = new Map<string, Step[]>();
    for (const s of doc.steps) by.set(s.scene, [...(by.get(s.scene) ?? []), s]);
    return by;
  }, [doc.steps]);
  const openMenu = (into: string | null) => (e: MouseEvent<HTMLButtonElement>) =>
    setMenu({ into, at: e.currentTarget.getBoundingClientRect() });
  const pick = (kind: Named) => {
    if (!menu) return;
    setMenu(null);
    reveal(menu.into);
    if (kind === "scene") onNew(menu.into);
    else onFolder(menu.into);
  };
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
  const list = useRef<HTMLDivElement>(null),
    line = useRef<HTMLDivElement>(null),
    label = useRef<HTMLDivElement>(null);
  const { held, grab } = useSorting({
    doc,
    list,
    line,
    label,
    isShut: (id) => !!shut[id],
    open: (id) => setShut((s) => ({ ...s, [id]: false })),
    onDrop: ({ kind, id }, { parent, before }) =>
      kind === "scene" ? onMove(id, { folder: parent, before }) : onMoveFolder(id, { parent, before }),
  });
  const canvas = (s: Scene, i: number, list: Scene[]) => {
    if (partly && s.id !== scene && !near?.has(s.id))
      return <li key={s.id} className="item" data-row={`scene:${s.id}`} />;
    const steps = stepsOf.get(s.id) ?? NOTHING,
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
        className={`item${held?.id === s.id ? " drag" : ""}${steps.some((x) => agentOn[x.id]) ? " agent" : ""}`}
        aria-current={s.id === scene}
        data-row={`scene:${s.id}`}
        onPointerDown={grab({ kind: "scene", id: s.id })}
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
            <CrossIcon />
          </button>
        )}
      </li>
    );
  };
  const canvasesIn = (id: string | null) => doc.scenes.filter((s) => (s.folder ?? null) === id);
  /** Alt and an arrow: up and down among its neighbours, right into the one above, left out of the one it is in. */
  const folderKey = (f: Folder, i: number, mates: Folder[]) => (e: KeyboardEvent) => {
    if (e.key === "F2") setNaming(f.id);
    if (!e.altKey || !e.key.startsWith("Arrow")) return;
    e.preventDefault();
    e.stopPropagation();
    const { parent } = f;
    if (e.key === "ArrowUp" && i > 0) onMoveFolder(f.id, { parent, before: mates[i - 1].id });
    if (e.key === "ArrowDown" && i < mates.length - 1)
      onMoveFolder(f.id, { parent, before: mates[i + 2]?.id ?? null });
    if (e.key === "ArrowRight" && i > 0) {
      onMoveFolder(f.id, { parent: mates[i - 1].id, before: null });
      reveal(mates[i - 1].id);
    }
    if (e.key === "ArrowLeft" && parent) {
      const inside = pathOf(doc, parent).at(-1)!,
        aunts = foldersIn(doc, inside.parent);
      onMoveFolder(f.id, { parent: inside.parent, before: aunts[aunts.indexOf(inside) + 1]?.id ?? null });
    }
  };
  const folder = (f: Folder, i: number, mates: Folder[]) => {
    const own = canvasesIn(f.id),
      inner = foldersIn(doc, f.id),
      all = canvasesUnder(doc, f.id),
      hid = shut[f.id],
      name = f.name || "Untitled folder",
      toggle = () => setShut({ ...shut, [f.id]: !hid });
    return (
      <section key={f.id} className={held?.id === f.id ? "drag" : ""}>
        <div className="fold" data-row={`folder:${f.id}`} onPointerDown={grab({ kind: "folder", id: f.id })}>
          {naming === f.id ? (
            edit(f, "folder", "Folder name")
          ) : (
            <button
              className={`fname${hid && all.some((s) => s.id === scene) ? " here" : ""}`}
              aria-expanded={!hid}
              title={`${name}\nDouble-click to rename, drag to move`}
              onClick={toggle}
              onDoubleClick={() => setNaming(f.id)}
              onKeyDown={folderKey(f, i, mates)}
            >
              <CaretIcon />
              {hid ? <FolderIcon /> : <FolderOpenIcon />}
              <span>{name}</span>
              {hid && <small>{all.length}</small>}
            </button>
          )}
          <span className="acts">
            {all.length > 0 && (
              <button
                className="mini"
                title="Play this folder"
                aria-label={`Play ${name}`}
                onClick={() => onPlay(f.id)}
              >
                <PlayIcon />
              </button>
            )}
            <button
              className="mini"
              title="New canvas or folder in here"
              aria-label={`New in ${name}`}
              aria-haspopup="menu"
              aria-expanded={menu?.into === f.id}
              onClick={openMenu(f.id)}
            >
              <PlusIcon />
            </button>
            <button
              className="mini"
              title="Remove folder, keep what is in it"
              aria-label={`Remove folder ${name}`}
              onClick={() => onUnfolder(f.id)}
            >
              <CrossIcon />
            </button>
          </span>
        </div>
        {!hid && (
          <div className="inside">
            <ul>
              {own.map(canvas)}
              {!own.length && !inner.length && <li className="none">Drag canvases or folders here</li>}
            </ul>
            {inner.map(folder)}
          </div>
        )}
      </section>
    );
  };
  return (
    <nav className="dir" aria-label="Canvases">
      <header>
        <b>Canvases</b>
        <button className="ghost" aria-label="Hide canvases" title="Hide" onClick={onHide}>
          «
        </button>
      </header>
      <button
        className="newc"
        aria-haspopup="menu"
        aria-expanded={menu?.into === null}
        onClick={openMenu(null)}
      >
        <PlusIcon />
        New
      </button>
      <div ref={list} className={`scroll${held?.kind === "folder" ? " folders" : ""}`}>
        <ul>{canvasesIn(null).map(canvas)}</ul>
        {foldersIn(doc, null).map(folder)}
        {held && <div ref={line} className="land" hidden />}
      </div>
      {held && (
        <div ref={label} className="held" role="status">
          <b />
          <span />
        </div>
      )}
      {menu && <NewMenu at={menu.at} onPick={pick} onClose={() => setMenu(null)} />}
    </nav>
  );
}
