/**
 * Messages in the corner: what went wrong, how a video is coming along, what an agent did.
 * @module
 */
import type { ReactNode } from "react";
import type { AgentEvent } from "../wire/messages.ts";
import type { VideoState } from "./useVideoExport.ts";

/** A message in the corner. */
export function Toast({ children, plain }: { children: ReactNode; plain?: boolean }) {
  return (
    <div className={`toast${plain ? " plain" : ""}`} role="status">
      {children}
    </div>
  );
}
/** How the video export is going. */
export function VideoToast({ video, onClose }: { video: VideoState; onClose: () => void }) {
  return (
    <Toast plain>
      {video.is === "failed" && (
        <>
          <span>Export failed: {video.why}</span>
          <button onClick={onClose}>Close</button>
        </>
      )}
      {video.is === "done" && (
        <span>
          Saved {video.file} ({(video.size / 1e6).toFixed(1)} MB) to your downloads
        </span>
      )}
      {video.is === "making" && (
        <>
          <span className="num">Making video, {Math.round(video.progress * 100)}%</span>
          <progress value={video.progress} />
          <button onClick={video.cancel}>Cancel</button>
        </>
      )}
    </Toast>
  );
}
interface AgentProps {
  event: AgentEvent;
  /** Missing when that step is already on screen. */
  onGo?: () => void;
  onUndo: () => void;
  onKeep: () => void;
}
/** What an agent just did, with a way back. */
export function AgentToast({ event, onGo, onUndo, onKeep }: AgentProps) {
  return (
    <Toast>
      <span title={event.note}>Agent {event.note}</span>
      {onGo && <button onClick={onGo}>Go to it</button>}
      <button onClick={onUndo}>Undo</button>
      <button onClick={onKeep}>Keep</button>
    </Toast>
  );
}
