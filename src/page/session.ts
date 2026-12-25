/**
 * This tab's side of the board: what is on the server, what is on the canvas, and keeping the two the same.
 * It lives outside React, because edits, answers from the server and drags all happen between renders.
 * @module
 */
import type { AppState, BinaryFiles, Collaborator, SocketId } from "@excalidraw/excalidraw/types";
import { mixView } from "../domain/anim.ts";
import { decide } from "../domain/decide.ts";
import { evolve } from "../domain/evolve.ts";
import type { Command, Event } from "../domain/language.ts";
import { stepsInFolder } from "../domain/queries.ts";
import { random } from "../domain/shapes.ts";
import type { Board, Box, El, Files, Point, Step, View } from "../domain/model.ts";
import type { AgentEvent, ServerEvent, ShowEvent } from "../wire/messages.ts";
import { answer } from "./answer.ts";
import { ME, post } from "./api.ts";
import {
  addFiles,
  boundsOf,
  boxesOf,
  canvasEl,
  copy,
  frame,
  fromExcalidraw,
  key,
  lookAt,
  pause,
  reuse,
  show,
  viewOf,
  type Excali,
} from "./drawing.ts";
import { keepStill, left, uncover, waitFor } from "./boot.ts";
import { trust } from "./embed.tsx";
import type { Show } from "./Player.tsx";

/** What the server sends a page that is opening: the steps in `bare` come without their elements. */
type FirstBoard = Board & { bare?: string[] };
/** The board that index.html asked for, or a new one. */
const freshBoard = async () => {
  const early = window.early;
  window.early = undefined;
  const res = await early?.catch(() => null);
  if (res?.ok) return res;
  return fetch(window.earlyUrl ?? "/api/board");
};
declare global {
  interface Window {
    early?: Promise<Response>;
    earlyUrl?: string;
  }
}

/** The bars take room from the canvas, so what fits is only known once they are there. */
const barsLaidOut = async () => {
  for (let i = 0; i < 120 && !document.querySelector("#root .top"); i++) await frame();
  await frame();
  await frame();
};

/** An agent's new steps, played in place. */
export type Watch = Show & { key: string };
/** What the session tells the page. Each of these sets one piece of React state. */
export interface Screen {
  doc: (doc: Board) => void;
  step: (id: string) => void;
  view: (view: View) => void;
  selection: (ids: string) => void;
  /** The connection dropped, or came back. */
  lost: (lost: boolean) => void;
  /** An agent changed this step, or the person has now seen it. */
  news: (stepId: string, isNew: boolean) => void;
  agent: (event: AgentEvent) => void;
  watch: (watch: Watch) => void;
  play: (show: Show) => void;
  error: (e: unknown) => void;
}
type Edits = Map<string, El>;

/** An agent never takes over the screen of someone who drew something this recently. */
const HANDS_OFF = 4000;
/** The rest of the board comes in pieces of this many steps, small enough that nobody notices. */
const PIECE = 40;
/** Room for Excalidraw's own controls around the drawing. */
const MARGIN = { x: 120, y: 156, top: 16 };

/**
 * Keeps one tab, its canvas and the server the same. What the person draws goes out in small patches; what
 * others do
 * comes in and is merged, except where the person is working right now.
 */
export class Session {
  /** The board as this tab knows it, with edits that have not been sent yet. */
  doc: Board = { folders: [], scenes: [], steps: [], files: {} };
  /** The step on the canvas. */
  cur: string | null = null;
  /** The page plays something full screen. */
  playing = false;
  /** Watch agents draw. */
  follow = true;
  /** Steps that are here without their elements, because the page opened before all of them had come. */
  private readonly bare = new Set<string>();
  /** The step that open() is on its way to. */
  private going: string | null = null;
  private readonly screen: Screen;
  private canvas: Excali | null = null;
  private ready = false;
  private build: string | null = null;
  /** The version of every element on the canvas that the server knows about. */
  private known = new Map<string, string>();
  /** Edits not sent yet, by step. */
  private readonly pending = new Map<string, Edits>();
  private sending = false;
  private sendTimer: number | undefined;
  private lastEdit = 0;
  private selection = "";
  private readonly files = new Set<string>();
  private cursorTimer: number | undefined;
  private glideFrame = 0;

