/**
 * The rules. decide() says what a command would do to a board, as events, or refuses it by throwing a Problem.
 * It changes nothing: whoever asked decides what to do with the answer.
 * @module
 */
import { same } from "./anim.ts";
import { inked } from "./colour.ts";
import { evolve } from "./evolve.ts";
import type {
  Batch,
  Command,
  Event,
  FolderOptions,
  Fresh,
  Op,
  SceneOptions,
  StepOptions,
} from "./language.ts";
import type { Board, El, Folder, Removed, Scene, Slot, Step } from "./model.ts";
import { blankStep, normalStep, put, tidy } from "./normal.ts";
import { fail } from "./problem.ts";
import { canvasOf, folderOf, pathOf, stepOf, stepsIn } from "./queries.ts";
import { agentChanges } from "./shapes.ts";

const LONGEST = { canvas: 80, step: 120 };
const cut = (v: unknown, most: number) => String(v ?? "").slice(0, most);
const between = (low: number, v: number, high: number) => Math.max(low, Math.min(high, v));

/** Several commands in a row as one change. Later ones see what earlier ones did; a refusal leaves nothing behind. */
export interface Draft {
  readonly board: Board;
  readonly events: readonly Event[];
  /** Returns the events of this command alone. */
  do: (command: Command) => Event[];
}
/**
 * Start a change made of several commands.
 *
 * @param start The board to begin from. It is not changed.
 * @param fresh Supplies ids, random numbers and the time.
 */
export const draft = (start: Board, fresh: Fresh): Draft => {
  let board = start;
  const events: Event[] = [];
  return {
    get board() {
      return board;
    },
    events,
    do: (command) => {
      const news = decide(board, command, fresh);
      board = news.reduce(evolve, board);
      events.push(...news);
      return news;
    },
  };
};
/** For decisions made of smaller ones: keeps the board up to date with the events so far. */
const story = (start: Board, fresh: Fresh) => {
  const events: Event[] = [];
  let board = start;
  const tell = (...news: Event[]) => {
    board = news.reduce(evolve, board);
    events.push(...news);
  };
  return {
    events,
    tell,
    then: (command: Command) => tell(...decide(board, command, fresh)),
    get board() {
      return board;
    },
  };
};

/* ---- drawing ---- */
const gone = (e: El | undefined): e is undefined => !e || e.isDeleted;
/**
 * A change also flows into later steps for as long as they still showed the old version, so fixing a typo in
 * step 1 fixes it everywhere it was never changed.
 */
const draw = (board: Board, stepId: string, changes: El[], fresh: Fresh): Event[] => {
  const first = stepOf(board, stepId),
    mates = stepsIn(board, first.scene),
    run = mates.slice(mates.indexOf(first)).map((step) => ({
      id: step.id,
      now: new Map(step.elements.map((e) => [e.id, e])),
      elements: step.elements,
      changed: new Map<string, El>(),
    }));
  for (const input of changes) {
    const old = run[0].now.get(input.id);
    if (gone(old) && input.isDeleted) continue;
    for (const [j, s] of run.entries()) {
      const cur = s.now.get(input.id),
        unchanged = gone(old) ? gone(cur) : !gone(cur) && same(cur, old);
      if (j > 0 && !unchanged) break;
      const el: El = {
        ...input,
        index: input.index ?? cur?.index ?? null,
        version: Math.max(input.version ?? 1, (cur?.version ?? 0) + 1),
        versionNonce: input.versionNonce ?? fresh.nonce(),
      };
      s.now.set(el.id, el);
      s.changed.set(el.id, el);
    }
  }
  return run.flatMap((s): Event[] => {
    if (!s.changed.size) return [];
    const elements = tidy(put(s.elements, [...s.changed.values()])),
      ink = inked(elements, fresh.nonce);
    return [
      { type: "drawn", stepId: s.id, elements: elements.filter((e) => s.changed.has(e.id)) },
      ...(ink.length ? [{ type: "inked" as const, stepId: s.id, elements: ink }] : []),
    ];
  });
};

