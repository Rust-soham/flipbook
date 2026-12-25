/**
 * The page: Excalidraw in the middle, our own bars around it, and the session that connects them.
 * @module
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import { live } from "../domain/anim.ts";
import type { StepOptions } from "../domain/language.ts";
import { pathOf, prevOf, stepsInFolder } from "../domain/queries.ts";
import { messageOf } from "../domain/problem.ts";
import type { Board, Step, Take, View } from "../domain/model.ts";
import type { AgentEvent } from "../wire/messages.ts";
import { post } from "./api.ts";
import { CameraFrame } from "./CameraFrame.tsx";
import { Directory, type Named } from "./Directory.tsx";
import { bounds, canvasEl, LOOK, select, type Excali } from "./drawing.ts";
import { editingEmbed, validate } from "./embed.tsx";
import { MediaForm } from "./MediaForm.tsx";
import { AgentToast, Toast, VideoToast } from "./Notices.tsx";
import { Player, type Show } from "./Player.tsx";
import { Session, type Watch } from "./session.ts";
import { StepBar } from "./StepBar.tsx";
import { Strip } from "./Strip.tsx";
import { Timing } from "./Timing.tsx";
import { TopBar } from "./TopBar.tsx";
import { Trails } from "./Trails.tsx";
import { useMedia } from "./useMedia.ts";
import { useVideoExport } from "./useVideoExport.ts";

/** An on/off choice this browser remembers. */
const useKept = (name: string) => {
  const [on, setOn] = useState(() => localStorage.getItem(name) !== "off");
  const keep = (v: boolean) => {
    setOn(v);
    localStorage.setItem(name, v ? "on" : "off");
  };
  return [on, keep] as const;
};
type Change = Partial<Pick<Step, "name" | "dur" | "order">> & { timing?: null };