  constructor(screen: Screen) {
    this.screen = screen;
  }
  /**
   * The canvas.
   *
   * @throws Error before Excalidraw has started.
   */
  get api(): Excali {
    if (!this.canvas) throw new Error("The canvas is not ready yet.");
    return this.canvas;
  }
  /** The step with this id, if it is there. */
  stepOf(id: string | null) {
    return this.doc.steps.find((s) => s.id === id);
  }
  /** The step on the canvas. */
  get step() {
    return this.stepOf(this.cur);
  }

  /* the board in this tab */
  private update(doc: Board) {
    this.doc = doc;
    trust(doc.steps);
    this.screen.doc(doc);
  }
  /** Show at once what a command will do, by the same rules the server follows. The caller sends it. */
  expect(command: Command) {
    this.happened(...decide(this.doc, command, random));
  }
  private happened(...events: Event[]) {
    this.update(events.reduce(evolve, this.doc));
  }
  private patch(stepId: string, elements: El[]) {
    this.happened({ type: "drawn", stepId, elements });
  }

  /* steps that came without their elements */
  private async fetchSteps(ids: string[]): Promise<Step[]> {
    const want = ids.filter((id) => this.bare.has(id)),
      came: Step[] = [];
    for (let i = 0; i < want.length; i += PIECE) {
      if (i) await pause(15);
      const res = await fetch(`/api/steps?ids=${want.slice(i, i + PIECE).join()}`);
      if (!res.ok) throw new Error("Part of the board could not be loaded. Reload the page.");
      came.push(...((await res.json()) as Step[]));
    }
    return came;
  }
  private fill(steps: Step[]) {
    const came = new Map(steps.filter((s) => this.bare.has(s.id)).map((s) => [s.id, s.elements]));
    if (!came.size) return;
    const full = (s: Step) => ({ ...s, elements: came.get(s.id) ?? s.elements });
    let doc: Board = { ...this.doc, steps: this.doc.steps.map((s) => (came.has(s.id) ? full(s) : s)) };
    for (const { id, elements: news } of this.doc.steps) {
      const elements = came.get(id);
      if (!elements) continue;
      this.bare.delete(id);
      // Edits that got here before the step itself did.
      const had = new Map(elements.map((e) => [e.id, e.version])),
        newer = news.filter((e) => (had.get(e.id) ?? -1) < e.version);
      if (newer.length) doc = evolve(doc, { type: "drawn", stepId: id, elements: newer });
    }
    this.update(doc);
    if (this.cur && came.has(this.cur)) this.merge(this.step?.elements ?? []);
  }
  private async need(ids: string[]) {
    this.fill(await this.fetchSteps(ids));
  }
  /** Fetches everything that is still missing: first the pictures in the sidebar, then the rest. */
  private async fillAll() {
    const last = new Set(new Map(this.doc.steps.map((s) => [s.scene, s.id])).values()),
      ids = [...this.bare];
    await this.need(ids.filter((id) => last.has(id)));
    await this.need(ids.filter((id) => !last.has(id)));
  }
  /** These steps with everything in them, as they are now. */
  async complete(list: Step[]) {
    await this.need(list.map((s) => s.id));
    return list.map((s) => this.stepOf(s.id) ?? s);
  }
  private matesOf(id: string) {
    const scene = this.stepOf(id)?.scene;
    return this.doc.steps.filter((s) => s.scene === scene);
  }

