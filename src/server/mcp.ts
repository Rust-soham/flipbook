/**
 * The agent's side: a thin stdio MCP server that talks to the running app.
 * @module
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { BoardSummary, Input, Output, Path } from "../wire/api.ts";
import { messageOf, Problem } from "../domain/problem.ts";
import { GUIDE } from "./guide.ts";

const APP = process.env.FLIPBOOK_URL || `http://127.0.0.1:${process.env.PORT || 3220}`;
/** Drawing and picturing can wait on a browser. */
const PATIENCE = 90_000;

const ask = async (path: string, init: RequestInit): Promise<unknown> => {
  const r = await fetch(`${APP}/api/${path}`, { ...init, signal: AbortSignal.timeout(PATIENCE) }).catch(
    () => {
      throw new Problem(
        `Flipbook is not answering at ${APP}. Ask the user to run "npm start" in the Flipbook folder.`,
      );
    },
  );
  const answer = (await r.json()) as { error?: string };
  if (!r.ok) throw new Problem(answer.error ?? `Flipbook answered ${r.status}.`, r.status);
  return answer;
};
const call = <P extends Path>(path: P, input: Input<P>) =>
  ask(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  }) as Promise<Output<P>>;

const words = (v: unknown) => ({ type: "text" as const, text: JSON.stringify(v) });
const picture = (data: string) => ({ type: "image" as const, mimeType: "image/png", data });
/** Turns a plain function into a tool: its result becomes the content, and anything thrown a readable error. */
const answering =
  <A>(run: (args: A) => Promise<CallToolResult["content"]>) =>
  async (args: A): Promise<CallToolResult> => {
    try {
      return { content: await run(args) };
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: messageOf(e) }] };
    }
  };
/** A tool that only passes its arguments on. */
const passing = <P extends Path>(path: P) =>
  answering<Input<P>>(async (args) => [words(await call(path, args))]);

