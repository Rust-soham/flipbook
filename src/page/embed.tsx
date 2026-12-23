/**
 * GIFs, videos and live embeds on the board. Excalidraw positions them over its canvas; we decide what is inside.
 * @module
 */
import { useEffect, useRef } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { nonce, raw, uid } from "../domain/shapes.ts";
import type { El, Media, Point, Step } from "../domain/model.ts";
import { upload } from "./api.ts";
import { fromExcalidraw, toExcalidraw, type Excali } from "./drawing.ts";

const LINKS = new Set<string>();
/** Excalidraw only shows an embed whose link it is told to trust: exactly the ones on this board. */
export const trust = (steps: Step[]) => {
  for (const s of steps)
    for (const e of s.elements)
      if (e.type === "embeddable" && e.customData?.embed && e.link) LINKS.add(e.link);
};
/** Excalidraw asks this about every link it is about to show. */
export const validate = (link: string) => LINKS.has(link);
const own = (v: string | null | undefined): v is string =>
  typeof v === "string" && /^\/api\/media\/[\w.-]+$/.test(v);
/** What an element shows, when it is media that has arrived. */
export const mediaOf = (e: Pick<El, "customData">): Media | undefined => {
  const m = e.customData?.embed;
  return m && "kind" in m ? m : undefined;
};
type Drawable = Pick<El, "id" | "customData">;
/** Media as it looks while editing: still, until someone presses play. */
export const editingEmbed = (e: Drawable) => <Embed m={mediaOf(e)} id={e.id} playing={false} />;
/** Media as it looks while presenting: videos start by themselves. */
export const playingEmbed = (e: Drawable) => <Embed m={mediaOf(e)} id={e.id} playing />;

function Embed({ m, id, playing }: { m: Media | undefined; id: string; playing: boolean }) {
  const v = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const x = v.current;
    if (x && playing)
      x.play().catch(() => {
        x.muted = true;
        x.play().catch(() => {});
      });
  }, [playing]);
  if (m?.kind === "image" && own(m.src))
    return <img className="media" src={m.src} alt={m.title ?? ""} draggable={false} />;
  if (m?.kind === "video" && own(m.src))
    return (
      <video
        ref={v}
        className="media"
        data-live
        src={m.src}
        poster={own(m.poster) ? m.poster : undefined}
        controls
        playsInline
        preload="metadata"
      />
    );
  if (m?.kind === "frame" && /^https:\/\//.test(m.src))
    return (
      <iframe
        className="media"
        data-live
        data-el={id}
        src={m.src.replaceAll("{host}", location.hostname)}
        title={m.title ?? m.site}
        loading="lazy"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation allow-forms"
      />
    );
  return <div className="media missing">This media is missing</div>;
}
const SITES =
  /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com|t\.me|telegram\.me|telegram\.dog|twitch\.tv|loom\.com|dailymotion\.com|dai\.ly|tiktok\.com|streamable\.com|spotify\.com|soundcloud\.com|x\.com|twitter\.com|bsky\.app|reddit\.com|instagram\.com|docs\.google\.com|drive\.google\.com|figma\.com|codepen\.io|giphy\.com|tenor\.com)$/;
/** Is this text one link we can put on the board as media? */
export const mediaLink = (text: string | undefined) => {
  const t = (text ?? "").trim();
  if (/\s/.test(t) || !/^https?:\/\//.test(t)) return null;
  const u = URL.parse(t);
  return u && ((SITES.test(u.hostname) && u.pathname.length > 1) || /\.(gif|mp4|webm)$/i.test(u.pathname))
    ? u.href
    : null;
};
/** Is this a GIF or a video? */
export const isMedia = (f: File) => /^(image\/gif|video\/)/.test(f.type);
const save = async (blob: Blob) => `/api/media/${await upload(blob)}`;
/** Uploads a GIF or video, with a picture of a video to show before it plays. */
export const fromFile = async (f: File): Promise<Media> => {
  const src = await save(f);
  if (/\.gif$/.test(src)) {
    const i = new Image();
    i.src = src;
    await i.decode();
    return { kind: "image", src, title: f.name, aspect: i.naturalWidth / i.naturalHeight, w: i.naturalWidth };
  }
  const v = Object.assign(document.createElement("video"), { muted: true, preload: "auto", src });
  await new Promise((r, no) => {
    v.onloadeddata = r;
    v.onerror = () =>
      no(new Error("This video uses a format the app cannot play. Convert it to MP4 (H.264) first."));
  });
  await new Promise((r) => {
    v.onseeked = r;
    v.currentTime = Math.min(0.3, (v.duration || 1) / 2);
  });
  const c = Object.assign(document.createElement("canvas"), { width: v.videoWidth, height: v.videoHeight });
  c.getContext("2d")?.drawImage(v, 0, 0);
  const picture = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
  return {
    kind: "video",
    src,
    poster: picture && (await save(picture)),
    title: f.name,
    aspect: v.videoWidth / v.videoHeight,
  };
};
/** Put it on the board, centred on a point of the drawing, and select it. */
export const place = (api: Excali, m: Media, [x, y]: Point) => {
  const z = api.getAppState().zoom.value,
    a = m.aspect || 4 / 3,
    w = Math.round((m.kind === "image" ? Math.min(420, m.w ?? 420) : a < 1 ? 400 : 620) / z),
    h = Math.round(w / a),
    id = uid(),
    link = m.url && /^https?:/.test(m.url) ? m.url : `${location.origin}${m.src}`;
  LINKS.add(link);
  api.updateScene({
    elements: toExcalidraw([
      ...fromExcalidraw(api.getSceneElementsIncludingDeleted()),
      raw({
        id,
        type: "embeddable",
        x: x - w / 2,
        y: y - h / 2,
        width: w,
        height: h,
        link,
        strokeColor: "transparent",
        roundness: { type: 3, value: 14 },
        index: null,
        customData: { embed: m },
      }),
    ]),
    appState: { selectedElementIds: { [id]: true } },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
};
const telegramHeight = (ev: MessageEvent): number | null => {
  if (ev.origin !== "https://t.me") return null;
  try {
    const d = typeof ev.data === "string" ? JSON.parse(ev.data) : ev.data;
    return d?.event === "resize" && d.height > 40 ? d.height : null;
  } catch {
    return null;
  }
};
/** Telegram says how tall its post turned out. Use that once, so a new embed has no empty space. */
export const fitTelegram = (api: Excali) => {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  return (ev: MessageEvent) => {
    const tall = telegramHeight(ev);
    if (!tall) return;
    const frames = [...document.querySelectorAll<HTMLIFrameElement>(".canvas iframe[data-el]")];
    const id = frames.find((f) => f.contentWindow === ev.source)?.dataset.el;
    const all = () => fromExcalidraw(api.getSceneElementsIncludingDeleted());
    const e = all().find((x) => x.id === id);
    if (!e || !mediaOf(e)?.fit) return;
    const fitted = (x: El): El => ({
      ...x,
      height: Math.min(1400, Math.round(tall) + 6),
      version: x.version + 1,
      versionNonce: nonce(),
      customData: { ...x.customData, embed: { ...(mediaOf(x) ?? mediaOf(e)!), fit: false } },
    });
    clearTimeout(timers.get(e.id));
    timers.set(
      e.id,
      setTimeout(() => {
        api.updateScene({
          elements: toExcalidraw(all().map((x) => (x.id === e.id ? fitted(x) : x))),
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      }, 500),
    );
  };
};