/* ---- steps ---- */
/** A record where null, or a value that says nothing, removes an entry. */
const merged = <T, U>(old: Record<string, T>, by: Record<string, U | null>, read: (v: U) => T | null) => {
  const all = { ...old };
  for (const [k, v] of Object.entries(by)) {
    const value = v && read(v);
    if (value) all[k] = value;
    else delete all[k];
  }
  return all;
};
const readBend = (b: { x: number; y: number }) => (b.x || b.y ? { x: +b.x || 0, y: +b.y || 0 } : null);
const readSlot = (v: Slot) => {
  const at = between(0, +v.at || 0, 0.98);
  return { at, dur: between(0.02, +v.dur || 0.02, 1 - at) };
};
const stepChange = (s: Step, o: StepOptions): Partial<Step> => {
  const c = o.camera;
  if (c && ![c.x, c.y, c.width, c.height].every(Number.isFinite)) fail("camera needs x, y, width and height");
  return {
    ...(o.name != null && { name: cut(o.name, LONGEST.step) }),
    ...(o.dur != null && { dur: between(100, Number(o.dur) || 1200, 20000) }),
    ...(o.order != null && { order: o.order === "together" ? "together" : "sequence" }),
    ...(o.bends && { bends: merged(s.bends, o.bends, readBend) }),
    ...(c !== undefined && {
      camera: c && { x: c.x, y: c.y, width: Math.max(40, c.width), height: Math.max(30, c.height) },
    }),
    ...(o.timing !== undefined && { timing: o.timing ? merged(s.timing, o.timing, readSlot) : {} }),
  };
};
const setStep = (step: Step, set: StepOptions): Event[] => {
  const change = stepChange(step, set);
  return Object.keys(change).length ? [{ type: "step-changed", id: step.id, change }] : [];
};
const addStep = (board: Board, afterId: string | undefined, set: StepOptions, fresh: Fresh): Event[] => {
  const before = afterId ? stepOf(board, afterId) : board.steps[board.steps.length - 1];
  const step: Step = {
    ...blankStep(fresh.id(), before.scene),
    camera: before.camera ?? null,
    elements: before.elements.filter((e) => !e.isDeleted),
  };
  return [
    { type: "step-added", step: { ...step, ...stepChange(step, set) }, at: board.steps.indexOf(before) + 1 },
  ];
};
/** The last step of a canvas takes the canvas with it. */
const removeStep = (board: Board, id: string): Event[] => {
  const step = stepOf(board, id),
    mates = stepsIn(board, step.scene);
  if (board.steps.length < 2) fail("A board needs at least one step.");
  if (mates.length < 2) return removeCanvas(board, step.scene);
  return [{ type: "step-removed", step, at: mates.indexOf(step) }];
};

/* ---- canvases and folders ---- */
const addCanvas = (
  board: Board,
  afterId: string | undefined,
  set: SceneOptions,
  step: StepOptions,
  fresh: Fresh,
): Event[] => {
  const at = afterId ? board.scenes.indexOf(canvasOf(board, afterId)) : board.scenes.length - 1,
    folder =
      set.folder === undefined
        ? (board.scenes[at]?.folder ?? null)
        : set.folder && folderOf(board, set.folder).id;
  const canvas: Scene = { id: fresh.id(), name: cut(set.name, LONGEST.canvas), folder: folder || null },
    first = blankStep(fresh.id(), canvas.id);
  return [
    { type: "canvas-added", canvas, at: at + 1 },
    { type: "step-added", step: { ...first, ...stepChange(first, step) }, at: board.steps.length },
  ];
};
const setCanvas = (board: Board, id: string, set: SceneOptions): Event[] => {
  const canvas = canvasOf(board, id),
    others = board.scenes.filter((s) => s !== canvas),
    events: Event[] = [];
  const change: Partial<Scene> = {
    ...(set.name != null && { name: cut(set.name, LONGEST.canvas) }),
    ...(set.folder !== undefined && { folder: set.folder ? folderOf(board, set.folder).id : null }),
  };
  if (Object.keys(change).length) events.push({ type: "canvas-changed", id, change });
  if (set.before !== undefined && set.before !== id)
    events.push({
      type: "canvas-moved",
      id,
      at: set.before ? others.indexOf(canvasOf(board, set.before)) : others.length,
    });
  if (set.index != null) events.push({ type: "canvas-moved", id, at: between(0, set.index, others.length) });
  return events;
};
const removeCanvas = (board: Board, id: string): Event[] => {
  const canvas = canvasOf(board, id);
  if (board.scenes.length < 2) fail("A board needs at least one scene.");
  return [{ type: "canvas-removed", canvas, at: board.scenes.indexOf(canvas), steps: stepsIn(board, id) }];
};