  /* sending what the person drew */
  private send = async () => {
    if (this.sending) return;
    this.sending = true;
    try {
      for (let next = this.pending.entries().next(); !next.done; next = this.pending.entries().next()) {
        const [stepId, edits] = next.value;
        this.pending.delete(stepId);
        try {
          await post("human", { client: ME, stepId, elements: [...edits.values()] });
        } catch (e) {
          // A TypeError means the server could not be reached: keep the edits and try again.
          if (!(e instanceof TypeError)) {
            this.screen.error(e);
            continue;
          }
          const newer = this.pending.get(stepId) ?? [];
          this.pending.set(stepId, new Map([...edits, ...newer]));
          setTimeout(this.send, 1500);
          return;
        }
      }
    } finally {
      this.sending = false;
    }
  };
  /** Wait until everything drawn so far has been sent. */
  async settle() {
    clearTimeout(this.sendTimer);
    do {
      await this.send();
      if (this.sending) await pause(30);
    } while (this.sending);
  }

  /* what is on the canvas */
  private freeSpace() {
    const { clientWidth: W, clientHeight: H } = canvasEl();
    return { W, H };
  }
  /** The view that shows a box in the space Excalidraw's own controls leave free. */
  private viewFor(b: Box, most: number): View {
    const { W, H } = this.freeSpace(),
      fits = Math.min((W - MARGIN.x) / (b.width || 1), (H - MARGIN.y) / (b.height || 1)),
      z = Math.min(most, Math.max(0.1, fits));
    return {
      z,
      x: W / 2 / z - b.x - b.width / 2,
      y: (H + MARGIN.top) / 2 / z - b.y - b.height / 2,
    };
  }
  private fit(scene: string) {
    const steps = this.doc.steps.filter((s) => s.scene === scene);
    if (boundsOf(steps)) lookAt(this.api, this.viewFor(boxesOf(steps)[scene], 1.5));
  }
  /** The first look at the board: as it was before a reload, or the whole canvas. */
  private async settleIn() {
    if (!this.step) return;
    if (left?.view && left.step === this.step.id) lookAt(this.api, left.view);
    else this.fit(this.step.scene);
    const pictures = this.step.elements.flatMap((e) => {
      const src = e.fileId && !e.isDeleted && this.doc.files[e.fileId]?.dataURL;
      return typeof src === "string" ? src : [];
    });
    for (const src of new Set(pictures)) waitFor(Object.assign(new Image(), { src }).decode());
    await uncover();
  }
  /** Move the person's own view smoothly. */
  private glide(box: Box) {
    const { W, H } = this.freeSpace(),
      from = viewOf(this.api.getAppState()),
      to = this.viewFor(box, 2.5),
      t0 = performance.now();
    cancelAnimationFrame(this.glideFrame);
    const tick = () => {
      const t = Math.min(1, (performance.now() - t0) / 900);
      lookAt(this.api, mixView(from, to, t, W, H));
      if (t < 1) this.glideFrame = requestAnimationFrame(tick);
    };
    tick();
  }
  /** Put a step on the canvas. */
  private load(id: string | null) {
    const s = this.stepOf(id) ?? this.doc.steps[0];
    if (!s) return;
    const was = this.step?.scene;
    this.cur = s.id;
    this.screen.step(s.id);
    sessionStorage.setItem("step", s.id);
    this.known = new Map(s.elements.map((e) => [e.id, key(e)]));
    show(this.api, copy(s.elements), {
      selectedElementIds: {},
      selectedGroupIds: {},
      editingGroupId: null,
    });
    if (was && was !== s.scene) this.fit(s.scene);
    this.api.history.clear();
    this.screen.news(s.id, false);
    this.tellPresence([]);
  }
  /** Go to a step, after sending what was drawn in this one. */
  async open(id: string) {
    this.going = id;
    await this.settle();
    try {
      await this.complete(this.matesOf(id));
    } catch (e) {
      return this.screen.error(e);
    }
    if (this.going === id) this.load(id);
  }
  /** Open a step the server has just made, as soon as it gets here. */
  async arrive(id: string) {
    this.going = id;
    for (let i = 0; i < 80 && !this.stepOf(id); i++) await pause(25);
    this.load(id);
  }
  /** Where a point of the page is in the drawing. Without one, the middle of the screen. */
  spotAt(p?: Point): Point {
    const { W, H } = this.freeSpace(),
      v = viewOf(this.api.getAppState()),
      [x, y] = p ?? [W / 2, H / 2];
    return [x / v.z - v.x, y / v.z - v.y];
  }
  private tellPresence(selection: string[]) {
    if (this.cur) post("presence", { stepId: this.cur, selection }).catch(() => {});
  }

