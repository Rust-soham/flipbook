/**
 * The state around exporting a video: progress, cancelling, and saving the file.
 * @module
 */
import { useState } from "react";
import { reel } from "../domain/anim.ts";
import { messageOf } from "../domain/problem.ts";
import type { Step } from "../domain/model.ts";
import { boxesOf } from "./drawing.ts";
import type { Session } from "./session.ts";
import { makeVideo } from "./video.ts";

/** Where the export is. */
export type VideoState =
  | { is: "making"; progress: number; cancel: () => void }
  | { is: "done"; file: string; size: number }
  | { is: "failed"; why: string };

const download = (blob: Blob, name: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[^\w .-]+/g, "").trim() || "flipbook"}.mp4`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return a.download;
};

/** Lets a component export steps as a video and show how that goes. */
export const useVideoExport = (session: Session) => {
  const [video, setVideo] = useState<VideoState | null>(null);
  /** `id` is the canvas or folder, for its voice recording. */
  const exportVideo = async (list: Step[], id: string, name = "") => {
    const stop = new AbortController();
    const cancel = () => stop.abort();
    setVideo({ is: "making", progress: 0, cancel });
    try {
      await session.settle();
      list = await session.complete(list);
      const take = session.doc.takes?.[id];
      const blob = await makeVideo({
        reel: reel(list, boxesOf(list)),
        files: session.doc.files,
        take,
        audio: take && (await (await fetch(`/api/media/${take.file}`)).blob()),
        signal: stop.signal,
        onProgress: (progress) => setVideo({ is: "making", progress, cancel }),
      });
      setVideo({ is: "done", file: download(blob, name), size: blob.size });
      setTimeout(() => setVideo((v) => (v?.is === "done" ? null : v)), 8000);
    } catch (e) {
      setVideo(stop.signal.aborted ? null : { is: "failed", why: messageOf(e) });
    }
  };
  return { video, exportVideo, closeVideo: () => setVideo(null) };
};