const setFolder = (board: Board, id: string, set: FolderOptions): Event[] => {
  const folder = folderOf(board, id),
    others = board.folders.filter((f) => f !== folder),
    events: Event[] = [];
  if (set.parent && pathOf(board, folderOf(board, set.parent).id).includes(folder))
    fail("A folder cannot go inside itself.");
  const change: Partial<Folder> = {
    ...(set.name != null && { name: cut(set.name, LONGEST.canvas) }),
    ...(set.parent !== undefined && { parent: set.parent || null }),
  };
  if (Object.keys(change).length) events.push({ type: "folder-changed", id, change });
  if (set.before !== undefined && set.before !== id)
    events.push({
      type: "folder-moved",
      id,
      at: set.before ? others.indexOf(folderOf(board, set.before)) : others.length,
    });
  return events;
};

/* ---- bringing back and taking back ---- */
const restore = (start: Board, what: Removed, fresh: Fresh): Event[] => {
  const { folders = [], scenes = [], steps = [], sceneAt = start.scenes.length, stepAt } = what;
  const s = story(start, fresh),
    taken = new Set([...start.scenes, ...start.steps].map((x) => x.id));
  for (const { id } of [...scenes, ...steps]) if (taken.has(id)) fail(`"${id}" is already on the board.`);
  const known = (folder: string | null) => (s.board.folders.some((f) => f.id === folder) ? folder : null);
  for (const folder of folders)
    if (!known(folder.id))
      s.tell({ type: "folder-added", folder: { ...folder, parent: known(folder.parent) } });
  scenes.forEach((c, i) =>
    s.tell({ type: "canvas-added", canvas: { ...c, folder: known(c.folder) }, at: sceneAt + i }),
  );
  steps.forEach((step, i) => {
    canvasOf(s.board, step.scene);
    const mates = stepsIn(s.board, step.scene);
    const at =
      stepAt == null || !mates.length
        ? s.board.steps.length
        : s.board.steps.indexOf(mates[0]) + Math.min(stepAt + i, mates.length);
    s.tell({ type: "step-added", step: normalStep(step, fresh), at });
  });
  return s.events;
};
const takeBack = (start: Board, batch: Batch, fresh: Fresh): Event[] => {
  const s = story(start, fresh),
    undo = batch.undo.map((u) => ({ ...u }));
  let kept = 0;
  for (const u of undo.toReversed()) {
    const cur = s.board.steps.find((x) => x.id === u.stepId)?.elements.find((e) => e.id === u.id);
    if (!cur) continue;
    if (cur.version !== u.version) {
      kept++;
      continue;
    }
    const version = cur.version + 1,
      before = u.before ?? { ...cur, isDeleted: true };
    s.tell({
      type: "drawn",
      stepId: u.stepId,
      elements: [{ ...before, version, versionNonce: fresh.nonce() }],
    });
    // The same batch may have changed it more than once: the change before this one now ends at our version.
    const earlier = undo.find(
      (v) => v !== u && v.stepId === u.stepId && v.id === u.id && u.before && v.version === u.before.version,
    );
    if (earlier) earlier.version = version;
  }
  for (const stepId of new Set(undo.map((u) => u.stepId))) {
    const step = s.board.steps.find((x) => x.id === stepId),
      elements = step ? inked(step.elements, fresh.nonce) : [];
    if (elements.length) s.tell({ type: "inked", stepId, elements });
  }
  for (const what of batch.removed ?? []) s.then({ type: "restore", what });
  for (const id of batch.added ?? []) {
    if (!s.board.steps.some((x) => x.id === id)) continue;
    if (batch.touched?.has(id) || s.board.steps.length < 2) kept++;
    else s.then({ type: "remove-step", id });
  }
  // The innermost were made last, so they go first.
  for (const id of batch.folders?.toReversed() ?? [])
    if (
      s.board.folders.some((f) => f.id === id) &&
      !s.board.scenes.some((c) => c.folder === id) &&
      !s.board.folders.some((f) => f.parent === id)
    )
      s.then({ type: "remove-folder", id });
  s.tell({ type: "taken-back", kept });
  return s.events;
};