/** The whole page. */
export function App() {
  const [doc, setDoc] = useState<Board | null>(null),
    [cur, setCur] = useState<string | null>(null),
    [api, setApi] = useState<Excali | null>(null),
    [view, setView] = useState<View>({ x: 0, y: 0, z: 1 }),
    [selection, setSelection] = useState(""),
    [lost, setLost] = useState(false),
    [error, setError] = useState<string | null>(null),
    /* agents */
    [agentOn, setAgentOn] = useState<Record<string, boolean>>({}),
    [agentDid, setAgentDid] = useState<AgentEvent | null>(null),
    [follow, setFollow] = useKept("follow"),
    /* playing */
    [play, setPlay] = useState<Show | null>(null),
    [watch, setWatch] = useState<Watch | null>(null),
    [scrubbing, setScrubbing] = useState(false),
    /* what is open */
    [side, setSide] = useKept("side"),
    [bar, setBar] = useKept("bar"),
    [timing, setTiming] = useState(false),
    [naming, setNaming] = useState<string | null>(null),
    [dropped, setDropped] = useState<{ undo: string; what: "step" | "scene" } | null>(null);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({}).current;
  const later = (name: string, ms: number, f: () => void) => {
    clearTimeout(timers[name]);
    timers[name] = setTimeout(f, ms);
  };
  const fail = (e: unknown) => {
    setError(messageOf(e));
    later("error", 5000, () => setError(null));
  };
  const [session] = useState(
    () =>
      new Session({
        doc: setDoc,
        step: setCur,
        view: (v) => setView((o) => (o.x === v.x && o.y === v.y && o.z === v.z ? o : v)),
        selection: setSelection,
        lost: setLost,
        news: (id, isNew) => setAgentOn((a) => ({ ...a, [id]: isNew })),
        agent: setAgentDid,
        watch: setWatch,
        play: setPlay,
        error: fail,
      }),
  );
  session.playing = !!play;
  session.follow = follow;
  useEffect(() => (api ? session.connect(api) : undefined), [api]);
  const media = useMedia(session, api, fail),
    { video, exportVideo, closeVideo } = useVideoExport(session);

  /* what is on screen */
  const steps = doc?.steps ?? [],
    at = steps.findIndex((s) => s.id === cur),
    step: Step | undefined = steps[at],
    scene = doc?.scenes.find((s) => s.id === step?.scene),
    folder = doc?.folders.find((f) => f.id === scene?.folder) ?? null,
    takes = doc?.takes ?? {},
    mine = useMemo(() => steps.filter((s) => s.scene === scene?.id), [doc?.steps, scene?.id]),
    prev = useMemo(() => (step ? prevOf(steps, at) : []), [doc?.steps, at]),
    selected = useMemo(() => new Set(selection ? selection.split(",") : []), [selection]);
  /** Everything the audience would see: the folder if the canvas is in one. */
  const whole = folder ? stepsInFolder(session.doc, folder.id) : mine;
  const custom =
    !!step &&
    Object.keys(step.timing).some((id) => live([...step.elements, ...prev]).some((e) => e.id === id));
  /** Nothing else is using the canvas, so the camera frame and the paths may show. */
  const calm = !play && !watch && !scrubbing;
  useEffect(() => {
    for (const e of document.querySelectorAll(".step[aria-current=step],.item[aria-current=true]"))
      e.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [cur, steps.length]);

  /* changes that go to the server; everything drawn goes first */
  const act =
    <A extends unknown[]>(f: (...args: A) => Promise<unknown>) =>
    async (...args: A) => {
      try {
        await session.settle();
        await f(...args);
      } catch (e) {
        fail(e);
      }
    };
  const addStep = act(async () =>
    session.arrive((await post("step/add", { afterId: session.cur ?? undefined })).id),
  );
  const addScene = act(async (into: string | null) => {
    const last = session.doc.scenes.findLast((s) => s.folder === into),
      made = await post("scene/add", { afterId: last?.id, folder: into });
    await session.arrive(made.stepId);
    setNaming(made.id);
  });
  const addFolder = act(async (parent: string | null) =>
    setNaming((await post("folder/add", { parent })).id),
  );
  const drop = (what: "step" | "scene") =>
    act(async (id: string) => {
      const { undo } = await post(`${what}/remove`, { id });
      setDropped({ undo, what });
      later("dropped", 12_000, () => setDropped(null));
    });
  const restore = act(async () => {
    if (!dropped) return;
    setDropped(null);
    await session.arrive((await post("restore", { id: dropped.undo })).stepId);
  });
  const undoAgent = act(async (id: string) => {
    const { kept } = await post("undo-agent", { id });
    setAgentDid(null);
    if (kept) fail(new Error("Undone, except for the parts you had already changed."));
  });

  /* changes that show at once, by the same rules the server follows, and are sent after */
  const setName = (kind: Named, id: string, name: string) => {
    if (kind === "scene") session.expect({ type: "set-canvas", id, set: { name } });
    else session.expect({ type: "set-folder", id, set: { name } });
  };
  const rename = (kind: Named, id: string, name: string) => {
    setNaming(null);
    const list = kind === "scene" ? session.doc.scenes : session.doc.folders;
    if (name === list.find((x) => x.id === id)?.name) return;
    setName(kind, id, name);
    post(`${kind}/set`, { id, name }).catch(fail);
  };
  const title = (id: string, name: string) => {
    setName("scene", id, name);
    later(`title ${id}`, 250, () => post("scene/set", { id, name }).catch(fail));
  };
  const unsent = useRef<Record<string, Change>>({}).current;
  const change = (id: string, set: Change) => {
    session.expect({ type: "set-step", id, set });
    unsent[id] = { ...unsent[id], ...set };
    later(`step ${id}`, 200, () => {
      post("step/set", { id, ...unsent[id] }).catch(fail);
      delete unsent[id];
    });
  };
  const setStep = (id: string, set: StepOptions) => {
    session.expect({ type: "set-step", id, set });
    post("step/set", { id, ...set }).catch(fail);
  };
  /** Around the selection if there is one, otherwise the middle of what is on screen; always 16:9. */
  const addCamera = (s: Step) => {
    const picked = live(s.elements).filter((e) => selected.has(e.id)),
      W = canvasEl().clientWidth / view.z,
      H = canvasEl().clientHeight / view.z;
    let cx = W / 2 - view.x,
      cy = H / 2 - view.y,
      width = Math.min(W, (H * 16) / 9) * 0.6;
    if (picked.length) {
      const [left, top, right, bottom] = bounds(picked);
      cx = (left + right) / 2;
      cy = (top + bottom) / 2;
      width = Math.max(right - left + 100, ((bottom - top + 100) * 16) / 9);
    }
    const height = (width * 9) / 16;
    setStep(s.id, { camera: { x: cx - width / 2, y: cy - height / 2, width, height } });
  };
  const saveTake = async (key: string, take: Take) => {
    await post("take", { key, take });
    session.expect({ type: "set-take", key, take });
  };

  /* playing */
  const start = async (show: Show) => {
    try {
      await session.settle();
      setPlay({ ...show, list: await session.complete(show.list) });
    } catch (e) {
      fail(e);
    }
  };
  const playAll = (what: "scene" | "folder") => {
    const id = what === "folder" ? folder?.id : scene?.id;
    start({ list: what === "folder" ? whole : mine, start: 0, auto: true, takeKey: id });
  };
  const takeKey = play?.takeKey;
  const stop = useCallback(() => setPlay(null), []);

  return (
    <div className="shell">
      {doc && side && (
        <Directory
          doc={doc}
          scene={scene?.id}
          agentOn={agentOn}
          naming={naming}
          setNaming={setNaming}
          onOpen={(id) => {
            const first = steps.find((s) => s.scene === id);
            if (first && id !== scene?.id) session.open(first.id);
          }}
          onNew={addScene}
          onFolder={addFolder}
          onRename={rename}
          onMove={(id, set) => {
            session.expect({ type: "set-canvas", id, set });
            post("scene/set", { id, ...set }).catch(fail);
          }}
          onMoveFolder={(id, set) => {
            session.expect({ type: "set-folder", id, set });
            post("folder/set", { id, ...set }).catch(fail);
          }}
          onDelete={drop("scene")}
          onUnfolder={(id) => post("folder/remove", { id }).catch(fail)}
          onPlay={(id) => start({ list: stepsInFolder(session.doc, id), start: 0, auto: true, takeKey: id })}
          onHide={() => setSide(false)}
        />
      )}
      <div className="app">
        {step && scene && (
          <TopBar
            scene={scene}
            folder={folder}
            path={pathOf(session.doc, folder?.id).map((f) => f.name || "Untitled folder")}
            voice={{ scene: !!takes[scene.id], folder: !!folder && !!takes[folder.id] }}
            sideOpen={side}
            follow={follow}
            exporting={!!video && video.is !== "failed"}
            onShowSide={() => setSide(true)}
            onName={(name) => title(scene.id, name)}
            onFollow={() => setFollow(!follow)}
            onExport={(what) =>
              what === "folder" && folder
                ? exportVideo(whole, folder.id, folder.name)
                : exportVideo(mine, scene.id, scene.name)
            }
            onPlay={playAll}
            onPresent={() =>
              start({
                list: whole,
                start: Math.max(0, whole.indexOf(step)),
                auto: false,
                takeKey: folder?.id ?? scene.id,
              })
            }
          />
        )}
        <div className="canvas">
          <Excalidraw
            validateEmbeddable={validate}
            renderEmbeddable={editingEmbed}
            renderTopRightUI={() => (
              <button
                className="ghost addmedia"
                aria-expanded={!!media.adding}
                onClick={() => media.setAdding(media.adding ? null : { url: "" })}
              >
                GIF or video
              </button>
            )}
            handleKeyboardGlobally={!play}
            autoFocus
            excalidrawAPI={setApi}
            onChange={(_, state, files) => session.changed(state, files)}
            theme="dark"
            initialData={{ appState: LOOK }}
            UIOptions={{
              canvasActions: { loadScene: false, changeViewBackgroundColor: false, toggleTheme: false },
            }}
          />
          {step && prev.length > 0 && calm && (
            <Trails
              prev={prev}
              step={step}
              view={view}
              onBend={(id, by) => setStep(step.id, { bends: { [id]: by } })}
            />
          )}
          {step?.camera && calm && (
            <CameraFrame
              key={step.id}
              box={step.camera}
              view={view}
              onSet={(box) => setStep(step.id, { camera: box })}
              onClear={() => setStep(step.id, { camera: null })}
            />
          )}
          {doc && watch && !play && (
            <Player {...watch} key={watch.key} inline files={doc.files} onClose={() => setWatch(null)} />
          )}
          {doc && timing && step && !play && (
            <Timing
              key={step.id}
              prev={prev}
              step={step}
              files={doc.files}
              view={view}
              selected={selected}
              onSelect={(ids) => select(session.api, ids)}
              onTiming={(slots) => setStep(step.id, { timing: slots })}
              onBusy={setScrubbing}
            />
          )}
          {media.adding && (
            <MediaForm
              adding={media.adding}
              onChange={media.setAdding}
              onLink={media.addLink}
              onFiles={media.addFiles}
            />
          )}
          {media.busy && (
            <Toast plain>
              <span>Adding media</span>
            </Toast>
          )}
          {dropped && (
            <Toast plain>
              <span>{dropped.what === "scene" ? "Canvas" : "Step"} deleted</span>
              <button onClick={restore}>Undo</button>
            </Toast>
          )}
          {video && <VideoToast video={video} onClose={closeVideo} />}
          {lost && (
            <div className="lost" role="status">
              Reconnecting. Your drawing is kept in this tab.
            </div>
          )}
          {error && (
            <div className="lost" role="alert">
              {error}
            </div>
          )}
          {/* Not over the drawing while it plays. */}
          {agentDid && !watch && (
            <AgentToast
              event={agentDid}
              onGo={
                agentDid.stepId === cur
                  ? undefined
                  : () => {
                      session.open(agentDid.stepId);
                      setAgentDid(null);
                    }
              }
              onUndo={() => undoAgent(agentDid.id)}
              onKeep={() => setAgentDid(null)}
            />
          )}
        </div>
        {step && (
          <StepBar
            step={step}
            n={mine.indexOf(step) + 1}
            of={mine.length}
            open={bar}
            custom={custom}
            timing={timing}
            onOpen={(open) => {
              setBar(open);
              if (!open) setTiming(false);
            }}
            onChange={(o) => change(step.id, o)}
            onTiming={() => setTiming(!timing)}
            onCamera={() => (step.camera ? setStep(step.id, { camera: null }) : addCamera(step))}
            onDelete={steps.length > 1 ? () => drop("step")(step.id) : undefined}
          />
        )}
        {doc && bar && (
          <Strip
            steps={mine}
            files={doc.files}
            cur={cur}
            agentOn={agentOn}
            onOpen={(id) => session.open(id)}
            onPreview={(i) => start({ list: mine, start: i, auto: false, once: true })}
            onAdd={addStep}
          />
        )}
        {doc && play && (
          <Player
            {...play}
            files={doc.files}
            take={takeKey ? takes[takeKey] : undefined}
            onTake={takeKey ? (take) => saveTake(takeKey, take) : undefined}
            onClose={stop}
          />
        )}
      </div>
    </div>
  );
}
