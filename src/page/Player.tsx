/**
 * Playing steps: the clock, the camera, the voice, and the controls around them.
 * @module
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CUT, fitView, mixView, reel, schedule, type Plan } from "../domain/anim.ts";
import { pointer } from "../domain/pointer.ts";
import { poses } from "../domain/pose.ts";
import { messageOf } from "../domain/problem.ts";
import type { Files, Point, Step, Take } from "../domain/model.ts";
import { boxesOf, clock } from "./drawing.ts";
import { Film, type Screen } from "./Film.tsx";
import { Recording, whyNoMicrophone } from "./recording.ts";
import { needs, prepare, ready } from "./shapes.ts";

/** What to play. */
export interface Show {
  list: Step[];
  start: number;
  /** Move on by itself. */
  auto: boolean;
  /** Only this one step, then close. */
  once?: boolean;
  /** The canvas or folder a voice recording of this belongs to. */
  takeKey?: string;
}
interface Props extends Show {
  files: Files;
  /** Inside the page while an agent draws, instead of full screen. */
  inline?: boolean;
  take?: Take;
  onTake?: (take: Take) => Promise<void>;
  onClose: () => void;
}
/** Where playback is, between frames. Kept outside React, because it changes far too often to render. */
interface Head {
  i: number;
  /** How long the current step has been playing, in ms. Below zero while the canvas before it fades. */
  at: number;
  /** When the last frame was. */
  then: number;
  done: boolean;
  scene: string | null;
  /** This step starts by fading out the canvas before it. */
  cut: boolean;
  /** The step after this one that is ready to go. */
  ahead?: number;
  /** Draw again although nothing moved. */
  fresh?: boolean;
  voice: boolean;
  rec: Recording | null;
  /** Where on screen the pointer is, and where it was when this step began. */
  hand: Point | null;
  rest: Point | null;
}

/** A breath before the first step, and the longest a single frame may move things on, in ms. */
const LEAD = -250,
  LATE = 50;
