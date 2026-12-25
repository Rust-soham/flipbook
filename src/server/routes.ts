/**
 * Carries out requests: turns each into commands, and what they led to into news, a saved board and an answer.
 * The rules are in domain/decide.ts. Paths, inputs and outputs are listed in wire/api.ts.
 * @module
 */
import { performance } from "node:perf_hooks";
import path from "node:path";
import type { Api, BoardSummary, Input, Output, RunResult } from "../wire/api.ts";
import { live } from "../domain/anim.ts";
import { check } from "../domain/check.ts";
import { draft, type Draft } from "../domain/decide.ts";
import { batchOf, removedBy } from "../domain/history.ts";
import type { Batch, Command, Event, StepOptions } from "../domain/language.ts";
import { fail, messageOf, Problem } from "../domain/problem.ts";
import { canvasOf, folderAt, folderOf, stepOf, stepsIn } from "../domain/queries.ts";
import { boxOf, brief, random, uid } from "../domain/shapes.ts";
import type { Board, Box, Edits, El, Media, Removed, Step } from "../domain/model.ts";
import { resolve } from "./media.ts";
import { newsOf } from "./news.ts";
import type { Pages } from "./pages.ts";
import { Library } from "./library.ts";
import { runScript } from "./run-script.ts";
import type { Runner } from "./runner.ts";
import type { Store } from "./store.ts";

type Routes = { [P in keyof Api]: (body: Input<P>) => Output<P> | Promise<Output<P>> };

const KEEP_BATCHES = 50,
  KEEP_REMOVED = 20,
  MAX_EMBEDS = 12,
  MAX_ON_SHEET = 16;
const OK = { ok: true } as const;

/**
 * Everything the server can be asked to do.
 *
 * @returns `routes` holds one function per path in wire/api.ts. `summary` is what agents read first: the
 * whole board
 * without its drawings, and where the person is.
 */
