# Flipbook

A live Excalidraw board that you and a coding agent edit together. Animation is the difference between two drawings.

![A coin is borrowed, sold, bought back and returned, drawn step by step by a hand on screen](docs/demo.gif)

You need [Node.js](https://nodejs.org) 22.18 or newer.

    git clone https://github.com/Rust-soham/excalidraw-flipbook
    cd excalidraw-flipbook
    npm install
    npm start        # http://localhost:3220 (this computer only)

**You:** draw, press **New step**, change the drawing. Moved things glide, recoloured things morph, new arrows draw themselves, deleted things fade. Drag the dot on a dashed trail to curve a path. **Present** steps forward on a click or the right arrow key.

**Canvases:** the sidebar is a directory of drawings. File them in folders; **Play folder** runs its canvases in order as one explanation. A step's name is its caption while presenting.

**Timing:** open it to see every change in a step as a bar. Drag a bar to say when, drag its end to say how long. Select several things first to move their bars together.

**Camera:** **Add camera** zooms a step into one part of the canvas. The next new step keeps that camera until you remove it.

**Voice:** press **Play**, then **Record voice**. Talk and click through the steps; playback then follows your voice.

**Export video:** makes a 1080p MP4 of a canvas or folder in the browser, with the voice if there is one.

**Follow agent:** shows what an agent draws as it draws it.

`node examples/transformer.mjs` adds a 10-canvas example, "How transformers work".

**Agent:** register the MCP server, with the app running:

    claude mcp add flipbook -- node "$PWD/mcp.mjs"

The board is saved in `boards/main.json`. Use `BOARD=boards/other.json npm start` for another one.

| File | What |
| --- | --- |
| `src/domain/` | What the board is and does, with no server, browser or file in sight. See below |
| `src/wire/` | What the page, server and agent say to each other: requests (`api`) and live messages (`messages`) |
| `src/server/main.ts` | Serves the app, saves the board, relays edits live |
| `src/server/mcp.ts` | The agent's tools. `run_code` is the main one. `mcp.mjs` only starts it |
| `src/server/routes.ts`, `store.ts`, `news.ts` | Turn a request into commands; keep and save the board; tell open pages what changed |
| `src/server/script.ts` | The drawing language for `run_code`; its guide is in `guide.ts` |
| `src/server/sandbox.ts` | Runs a script with no access to files, network or programs |
| `src/server/link.ts`, `media.ts` | Turn links and files into media on the board; `fetch-safe.ts` keeps links away from this computer |
| `src/page/session.ts` | This tab's side of the board: sending, receiving and merging edits |
| `src/page/App.tsx` | The page, put together from the components beside it |

## How the rules are separated from the app

A **command** is what someone asks for ("move this step"). An **event** is what then happened. Both are plain data, listed in `src/domain/language.ts`.

- `decide(board, command, fresh)` returns the events, or throws a `Problem` that says why not. It changes nothing.
- `evolve(board, event)` returns the next board. It never refuses.
- `fresh` supplies new ids, random numbers and the time, so the same input always gives the same result.
- `laws.ts` is the specification: statements that must hold for every board. `test/laws.test.ts` checks them on random sequences of commands.

The server, the page and agent scripts all use these same rules. To add a behaviour, add its command and event, then `decide`, `evolve` and a given/when/then test. After that, connect it to a request or a button.

## Desktop app

`npm run app` opens Flipbook in its own window (Electron) and starts the board if it is not running. Closing the window leaves the board running, because agents draw on the same one. On Linux with systemd, stop it with `systemctl --user stop flipbook`.

If `node_modules/electron/dist` is missing after `npm install`, Electron's download did not finish: run `node node_modules/electron/install.js`.

## GIFs, videos and embeds

Paste a link or drop a file on the board, or press **GIF or video**. GIFs and video files are copied to `boards/media/`. YouTube, Vimeo, Telegram, TikTok, X and others stay live in a frame. They animate like everything else: move one in the next step and it glides. While presenting, a click on a video goes to the video, and a click anywhere else goes to the next step.

- Telegram only lets public posts be embedded. For a private one, save the video and drop the file in.
- Exported videos show GIFs and video files moving, without the clip's own sound. A live embed shows its cover, because a site's player cannot be filmed.
- This media sits above drawn shapes, so you cannot draw on top of it.
- Agents use `embed(url)` in `run_code`.

## Pictures to draw on

Agents put photos, screenshots and GIFs in the drawing itself with `picture(url, {w, tilt})`, then draw, circle and write over them. Such a GIF moves while playing and stands still while editing. The file goes to `boards/media/`; a file that is already there works too, as `/api/media/name.png`. `color: "pen"` is the red marker.

`pointer()` puts a hand on screen that does all of this: it writes, draws, drags pictures in, and points with a fading light (`point(item)`). `src/domain/pointer.ts` works out where it is.

To match a recorded voice, `at(seconds)` starts the next drawing that long after its step began, and the `take` request sets the recording and when each step starts in it.

## Ready-made drawings

Agents can place any drawing from the public [Excalidraw library](https://libraries.excalidraw.com) with `stamp("Simple Characters/Wizard")`. Packs are saved in `boards/library/` after the first use. Ink is changed to suit the dark page, and links and pictures inside a drawing are left out. `src/domain/stamp.ts` cleans a drawing, and `src/server/library.ts` finds it.

`src/server/link.ts` started in Caseboard; `src/page/embed.tsx` is what the board shows.

Everything is strict TypeScript. Node runs it directly, so there is no build step. `npm run typecheck` and `npm test` check it.

## How playing works

`src/domain/pose.ts` says what is where at each moment of a step. `src/page/painter.ts` turns that into shapes, and paints
them through WebGPU (`webgpu.ts`), or on an ordinary canvas (`canvas2d.ts`) when the browser offers no graphics card.
Videos and agents' pictures always use the ordinary canvas. Excalidraw still draws every shape, once, in `shapes.ts`;
that is why playing looks the same as editing.

## License

[MIT](LICENSE)