  /** Excalidraw calls this after every change on the canvas, also for our own. */
  changed = (state: AppState, files: BinaryFiles) => {
    if (!this.ready || !this.cur) return;
    this.screen.view(viewOf(state));
    this.keepEdits(this.cur);
    this.keepFiles(files);
    const selection = Object.keys(state.selectedElementIds)
      .filter((id) => state.selectedElementIds[id])
      .join();
    if (selection === this.selection) return;
    this.selection = selection;
    this.screen.selection(selection);
    this.tellPresence(selection ? selection.split(",") : []);
  };
  private keepEdits(stepId: string) {
    const edits: El[] = [];
    for (const e of fromExcalidraw(this.api.getSceneElementsIncludingDeleted())) {
      if (this.known.get(e.id) === key(e)) continue;
      this.known.set(e.id, key(e));
      // Something drawn and thrown away before it was ever saved is nobody's business.
      if (e.isDeleted && !this.step?.elements.some((x) => x.id === e.id)) continue;
      edits.push(structuredClone(e));
    }
    if (!edits.length) return;
    this.lastEdit = Date.now();
    this.patch(stepId, edits);
    this.pending.set(
      stepId,
      new Map([...(this.pending.get(stepId) ?? []), ...edits.map((e) => [e.id, e] as const)]),
    );
    clearTimeout(this.sendTimer);
    this.sendTimer = window.setTimeout(this.send, 40);
  }
  private keepFiles(files: BinaryFiles) {
    const fresh = Object.values(files).filter((f) => !this.files.has(f.id));
    if (!fresh.length) return;
    for (const f of fresh) this.files.add(f.id);
    post("files", { files: Object.fromEntries(fresh.map((f) => [f.id, { ...f }])) }).catch(this.screen.error);
  }

