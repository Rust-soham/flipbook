/**
 * The bar for a whole canvas: its name, playing, presenting and export.
 * @module
 */
import { useState } from "react";
import type { Folder, Scene } from "../domain/model.ts";

interface Props {
  scene: Scene;
  folder: Folder | null;
  /** The names of that folder and the ones it is in, from the top down. */
  path: string[];
  /** There is a voice recording of the canvas, or of its folder. */
  voice: { scene: boolean; folder: boolean };
  sideOpen: boolean;
  follow: boolean;
  /** A video is being made. */
  exporting: boolean;
  onShowSide: () => void;
  onName: (name: string) => void;
  onFollow: () => void;
  onExport: (what: "scene" | "folder") => void;
  onPlay: (what: "scene" | "folder") => void;
  onPresent: () => void;
}
/** Everything about the canvas as a whole. */
export function TopBar(p: Props) {
  const [menu, setMenu] = useState(false);
  const exportIt = (what: "scene" | "folder") => () => {
    setMenu(false);
    p.onExport(what);
  };
  return (
    <header className="top">
      {!p.sideOpen && (
        <button className="ghost" aria-label="Show canvases" onClick={p.onShowSide}>
          »
        </button>
      )}
      <div className="title">
        {p.folder && <small title={p.path.join(" / ")}>{p.path.join(" / ")}</small>}
        <input
          key={p.scene.id}
          aria-label="Canvas name"
          placeholder="Untitled canvas"
          value={p.scene.name}
          onChange={(e) => p.onName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </div>
      <button
        className="ghost toggle"
        aria-pressed={p.follow}
        title="Watch what an agent draws, as it draws it"
        onClick={p.onFollow}
      >
        <i />
        Follow agent
      </button>
      <div className="menu">
        <button className="ghost" aria-expanded={menu} disabled={p.exporting} onClick={() => setMenu(!menu)}>
          Export video
        </button>
        {menu && (
          <div className="pop" onKeyDown={(e) => e.key === "Escape" && setMenu(false)}>
            <button onClick={exportIt("scene")}>This canvas{p.voice.scene ? ", with voice" : ""}</button>
            {p.folder && (
              <button onClick={exportIt("folder")}>Whole folder{p.voice.folder ? ", with voice" : ""}</button>
            )}
            <small>1080p MP4, made in this tab. Keep it open.</small>
          </div>
        )}
      </div>
      {p.folder && (
        <button className="ghost" onClick={() => p.onPlay("folder")}>
          Play folder
        </button>
      )}
      <button
        className="ghost"
        title="Step through with clicks or arrow keys, from this step"
        onClick={p.onPresent}
      >
        Present
      </button>
      <button className="primary" onClick={() => p.onPlay("scene")}>
        Play
      </button>
    </header>
  );
}