/** Playback on its own canvas. Full screen, or inside the page while an agent draws. */
export function Player({ list, files, start, auto, once, inline, take, takeKey, onTake, onClose }: Props) {
  const [screen, setScreen] = useState<Screen | null>(null),
    [i, setI] = useState(start),
    [playing, setPlaying] = useState(auto),
    [idle, setIdle] = useState(false),
    [caps, setCaps] = useState(true),
    [rec, setRec] = useState<Recording | null>(null),
    [voice, setVoice] = useState(!!take && auto && !once && !inline),
    [note, setNote] = useState<string | null>(null),
    stage = useRef<HTMLDivElement>(null),
    audio = useRef<HTMLAudioElement>(null);
  const film = useMemo(() => reel(list, boxesOf(list)), [list]),
    end = list.length - 1,
    plans = useMemo(() => new Map<number, Plan>(), [film]),
    planOf = (n: number) => {
      const known = plans.get(n) ?? schedule(film[n].prev, film[n].step);
      plans.set(n, known);
      return known;
    };
  const marks = useMemo(
      () =>
        take
          ? take.marks
              .map((m) => ({ i: list.findIndex((s) => s.id === m.step), at: m.at }))
              .filter((m) => m.i >= 0)
          : [],
      [take, list],
    ),
    missing = take ? list.length - new Set(marks.map((m) => m.i)).size : 0;
  const s = useRef<Head>({
    i: start,
    at: LEAD,
    then: 0,
    done: false,
    scene: null,
    cut: false,
    voice,
    rec,
    hand: null,
    rest: null,
  }).current;
  s.voice = voice;
  s.rec = rec;
  const to = useCallback(
    (n: number, skip = false) => {
      s.cut = !skip && list[n].scene !== list[s.i].scene;
      s.rest = s.hand;
      s.i = n;
      s.at = skip ? 1e7 : s.cut ? -CUT : 0;
      s.done = false;
      setHoles(null);
      setI(n);
      if (s.rec && !skip) s.rec.mark(list[n].id);
    },
    [list, s],
  );
  const seek = (n: number) => {
    const m = marks.find((x) => x.i === n) ?? marks.find((x) => x.i > n);
    if (m && audio.current) audio.current.currentTime = m.at / 1000 + 0.01;
  };
  const [holes, setHoles] = useState<string | null>(null); // clicks advance the story, except on a video or embed, which gets them itself
  const punch = () => {
    if (!stage.current || inline) return;
    const o = stage.current.getBoundingClientRect();
    const l = [...stage.current.querySelectorAll("[data-live]")]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 8 && r.height > 8);
    setHoles(
      l.length
        ? `path(evenodd, "M0 0H${o.width}V${o.height}H0Z${l.map((r) => `M${r.x - o.x} ${r.y - o.y}h${r.width}v${r.height}h${-r.width}Z`).join("")}")`
        : null,
    );
  };
  const next = useCallback(() => {
    if (s.voice) return seek(Math.min(end, s.i + 1));
    if (!s.done) return to(s.i, true);
    if (s.i < end) to(s.i + 1);
  }, [end, s, to, marks]);
  const back = useCallback(() => {
    if (s.rec) return;
    if (s.voice) return seek(Math.max(0, s.i - 1));
    to(Math.max(0, s.i - 1), true);
  }, [s, to, marks]);
  useEffect(() => {
    if (!screen) return;
    s.fresh = true;
    const re = () => {
      s.fresh = true;
    };
    addEventListener("resize", re);
    return () => removeEventListener("resize", re);
  }, [screen]);
  // Draw every shape before its turn comes: this step's first, then the ones after it.
  useEffect(() => {
    let gone = false;
    (async () => {
      const order = list
        .map((_, n) => n)
        .sort((a, b) => Number(a < i) - Number(b < i) || Math.abs(a - i) - Math.abs(b - i));
      for (const n of order) {
        if (gone) return;
        await prepare(needs(planOf(n)), files, () => gone);
        if (n === s.i) s.fresh = true;
      }
    })().catch((e) => setNote(`Some shapes could not be drawn: ${messageOf(e)}`));
    return () => {
      gone = true;
    };
  }, [film, i, files]);
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    if (voice && playing) a.play().catch(() => setNote("Press Play to start the sound."));
    else a.pause();
  }, [voice, playing, screen]);
  useEffect(() => {
    if (!screen) return;
    let raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      // A late frame plays on from where it was: a short pause is easier on the eye than a jump.
      const passed = s.then ? Math.max(0, Math.min(LATE, now - s.then)) : 0;
      s.then = now;
      const sound = voice ? audio.current : null,
        T = sound ? sound.currentTime * 1000 : 0,
        m = sound ? (marks.findLast((x) => x.at <= T) ?? marks[0]) : null;
      if (m && m.i !== s.i) return to(m.i);
      const f = film[s.i];
      if (s.i !== i) return; // the page still has to catch up
      const plan = planOf(i),
        [W, H] = screen.size(),
        prepared = (n: number) =>
          ready(needs(planOf(n))) && screen.ahead(film[n].step.elements, fitView(film[n].to, W, H)),
        set = s.at > 0 || prepared(i),
        leaving = s.scene !== null && s.scene !== f.step.scene;
      if (sound) s.at = T - (m?.at ?? 0) - (s.cut ? CUT : 0);
      else if (set) s.at += passed;
      else if (leaving && s.at < 0) s.at = Math.min(-1, s.at + passed);
      const el = s.at;
      if (s.scene !== f.step.scene) {
        // new canvas: fade the old drawing out, then start clean
        if (leaving && el < -150) {
          stage.current?.style.setProperty("opacity", `${Math.max(0, (-150 - el) / (CUT - 150))}`);
          return;
        }
        s.scene = f.step.scene;
        s.fresh = true;
        stage.current?.style.setProperty("opacity", "1");
      }
      if (!s.done || s.fresh) {
        const [from, z] = [fitView(f.from, W, H), fitView(f.to, W, H)],
          seen = (ms: number) => (f.pan && ms < f.cam ? mixView(from, z, Math.max(0, ms) / f.cam, W, H) : z);
        const t = Math.max(0, Math.min(1, el / f.step.dur));
        // it comes in from below, like a hand
        const hand = pointer(f.step, plan, Math.max(0, el), s.rest ?? [W * 0.6, H * 1.1], seen, [W, H]);
        s.hand = hand?.at ?? null;
        s.fresh = !screen.show(poses(f.prev, f.step, t, plan), seen(el), hand) || !!hand;
        if (el >= 0 && set) {
          const was = s.done;
          s.done = el >= f.total;
          if (s.done && !was) setTimeout(punch, 60);
        }
      }
      if (s.done && s.i < end && s.ahead !== s.i + 1 && prepared(s.i + 1)) s.ahead = s.i + 1;
      if (sound) {
        if (sound.ended) setPlaying(false);
        return;
      }
      if (s.done && once && el > f.total + 500) return onClose();
      if (s.done && playing && el > f.total + (caps && !inline ? f.rest : 350)) {
        if (s.i < end) to(s.i + 1);
        else if (inline) onClose();
        else setPlaying(false);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [screen, playing, film, i, caps, voice, marks]);
  const record = async () => {
    try {
      const x = await Recording.open();
      setVoice(false);
      setPlaying(false);
      setNote(null);
      await x.start();
      s.rec = x;
      to(0);
      setRec(x);
    } catch (e) {
      setNote(whyNoMicrophone(e));
    }
  };
  const release = () => {
    const x = s.rec;
    s.rec = null;
    setRec(null);
    return x;
  };
  const discard = () => release()?.discard();
  const finish = async () => {
    const x = release();
    if (!x) return;
    try {
      await onTake?.(await x.save());
      setNote("Recorded. Press Play to hear it.");
      setTimeout(() => setNote(null), 5000);
      setVoice(true);
      s.i = 0;
      setI(0);
      s.done = false;
      s.fresh = true;
    } catch (e) {
      setNote(`The recording was not saved: ${messageOf(e)}`);
    }
  };
  const shut = useCallback(() => {
    if (s.rec) finish();
    else onClose();
  }, [onClose]);
  useEffect(() => () => void discard(), []);
  const [, beat] = useState(0);
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => beat((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [rec]);
  const toggle = () => {
    if (s.rec) return;
    if (voice && audio.current?.ended) audio.current.currentTime = 0;
    else if (!voice && !playing && s.done && s.i === end) to(0);
    setPlaying((v) => !v);
  };
  useEffect(() => {
    if (inline) {
      const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
      addEventListener("keydown", k, true);
      return () => removeEventListener("keydown", k, true);
    }
    const k = (e: KeyboardEvent) => {
      const keys: Record<string, () => unknown> = {
        ArrowRight: next,
        " ": next,
        PageDown: next,
        ArrowLeft: back,
        PageUp: back,
        Escape: shut,
        p: toggle,
        c: () => setCaps((v) => !v),
        f: () =>
          document.fullscreenElement
            ? document.exitFullscreen()
            : document.documentElement.requestFullscreen?.(),
      };
      const f = keys[e.key];
      if (f && !(e.key === " " && e.target instanceof Element && e.target.closest(".pbar"))) {
        e.preventDefault();
        e.stopPropagation();
        f();
      }
    };
    let t: ReturnType<typeof setTimeout>;
    const m = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), 1800);
    };
    m();
    addEventListener("keydown", k, true);
    addEventListener("mousemove", m);
    return () => {
      removeEventListener("keydown", k, true);
      removeEventListener("mousemove", m);
      clearTimeout(t);
    };
  }, [next, back, shut, voice, playing]);
  return (
    <div
      className={`player${inline ? " inline" : ""}${idle && !rec ? " idle" : ""}`}
      role={inline ? "status" : "dialog"}
      aria-label="Playing"
    >
      <div className="stage" ref={stage}>
        <Film onReady={setScreen} />
      </div>
      {take && (
        <audio
          ref={audio}
          src={`/api/media/${take.file}`}
          preload="auto"
          onError={() => {
            setVoice(false);
            setNote("The recording could not be loaded.");
          }}
        />
      )}
      {!once && caps && list[i].name && (
        <p className="caption" aria-live="polite">
          {list[i].name}
        </p>
      )}
      <button
        className="hit"
        style={{ clipPath: holes ?? undefined }}
        onMouseEnter={(e) => document.activeElement?.tagName === "IFRAME" && e.currentTarget.focus()}
        aria-label={inline ? "Stop watching" : "Next step"}
        onClick={inline ? onClose : next}
      />
      {note && (
        <p className="pnote" role="status">
          {note}
        </p>
      )}
      {!once &&
        !inline &&
        (rec ? (
          <div className="pbar rec">
            <b className="dot" />
            <span className="num">{clock(rec.length)}</span>
            <span>Talk, and click for each step</span>
            <button onClick={next}>Next</button>
            <span className="num">
              {i + 1} / {list.length}
            </span>
            <button onClick={discard}>Discard</button>
            <button className="primary" onClick={finish}>
              Finish
            </button>
          </div>
        ) : (
          <div className="pbar">
            <button onClick={back}>Back</button>
            <button onClick={next}>Next</button>
            <button onClick={toggle}>{playing ? "Pause" : "Play"}</button>
            <button aria-pressed={caps} onClick={() => setCaps(!caps)}>
              Captions
            </button>
            {take && (
              <button
                aria-pressed={voice}
                title={missing ? `${missing} newer steps are not in this recording` : ""}
                onClick={() => setVoice(!voice)}
              >
                Voice{missing ? ` (${missing} steps missing)` : ""}
              </button>
            )}
            {takeKey && <button onClick={record}>{take ? "Record again" : "Record voice"}</button>}
            <span className="num">
              {i + 1} / {list.length}
            </span>
            <button onClick={shut}>Close</button>
          </div>
        ))}
    </div>
  );
}
