# Architecture

Every picture here is an Excalidraw drawing. Open the PNG at [excalidraw.com](https://excalidraw.com) to edit it. To watch them drawn on your own board, start Flipbook and run `node docs/architecture/draw.mjs`.

## The parts

![A page and an agent's tools both talk to one server, which saves the board, runs scripts in a sandbox and fetches links](architecture/1-the-parts.excalidraw.png)

- **The server** (`src/server/main.ts`) is one Node process. It serves the page, holds the board in memory and writes it to `boards/main.json`. It only answers this computer.
- **The page** (`src/page`) sends edits as small requests and hears about other changes over one open connection (server-sent events). `session.ts` keeps the canvas and the server the same.
- **Agents** start `mcp.ts`, a thin layer that turns tool calls into requests to the same server.
- **Scripts** from agents run in a separate process that cannot use files, the network or other programs (`runner-node.ts`, `sandbox.ts`). The rest of the app only knows the `Runner` type in `runner.ts`, so another host can bring its own.
- **Links** are fetched through `fetch-safe.ts`, which refuses addresses on this computer or its network.

Agents cannot see, and the server cannot draw. For a picture (`look`) or a Mermaid diagram, the server asks an open page (`pages.ts`, answered in `answer.ts`).

## Who may use whom

![The page and the server both use wire and domain. Domain uses neither](architecture/2-who-may-use-whom.excalidraw.png)

| Folder | What it holds | Start reading at |
| --- | --- | --- |
| `src/domain` | What a board is, its rules, and how steps move | `model.ts`, `language.ts` |
| `src/wire` | Every request (`api.ts`) and live message (`messages.ts`), as types | `api.ts` |
| `src/server` | Files, processes, the network, agent tools | `main.ts`, `routes.ts` |
| `src/page` | The app in the browser | `App.tsx`, `session.ts` |

`domain` does no input or output, so its tests need no server or browser. `page` and `server` never import each other. A path in `wire/api.ts` that one side gets wrong does not compile.

## A change to the board

![A command goes through decide to events, and through evolve to the next board](architecture/3-a-change-to-the-board.excalidraw.png)

A **command** is what someone asks for. An **event** is what then happened. Both are plain data, listed in `domain/language.ts`.

- `decide(board, command, fresh)` returns the events, or throws a `Problem` that says why not. It changes nothing.
- `evolve(board, event)` returns the next board. It never refuses.
- `fresh` supplies new ids, random numbers and the time, so the same input always gives the same result.
- `laws.ts` lists what must hold for every board. `test/laws.test.ts` checks it on random sequences of commands.

**To add a behaviour:** add its command and event to `language.ts`, then `decide`, `evolve` and a test. Say in `news.ts` what pages must hear about the event. Then connect it to a request in `wire/api.ts` and `routes.ts`, and to a button or a tool.

## When an agent draws

![A script runs in the sandbox, becomes one command, plays on the page, and its problems go back to the agent](architecture/4-when-an-agent-draws.excalidraw.png)

The drawing language is in `script.ts`, and `guide.ts` explains it to agents. A script works on a copy and returns a list of changes. Those become one command, so a script that fails halfway changes nothing, and one undo takes all of it back.

A script cannot wait for a download. When it uses a picture or library drawing the server does not have yet, it stops, the server gets them, and the script runs again from the start.

## From drawings to motion

![Two steps are compared, posed at a moment, and painted](architecture/5-from-drawings-to-motion.excalidraw.png)

Elements are matched by id. What is only in the new step arrives, what is only in the old one leaves, and what differs moves or changes.

- `schedule()` says what changes and when. `poses()` says where everything is at one moment. Both are pure.
- `paint()` puts a moment on a `Surface`: the graphics card (`webgpu.ts`) or an ordinary canvas (`canvas2d.ts`).
- Excalidraw draws each shape once, as outlines, and `shapes.ts` keeps them. That is why playing looks the same as editing, and why it is fast.
- `video.ts` paints every frame on its own clock, so a slow computer still makes a smooth MP4.