export const makeRoutes = (store: Store, pages: Pages, runner: Runner) => {
  const library = new Library(path.join(path.dirname(store.file), "library"));
  const batches: (Batch & { id: string; touched: Set<string> })[] = [],
    removed = new Map<string, Removed>();
  let human: { stepId: string | null; selection: string[] } = { stepId: null, selection: [] };

  /** Make a change to the board: all of it, or none when a command is refused. */
  const change = (work: (d: Draft) => void, from?: string) => {
    const before = store.board,
      d = draft(before, random);
    work(d);
    store.keep(d.board);
    for (const news of newsOf(d.events, d.board, from)) pages.emit(news);
    return { before, events: d.events };
  };
  const run = (command: Command, from?: string) => change((d) => d.do(command), from).events;
  const idOf = (events: readonly Event[], type: "step-added" | "canvas-added" | "folder-added") => {
    for (const e of events)
      if (e.type === type)
        return e.type === "step-added" ? e.step.id : e.type === "canvas-added" ? e.canvas.id : e.folder.id;
    return fail("Nothing was added.", 500);
  };
  /** The same for an agent: one thing the person is told about, and can undo. */
  const byAgent = (work: (d: Draft) => void, note: (added: string[]) => string) => {
    const { before, events } = change(work),
      batch = batchOf(before, events),
      steps = batch.added ?? [],
      id = uid();
    // What was drawn first is what the agent meant; the rest are later steps it flowed into.
    const drawn = events.filter((e) => e.type === "drawn"),
      stepId = steps[0] ?? drawn[0]?.stepId,
      touched = live(drawn.flatMap((e) => (e.stepId === stepId ? e.elements : []))).map((e) => e.id);
    batches.push({ ...batch, id, touched: new Set() });
    if (batches.length > KEEP_BATCHES) batches.shift();
    if (stepId) pages.emit({ type: "agent", id, stepId, note: note(steps), steps, touched });
    return { events, steps, touched };
  };
  const putAside = (command: Command) => {
    const id = uid();
    for (const what of removedBy(run(command))) removed.set(id, what);
    if (removed.size > KEEP_REMOVED) removed.delete(removed.keys().next().value!);
    return { undo: id };
  };

  const stepsOf = (canvas: string) => stepsIn(store.board, canvas);
  const numberOf = (step: Step) => stepsOf(step.scene).indexOf(step) + 1;
  const findCanvas = (idOrName: string) =>
    store.board.scenes.find((s) => s.id === idOrName || s.name === idOrName) ??
    fail(`No canvas "${idOrName}". There are: ${store.board.scenes.map((s) => s.name || s.id).join(", ")}`);
  const problemsIn = (stepIds: string[]) => {
    const found = new Map<string, string>();
    for (const id of stepIds) {
      const step = store.board.steps.find((s) => s.id === id);
      if (!step) continue;
      // the same problem usually repeats in every later step, so only its first step is named
      for (const m of check(step, 6)) if (!found.has(m)) found.set(m, `Step ${numberOf(step)}: ${m}`);
    }
    return [...found.values()].slice(0, 12);
  };
  /** The box a `focus` list covers. An empty list means the whole canvas. */
  const aimAt = (board: Board, focus: string[], stepId: string): Box | null => {
    if (!focus.length) return null;
    const { elements } = stepOf(board, stepId);
    const find = (id: string) =>
      live(elements).find((e) => e.id === id) ?? fail(`No element "${id}" in that step.`);
    return boxOf(focus.map(find), 50);
  };
  type Aimed = StepOptions & { focus?: string[] };
  /** These options, with what the camera was told to focus on worked out. */
  const aimed = (
    board: Board,
    { name, dur, order, bends, timing, camera, focus }: Aimed,
    stepId: string,
  ) => ({
    ...{ name, dur, order, bends, timing },
    camera: focus ? aimAt(board, focus, stepId) : camera,
  });

  /* links an agent used become media before anything on the board changes */
  const resolveDrafts = async ({ create = [] }: Edits) => {
    for (const d of create)
      if (d.type === "embed" && !d.embed) d.embed = await resolve(d.url ?? d.text ?? "", store.media);
  };
  const resolvePending = async (elements: El[]) => {
    const waiting = elements.flatMap((e) => {
      const m = e.customData?.embed;
      return m && "pending" in m ? [{ e, ...m }] : [];
    });
    const urls = new Set(waiting.map((w) => w.url));
    if (urls.size > MAX_EMBEDS) fail(`Add at most ${MAX_EMBEDS} embeds at a time.`);
    const found = new Map<string, Media>();
    await Promise.all(
      [...urls].map(async (url) => {
        try {
          found.set(url, await resolve(url, store.media));
        } catch (e) {
          fail(`${url}: ${messageOf(e)} Nothing was changed.`);
        }
      }),
    );
    for (const { e, url, auto } of waiting) {
      const m = found.get(url)!;
      e.customData = { embed: m };
      e.link = m.url ?? null;
      if (auto && m.aspect) e.height = Math.round(e.width / m.aspect);
    }
  };
  const sheet = (stepIds: string[]) =>
    pages.picture({ type: "sheet", steps: stepIds.slice(0, MAX_ON_SHEET) });

  const routes: Routes = {
    /* ---- the page ---- */
    human: ({ client, stepId, elements }) => {
      run({ type: "draw", stepId, elements }, client);
      for (const b of batches) b.touched.add(stepId);
      return OK;
    },
    presence: ({ stepId, selection = [] }) => {
      human = { stepId, selection };
      return OK;
    },
    files: ({ files }) => {
      run({ type: "add-files", files });
      return OK;
    },
    "step/add": ({ afterId, ...set }) => ({
      id: idOf(run({ type: "add-step", afterId, set }), "step-added"),
    }),
    "step/set": (b) => {
      run({ type: "set-step", id: b.id, set: aimed(store.board, b, b.id) });
      return OK;
    },
    "step/remove": ({ id }) => putAside({ type: "remove-step", id }),
    "scene/add": ({ afterId, stepName, name, folder, ...step }) => {
      const events = run({
        type: "add-canvas",
        afterId,
        set: { name, folder },
        step: { ...step, name: stepName },
      });
      return { id: idOf(events, "canvas-added"), stepId: idOf(events, "step-added") };
    },
    "scene/set": ({ id, ...set }) => {
      run({ type: "set-canvas", id, set });
      return OK;
    },
    "scene/remove": ({ id }) => putAside({ type: "remove-canvas", id }),
    "scene/insert": (what) => {
      run({ type: "restore", what });
      return OK;
    },
    "folder/add": ({ name, parent }) => ({
      id: idOf(run({ type: "add-folder", name, parent }), "folder-added"),
    }),
    "folder/set": ({ id, ...set }) => {
      run({ type: "set-folder", id, set });
      return OK;
    },
    "folder/remove": ({ id }) => {
      run({ type: "remove-folder", id });
      return OK;
    },
    restore: ({ id }) => {
      const what = removed.get(id);
      if (!what?.steps?.length) throw new Problem("That can no longer be restored.", 410);
      run({ type: "restore", what });
      removed.delete(id);
      return { stepId: what.steps[0].id };
    },
    take: ({ key, take }) => {
      const old = store.board.takes?.[key] ?? null;
      const safe = take && { file: path.basename(take.file), dur: take.dur, marks: take.marks };
      run({ type: "set-take", key, take: safe ?? null });
      return { old };
    },
    "undo-agent": ({ id }) => {
      const i = batches.findIndex((b) => b.id === id);
      if (i < 0) return { kept: 0 };
      const events = run({ type: "take-back", batch: batches.splice(i, 1)[0] });
      return { kept: events.reduce((n, e) => n + (e.type === "taken-back" ? e.kept : 0), 0) };
    },
    reply: (answer) => {
      pages.answer(answer);
      return OK;
    },
    embed: ({ url }) => resolve(url, store.media),

    /* ---- agents ---- */
    "agent/step": ({ stepId }) => {
      const s = stepOf(store.board, stepId),
        { id, name, dur, order, bends, timing, camera } = s;
      const about = { id, name, dur, order, bends, timing, camera: camera ?? null };
      return { ...about, problems: check(s), elements: live(s.elements).map(brief) };
    },
    "agent/edit": async ({ stepId, note, ...edits }) => {
      await resolveDrafts(edits);
      const { touched, events } = byAgent(
        (d) => d.do({ type: "edit", stepId, edits }),
        () => note || "edited the drawing",
      );
      const gone = events.flatMap((e) =>
        e.type === "drawn" && e.stepId === stepId ? e.elements.filter((x) => x.isDeleted) : [],
      );
      return { ok: true, changed: [...touched, ...gone.map((e) => e.id)], problems: problemsIn([stepId]) };
    },
    "agent/add-step": async (b) => {
      await resolveDrafts(b);
      const { steps } = byAgent(
        (d) => {
          const stepId = idOf(d.do({ type: "add-step", afterId: b.afterStepId }), "step-added");
          d.do({ type: "edit", stepId, edits: b });
          d.do({ type: "set-step", id: stepId, set: aimed(d.board, b, stepId) });
        },
        () => b.note || `added step "${b.name || "untitled"}"`,
      );
      return { stepId: steps[0], problems: problemsIn(steps) };
    },
    "agent/add-canvas": async (b) => {
      await resolveDrafts(b);
      /** By id or name, and made when there is none. */
      const folderIn = (d: Draft) => {
        if (!b.folder?.length) return b.folder == null ? undefined : null;
        const make = (name: string, parent: string | null) =>
          folderOf(d.board, idOf(d.do({ type: "add-folder", name, parent }), "folder-added"));
        return folderAt(() => d.board.folders, b.folder, make).id;
      };
      const { steps } = byAgent(
        (d) => {
          const set = { name: b.name, folder: folderIn(d) },
            made = d.do({ type: "add-canvas", afterId: b.afterCanvasId, set }),
            stepId = idOf(made, "step-added");
          d.do({ type: "edit", stepId, edits: b });
          d.do({ type: "set-step", id: stepId, set: aimed(d.board, { ...b, name: b.stepName }, stepId) });
        },
        () => b.note || `added canvas "${b.name || "untitled"}"`,
      );
      const canvasId = stepOf(store.board, steps[0]).scene;
      return { canvasId, stepId: steps[0], problems: problemsIn(steps) };
    },
    "agent/mermaid": async ({ stepId, code, x = 0, y = 0 }) => {
      stepOf(store.board, stepId);
      const { elements = [] } = await pages.ask({ type: "mermaid", code, x, y });
      const placed = elements.map((e) => ({ ...e, index: null }));
      byAgent(
        (d) => d.do({ type: "draw", stepId, elements: placed }),
        () => "drew a Mermaid diagram",
      );
      return { ok: true, elements: placed.map(brief) };
    },
    "agent/run": async (b) => {
      const started = performance.now(),
        { ops, logs, files } = await runScript(runner, store.board, b.code, library, store.media);
      await resolvePending(
        ops.flatMap((o) => (o.op === "edit" ? o.elements : o.op === "step" ? o.step.elements : [])),
      );
      const { steps: added } = byAgent(
        (d) => {
          if (Object.keys(files).length) d.do({ type: "add-files", files });
          d.do({ type: "run-script", ops });
        },
        ({ length: n }) => b.note || (n ? `drew ${n} ${n === 1 ? "step" : "steps"}` : "edited the drawing"),
      );
      const all = [...new Set([...ops.flatMap((o) => (o.op === "edit" ? [o.stepId] : [])), ...added])];
      const result: RunResult = {
        ms: Math.round(performance.now() - started),
        steps: all.map((id) => {
          const s = stepOf(store.board, id);
          return { id, canvas: canvasOf(store.board, s.scene).name, n: numberOf(s) };
        }),
        problems: problemsIn(all),
        ...(logs.length && { log: logs }),
      };
      if (b.look)
        try {
          result.png = await sheet(all);
        } catch (e) {
          result.look = messageOf(e); // the drawing is done; only its picture is missing
        }
      return result;
    },
    "agent/show": (b) => {
      const here = store.board.steps.find((s) => s.id === human.stepId),
        canvas = b.canvas
          ? findCanvas(b.canvas)
          : (store.board.scenes.find((s) => s.id === here?.scene) ?? store.board.scenes[0]),
        list = stepsOf(canvas.id);
      const step = b.stepId
        ? stepOf(store.board, b.stepId)
        : b.step
          ? list[b.step - 1]
          : b.canvas
            ? list[b.play ? 0 : list.length - 1]
            : (here ?? list[0]);
      if (!step) throw new Problem(`"${canvas.name}" has ${list.length} steps.`);
      pages.mustBeOpen();
      const view = b.focus ? aimAt(store.board, b.focus, step.id) : null;
      pages.emit({ type: "show", stepId: step.id, view, play: b.play ?? null });
      return OK;
    },
    "agent/look": async ({ canvas, stepId, t = 1 }) => {
      if (canvas) return { png: await sheet(stepsOf(findCanvas(canvas).id).map((s) => s.id)) };
      const { id } = stepOf(store.board, stepId ?? "");
      return { png: await pages.picture({ type: "look", stepId: id, t }) };
    },
  };

  const summary = (): BoardSummary => {
    const here = store.board.steps.find((s) => s.id === human.stepId),
      current = here ?? store.board.steps[0];
    return {
      human: { ...human, canvasId: here?.scene ?? null },
      folders: store.board.folders,
      canvases: store.board.scenes,
      steps: store.board.steps.map(({ id, scene, name, dur, order, bends, elements }, i) => ({
        n: i + 1,
        id,
        canvas: scene,
        name,
        dur,
        order,
        bends,
        elements: live(elements).length,
      })),
      current: { id: current.id, elements: live(current.elements).map(brief) },
    };
  };
  return { routes, summary };
};