  /* what others do */
  /** Bring edits by others onto the canvas, except where the person is working right now. */
  private merge(els: El[]) {
    const state = this.api.getAppState(),
      busy = new Set([
        state.editingTextElement?.id,
        state.newElement?.id,
        state.resizingElement?.id,
        ...(state.selectedElementsAreBeingDragged ? Object.keys(state.selectedElementIds) : []),
      ]);
    const mine = this.cur ? this.pending.get(this.cur) : undefined,
      all = new Map(fromExcalidraw(this.api.getSceneElementsIncludingDeleted()).map((e) => [e.id, e]));
    let changed = false;
    for (const e of els) {
      const here = all.get(e.id);
      if (busy.has(e.id) || mine?.has(e.id) || (here && here.version >= e.version)) continue;
      all.set(e.id, { ...e });
      this.known.set(e.id, key(e));
      changed = true;
    }
    if (changed) show(this.api, [...all.values()]);
  }
  private onPatch(stepId: string, elements: El[], from?: string) {
    const mine = this.pending.get(stepId),
      had = new Map(this.stepOf(stepId)?.elements.map((e) => [e.id, e.version]));
    const news = elements.filter(
      (e) => !(from === ME && mine?.has(e.id)) && (had.get(e.id) ?? 0) <= e.version,
    );
    this.patch(stepId, news);
    if (stepId === this.cur) this.merge(elements);
  }
  private async onSteps({ folders, scenes, steps: sent }: Extract<ServerEvent, { type: "steps" }>) {
    const here = new Map(this.doc.steps.map((s) => [s.id, s])),
      steps = sent.flatMap((s) => (typeof s === "string" ? (here.get(s) ?? []) : s));
    if (steps.length < sent.length) return this.pull(); // something was missed on the way
    const there = new Set(steps.map((s) => s.id));
    for (const id of this.bare) if (!there.has(id)) this.bare.delete(id);
    for (const s of sent) if (typeof s !== "string") this.bare.delete(s.id);
    const was = this.doc.steps.findIndex((s) => s.id === this.cur),
      scene = this.doc.steps[was]?.scene;
    this.update({
      ...this.doc,
      folders,
      scenes,
      steps: reuse(this.doc.steps, steps).map((s) => {
        const mine = this.pending.get(s.id);
        if (!mine) return s;
        return { ...s, elements: [...s.elements.filter((e) => !mine.has(e.id)), ...mine.values()] };
      }),
    });
    const s = steps.find((x) => x.id === this.cur);
    if (s) return this.merge(s.elements);
    // The step on screen is gone: open its neighbour, in the same canvas if there is one.
    const near = steps[Math.min(Math.max(0, was - 1), steps.length - 1)];
    const next = near.scene === scene ? near : (steps.find((x) => x.scene === scene) ?? near);
    await this.complete(this.matesOf(next.id));
    this.load(next.id);
  }
  private onFiles(files: Files) {
    for (const id of Object.keys(files)) this.files.add(id);
    addFiles(this.api, files);
    this.happened({ type: "files-added", files });
  }
  private async onAgent(m: AgentEvent) {
    this.screen.agent(m);
    if (this.follow && m.steps.length) {
      if (!(await this.watchAgent(m))) this.screen.news(m.stepId, true);
    } else if (m.stepId === this.cur) this.agentCursor(m.touched);
    else this.screen.news(m.stepId, true);
  }
  /** Play an agent's new steps right here, then leave the last one open for editing. */
  private async watchAgent(m: AgentEvent) {
    const state = this.api.getAppState(),
      working = state.editingTextElement || state.newElement || state.selectedElementsAreBeingDragged;
    if (working || this.playing || Date.now() - this.lastEdit < HANDS_OFF) return false;
    const scene = this.stepOf(m.steps[0])?.scene;
    if (!scene) return false;
    const list = await this.complete(this.matesOf(m.steps[0])),
      last = list.findLast((s) => m.steps.includes(s.id));
    await this.open(last?.id ?? m.steps[0]);
    this.screen.watch({
      key: m.id,
      list,
      start: list.findIndex((s) => s.id === m.steps[0]),
      auto: true,
    });
    return true;
  }
  private async onShow(m: ShowEvent) {
    const s = this.stepOf(m.stepId);
    if (this.playing || !s) return;
    if (s.id !== this.cur) await this.open(s.id);
    else await this.settle();
    const mates = this.matesOf(s.id),
      folder = this.doc.scenes.find((x) => x.id === s.scene)?.folder;
    if (m.play === "folder" && folder)
      this.screen.play({
        list: await this.complete(stepsInFolder(this.doc, folder)),
        start: 0,
        auto: true,
      });
    else if (m.play) {
      const only = m.play === "step",
        at = mates.findIndex((x) => x.id === s.id);
      this.screen.watch({
        key: crypto.randomUUID(),
        list: only ? mates.slice(0, at + 1) : mates,
        start: only ? at : 0,
        auto: true,
      });
    } else {
      const box = m.view ?? boxesOf(mates)[s.scene];
      setTimeout(() => this.glide(box), 80);
    }
  }
  /** Show for a moment what an agent just touched. */
  private agentCursor(ids: string[]) {
    const touched = this.step?.elements.filter((e) => ids.includes(e.id)) ?? [],
      e = touched.find((x) => !x.containerId) ?? touched[0];
    if (!e) return;
    const agent: Collaborator = {
      username: "Agent",
      color: { background: "#ff9f5a", stroke: "#ff9f5a" },
      pointer: { x: e.x + e.width / 2, y: e.y + e.height, tool: "pointer" },
      selectedElementIds: Object.fromEntries(ids.map((id) => [id, true])),
    };
    this.api.updateScene({ collaborators: new Map([["agent" as SocketId, agent]]) });
    clearTimeout(this.cursorTimer);
    this.cursorTimer = window.setTimeout(() => this.api.updateScene({ collaborators: new Map() }), 5000);
  }