const server = new McpServer(
  { name: "flipbook", version: "0.3.0" },
  {
    instructions: `A live Excalidraw board shared with a human, who sees every edit as you make it. The board is a directory of CANVASES (one diagram each), optionally filed in FOLDERS, which can hold folders (a course of chapters); playing a folder runs its canvases in order, then its subfolders, so a long explanation is a folder with one canvas per idea. Each canvas is a list of STEPS, and each step is a full drawing. The app animates the DIFFERENCE between a step and the one before it, matched by element id. So to animate, never describe motion: add a step and change the drawing.
- change x/y -> it glides there (bends curve the path); change color, fill, size or text -> it morphs
- create -> arrows draw themselves, text types itself, shapes pop in, in creation order
- delete -> it fades out
Keep the SAME id for the same thing across steps. One idea per step; a new diagram is a new canvas, drawn around the same origin as the others. A step name is shown as the caption while presenting, so write it as the sentence to say. When several things happen in one step, use timing to overlap or order them. To build or redo anything bigger than one small change, use run_code: one script can draw a whole explanation, it sizes and lays things out for you, and it reports layout problems. Talking live with the human: keep each turn to one short script (open the canvas, add a step), and use show to move their view while you discuss it. Fix every reported problem before you call it done. Start with get_board: it says which step the human is on and what they selected ("this" usually means their selection). Never delete or restyle the human's drawing unless asked. Edits also flow into later steps that had not changed that element. The page is dark (#14161c). Leave color out for plain ink: it turns dark on bright fills and light elsewhere by itself. Fills: use one bright accent for what matters now (#ffd43b), calmer ones for the rest (#74b9f5 blue, #7ddb92 green, #f795b8 pink, #b49dfa violet) and #39404f for background parts; quiet notes in color #a3abba. Use look to check your work.`,
  },
);
const shape = z.object({
  id: z.string().optional().describe("choose a readable id, e.g. gpu"),
  type: z.enum(["rectangle", "ellipse", "diamond", "text", "arrow", "line", "embed"]),
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  text: z.string().optional().describe("label for shapes, content for text"),
  url: z.string().optional().describe("for embed: a GIF, video file, YouTube, Telegram, X... link"),
  fontSize: z.number().optional(),
  color: z.string().optional(),
  fill: z.string().optional(),
  dashed: z.boolean().optional(),
  strokeWidth: z.number().optional(),
  opacity: z.number().min(0).max(100).optional(),
  from: z.string().optional().describe("arrow: start element id"),
  to: z.string().optional().describe("arrow: end element id"),
  points: z
    .array(z.tuple([z.number(), z.number()]))
    .min(2)
    .optional()
    .describe("canvas coordinates, instead of from/to"),
});
const edits = {
  create: z.array(shape).optional(),
  update: z
    .array(
      shape.partial().omit({ from: true, to: true, points: true, type: true }).extend({ id: z.string() }),
    )
    .optional(),
  remove: z.array(z.string()).optional().describe("element ids"),
  note: z
    .string()
    .max(120)
    .optional()
    .describe("short, shown to the human, e.g. 'moved the packet to the GPU'"),
};
const how = {
  name: z.string().optional().describe("what this step shows"),
  dur: z.number().optional().describe("ms, default 1200"),
  order: z.enum(["sequence", "together"]).optional().describe("how new things appear"),
  bends: z
    .record(z.string(), z.object({ x: z.number(), y: z.number() }))
    .optional()
    .describe("element id -> how far the middle of its path bows out, in px"),
  timing: z
    .record(z.string(), z.object({ at: z.number().min(0).max(1), dur: z.number().min(0).max(1) }))
    .optional()
    .describe(
      "element id -> when its change starts and how long it takes, as fractions of the step. Labels and attached arrows follow their shape. Leave out for automatic order.",
    ),
  focus: z
    .array(z.string())
    .optional()
    .describe(
      "element ids the camera zooms to in this step; [] for the whole canvas. New steps keep the camera of the one before.",
    ),
};
server.tool(
  "run_code",
  `Draw with a script. The fastest way to build, extend or redo canvases.\n${GUIDE}`,
  {
    code: z.string(),
    note: z.string().max(120).optional().describe("short, shown to the human"),
    look: z
      .boolean()
      .optional()
      .describe("also return one picture sheet of the steps you made; use it to check work before finishing"),
  },
  answering<Input<"agent/run">>(async (args) => {
    const { png, ...result } = await call("agent/run", args);
    return [words(result), ...(png ? [picture(png)] : [])];
  }),
);
server.tool(
  "show",
  "Move the human's screen, live: go to a canvas or step, glide to elements (focus), or play it. Use it to point at what you are talking about. It does not change the board.",
  {
    canvas: z.string().optional().describe("name or id; default: the one they are on"),
    step: z.number().int().min(1).optional().describe("step number in that canvas"),
    stepId: z.string().optional(),
    focus: z.array(z.string()).optional().describe("element ids to glide to; [] for the whole canvas"),
    play: z.enum(["step", "canvas", "folder"]).optional(),
  },
  passing("agent/show"),
);
server.tool(
  "get_board",
  "Folders, canvases, steps, the human's current step and selection, and the elements of the step they are on.",
  answering(async () => [words((await ask("agent/board", {})) as BoardSummary)]),
);
server.tool("get_step", "Elements of one step.", { stepId: z.string() }, passing("agent/step"));
server.tool(
  "add_step",
  "Add a step after another (default: at the end), starting as a copy of it, then apply edits. This is how you animate.",
  { afterStepId: z.string().optional(), ...how, ...edits },
  passing("agent/add-step"),
);
server.tool(
  "add_canvas",
  "Start a new diagram on its own empty canvas, after another canvas (default: at the end). Its first step gets these elements. Continue it with add_step.",
  {
    folder: z
      .union([z.string(), z.array(z.string())])
      .optional()
      .describe('folder name or id, or a path like ["Course", "Chapter 1"]; made if it does not exist'),
    afterCanvasId: z.string().optional(),
    stepName: z.string().optional().describe("what the first step says"),
    ...how,
    name: z.string().describe("short canvas title"),
    ...edits,
  },
  passing("agent/add-canvas"),
);
server.tool(
  "edit_step",
  "Change the drawing in an existing step, live.",
  { stepId: z.string(), ...edits },
  passing("agent/edit"),
);
server.tool(
  "set_step",
  "Change a step's name, duration, order, path bends, timing or camera.",
  { stepId: z.string(), ...how },
  answering<Omit<Input<"step/set">, "id"> & { stepId: string }>(async ({ stepId, ...args }) => [
    words(await call("step/set", { id: stepId, ...args })),
  ]),
);
server.tool(
  "draw_mermaid",
  "Draw a Mermaid diagram into a step as editable shapes (laid out by Pele).",
  { stepId: z.string(), code: z.string(), x: z.number().optional(), y: z.number().optional() },
  passing("agent/mermaid"),
);
server.tool(
  "look",
  "See your work. canvas: every step of it on one sheet (the quick way to check). stepId: one step, large; t from 0 to 1 is a moment inside its animation.",
  {
    canvas: z.string().optional().describe("name or id"),
    stepId: z.string().optional(),
    t: z.number().min(0).max(1).optional(),
  },
  answering<Input<"agent/look">>(async (args) => [picture((await call("agent/look", args)).png)]),
);
await server.connect(new StdioServerTransport());
