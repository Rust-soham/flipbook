/**
 * The small form behind the "GIF or video" button.
 * @module
 */
import type { Adding } from "./useMedia.ts";

interface Props {
  adding: Adding;
  onChange: (adding: Adding | null) => void;
  onLink: (url: string) => void;
  onFiles: (files: File[]) => void;
}
/** Add a GIF, video or post by link or file. */
export function MediaForm({ adding, onChange, onLink, onFiles }: Props) {
  return (
    <form
      className="pop media-pop"
      onSubmit={(e) => {
        e.preventDefault();
        if (adding.url.trim()) onLink(adding.url);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onChange(null);
      }}
    >
      <label>
        Paste a link
        <input
          type="text"
          autoFocus
          placeholder="https://t.me/channel/123"
          value={adding.url}
          onChange={(e) => onChange({ ...adding, url: e.target.value, error: null })}
        />
      </label>
      {adding.error && <p role="alert">{adding.error}</p>}
      <div>
        <button className="primary" disabled={adding.busy || !adding.url.trim()}>
          {adding.busy ? "Adding" : "Add"}
        </button>
        <label className="ghost file">
          Choose a file
          <input
            type="file"
            accept="image/gif,video/mp4,video/webm"
            multiple
            onChange={(e) => onFiles([...(e.target.files ?? [])])}
          />
        </label>
      </div>
      <small>
        YouTube, Telegram, TikTok, X, Giphy and more. You can also paste a link or drop a file straight onto
        the board.
      </small>
    </form>
  );
}