  /* the connection */
  /** Fetches the whole board. */
  private pull = async () => {};
  private pulling = false;
  /** Something happened while the board was on its way, so it may already be old. */
  private missed = false;
  /** Which version of the board came last. */
  private version = 0;
  /** Starts following the server. Returns what stops it again. */
  connect(api: Excali) {
    this.canvas = api;
    let closed = false,
      first = true;
    this.pull = async () => {
      this.pulling = true;
      await document.fonts.ready;
      let came: FirstBoard;
      do {
        this.missed = false;
        const res = await freshBoard();
        came = (await res.json()) as FirstBoard;
        this.version = Number(res.headers.get("x-version"));
        if (closed) return;
      } while (this.missed);
      this.pulling = false;
      window.earlyUrl = undefined; // from now on the whole board, all at once
      const { bare = [], ...board } = came;
      this.bare.clear();
      for (const id of bare) this.bare.add(id);
      this.update(board);
      for (const id of Object.keys(board.files)) this.files.add(id);
      addFiles(api, board.files);
      this.load(this.cur ?? sessionStorage.getItem("step") ?? localStorage.getItem("step"));
      if (first)
        barsLaidOut()
          .then(() => this.settleIn())
          .then(() => this.fillAll())
          .catch(this.screen.error);
      first = false;
      this.ready = true;
    };
    // The board does not wait for the connection. Once that is there, we check that nothing happened in between.
    let opened = false;
    const begun = this.pull().catch(this.screen.error);
    const catchUp = async () => {
      if (!opened) {
        opened = true;
        const now = Number(await (await fetch("/api/version")).text());
        await begun;
        if (this.version >= now) return;
      }
      await this.settle();
      await this.pull();
    };
    const events = new EventSource("/api/events?v=2");
    events.onopen = () => {
      this.screen.lost(false);
      catchUp().catch(this.screen.error);
    };
    events.onerror = () => this.screen.lost(true);
    events.onmessage = (e: MessageEvent<string>) => {
      const m = JSON.parse(e.data) as ServerEvent;
      Promise.resolve(this.receive(m)).catch(this.screen.error);
    };
    const forget = keepStill(() => (this.ready ? viewOf(api.getAppState()) : null));
    return () => {
      forget();
      closed = true;
      events.close();
    };
  }
  private async receive(m: ServerEvent) {
    if (m.type === "build") {
      const old = this.build;
      this.build = m.build;
      if (old && old !== m.build) {
        await this.settle();
        location.reload();
      }
      return;
    }
    // Questions can be answered from the start; news only makes sense once the board is here.
    if (m.type === "sheet" || m.type === "look" || m.type === "mermaid") {
      if (!m.reply) return;
      const about = m.type === "sheet" ? m.steps : m.type === "look" ? [m.stepId] : [];
      await this.complete(about.flatMap((id) => this.matesOf(id)));
      await answer(m, m.reply, this.doc);
      return;
    }
    if (this.pulling) this.missed = true;
    if (!this.ready) return;
    if (m.type === "patch") this.onPatch(m.stepId, m.elements, m.from);
    else if (m.type === "steps") await this.onSteps(m);
    else if (m.type === "files") this.onFiles(m.files);
    else if (m.type === "takes") this.update({ ...this.doc, takes: m.takes });
    else if (m.type === "show") await this.onShow(m);
    else await this.onAgent(m);
  }
}
