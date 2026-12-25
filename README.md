# Flipbook

One page that you and your coding agent both draw on, live. It is a real [Excalidraw](https://excalidraw.com) board where the difference between two drawings becomes an animation.

[![A person adds a step to the agent's drawing, drags a word, draws the next one, and plays it](docs/demo.gif)](https://github.com/Rust-soham/excalidraw-flipbook/blob/main/docs/demo.mp4)

**[Watch the demo](https://github.com/Rust-soham/excalidraw-flipbook/blob/main/docs/demo.mp4)** (90 seconds, captions, no sound)

Like a sheet of paper on the table, anyone can pick up the pen:

1. **You start with a rough idea.** Sketch it, or just tell your agent.
2. **The agent draws the first scenes** while you watch, on the board you have open.
3. **You take over.** Add a step, move something, draw the next part yourself. Press play, and what you changed is the animation.
4. **The agent carries on from your step**, because it sees the same page.
5. **Something small is wrong? Fix it yourself.** No prompt needed. Later steps that still show the old version pick up your fix.

There is no separate editor for people and no export to send back and forth. Everything an agent draws is an ordinary shape that you can grab, and you can undo what an agent did in one click.

## Start

You need [Node.js](https://nodejs.org) 22.18 or newer, on Linux, macOS or Windows.

    git clone https://github.com/Rust-soham/excalidraw-flipbook
    cd excalidraw-flipbook
    npm install      # or pnpm install
    npm start        # http://localhost:3220 (this computer only)

Open the page: a small board shows you around. Flipbook is made for a computer screen, not a phone.

## Connect your agent

Keep Flipbook running, and run one of these in its folder. Any agent that can use MCP tools works.

**Claude Code**

    claude mcp add --scope user flipbook -- node "$PWD/mcp.mjs"

**Codex**

    codex mcp add flipbook -- node "$PWD/mcp.mjs"

**Cursor and others:** add this to the agent's MCP settings (for Cursor, `~/.cursor/mcp.json`), with the full path to your folder:

    { "mcpServers": { "flipbook": { "command": "node", "args": ["/path/to/excalidraw-flipbook/mcp.mjs"] } } }

Start a new session, open the board next to it, and ask for something like *"Explain on Flipbook, step by step, what happens when I open a web page."*

In the Windows command prompt, write `"%cd%\mcp.mjs"` instead of `"$PWD/mcp.mjs"`.

## Use it

**You:** draw, press **New step**, change the drawing. Moved things glide, recoloured things morph, new arrows draw themselves, deleted things fade. Drag the dot on a dashed trail to curve a path. **Present** steps forward on a click or the right arrow key.

**Canvases:** the sidebar is a directory of drawings. File them in folders, and folders in folders (a course of chapters): **New** and every **+** ask which of the two you want, and dragging moves either. **Play folder** runs its canvases in order as one explanation, then those of the folders inside it. A step's name is its caption while presenting.

**Timing:** open it to see every change in a step as a bar. Drag a bar to say when, drag its end to say how long. Select several things first to move their bars together.

**Camera:** **Add camera** zooms a step into one part of the canvas. The next new step keeps that camera until you remove it.

**Voice:** press **Play**, then **Record voice**. Talk and click through the steps; playback then follows your voice.

**Export video:** makes a 1080p MP4 of a canvas or folder in the browser, with the voice if there is one.

**Follow agent:** shows what an agent draws as it draws it.

`node examples/transformer.mjs` adds to your open board a 10-canvas example, "How transformers work".

The board is saved in `boards/main.json`. Use `BOARD=boards/other.json npm start` for another one, and `PORT=3221` for another port (agents and the example scripts read it too).

## How it is built

[![You draw in a page, agents use tools, and one server holds the board](docs/architecture/1-the-parts.excalidraw.png)](docs/architecture.md)

[The architecture](docs/architecture.md) in five drawings, made with Flipbook. `node docs/architecture/draw.mjs` puts them on your own board, animated.

Everything is strict TypeScript. Node runs it directly, so there is no build step. `npm run typecheck` and `npm test` check it. Bun can install it too, but Node has to run it: agents' scripts are locked in by Node's permission model.

## A skill for making stories

[`skills/flipbook-story`](skills/flipbook-story/SKILL.md) teaches an agent to make a voiced story: a hand on screen draws diagrams and marks up pictures in time with the narration. Any agent that can run shell commands can use it. Copy it to where yours looks for skills:

    mkdir -p ~/.agents/skills && cp -r skills/flipbook-story ~/.agents/skills/
    mkdir -p ~/.claude/skills && ln -s ~/.agents/skills/flipbook-story ~/.claude/skills/    # for Claude Code

The voice is made on your computer with [Kokoro](https://github.com/thewh1teagle/kokoro-onnx). It needs [uv](https://docs.astral.sh/uv/), and downloads 210 MB the first time.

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

## License

[MIT](LICENSE)