/* ---- scripts ---- */
const refers = (o: Op) => [
  o.op === "scene" ? o.scene.folder : null,
  o.op === "folder" ? o.folder.parent : null,
  "after" in o ? o.after : null,
  o.op === "edit" ? o.stepId : null,
  o.op === "drop" ? o.sceneId : null,
];
/** A script ran on a copy, so every id it refers to must still be here. */
const checkRefs = (board: Board, ops: Op[]) => {
  const known = new Set([...board.folders, ...board.scenes, ...board.steps].map((x) => x.id));
  for (const o of ops) {
    if (refers(o).some((id) => id && !known.has(id)))
      fail("The board changed while the script ran. Run it again.");
    if (o.op === "folder") known.add(o.folder.id);
    if (o.op === "scene") known.add(o.scene.id);
    if (o.op === "step") known.add(o.step.id);
  }
};
const runScript = (start: Board, ops: Op[], fresh: Fresh): Event[] => {
  checkRefs(start, ops);
  const s = story(start, fresh);
  /** Right after the one named, or last. */
  const after = (list: { id: string }[], id: string | undefined) => {
    const i = list.findIndex((x) => x.id === id);
    return i < 0 ? list.length : i + 1;
  };
  for (const o of ops) {
    if (o.op === "folder") s.tell({ type: "folder-added", folder: o.folder });
    if (o.op === "scene")
      s.tell({ type: "canvas-added", canvas: o.scene, at: after(s.board.scenes, o.after) });
    if (o.op === "step") {
      // The script drew in this order; its elements get their stacking keys here.
      const elements = o.step.elements.map((e) => ({ ...e, index: null })),
        step = normalStep({ ...blankStep(o.step.id, o.step.scene), ...o.step, elements }, fresh);
      s.tell({ type: "step-added", step, at: after(s.board.steps, o.after) });
    }
    if (o.op === "edit") {
      s.then({ type: "draw", stepId: o.stepId, elements: o.elements });
      if (o.camera !== undefined) s.then({ type: "set-step", id: o.stepId, set: { camera: o.camera } });
    }
  }
  // Canvases that were replaced go last, so the board is never without one.
  for (const o of ops) if (o.op === "drop") s.then({ type: "remove-canvas", id: o.sceneId });
  return s.events;
};

/**
 * What a command would do to a board. This is the only place that says what is allowed.
 *
 * @param board The board as it is. It is not changed.
 * @param c What someone asks for.
 * @param fresh Supplies ids, random numbers and the time, so that the same input always gives the same result.
 * @returns What then happened, for evolve() to apply. Empty when nothing has to change.
 * @throws Problem when the command is refused. Its message says why.
 */
export const decide = (board: Board, c: Command, fresh: Fresh): Event[] => {
  switch (c.type) {
    case "draw":
      return draw(board, c.stepId, c.elements, fresh);
    case "edit":
      return draw(board, c.stepId, agentChanges(stepOf(board, c.stepId), c.edits, fresh), fresh);
    case "add-step":
      return addStep(board, c.afterId, c.set ?? {}, fresh);
    case "set-step":
      return setStep(stepOf(board, c.id), c.set);
    case "remove-step":
      return removeStep(board, c.id);
    case "add-canvas":
      return addCanvas(board, c.afterId, c.set ?? {}, c.step ?? {}, fresh);
    case "set-canvas":
      return setCanvas(board, c.id, c.set);
    case "remove-canvas":
      return removeCanvas(board, c.id);
    case "add-folder":
      return [
        {
          type: "folder-added",
          folder: {
            id: fresh.id(),
            name: cut(c.name, LONGEST.canvas),
            parent: c.parent ? folderOf(board, c.parent).id : null,
          },
        },
      ];
    case "set-folder":
      return setFolder(board, c.id, c.set);
    case "remove-folder":
      return [{ type: "folder-removed", folder: folderOf(board, c.id) }];
    case "restore":
      return restore(board, c.what, fresh);
    case "add-files":
      return [{ type: "files-added", files: c.files }];
    case "set-take":
      return [{ type: "take-changed", key: c.key, take: c.take }];
    case "run-script":
      return runScript(board, c.ops, fresh);
    case "take-back":
      return takeBack(board, c.batch, fresh);
    default:
      return c satisfies never;
  }
};
