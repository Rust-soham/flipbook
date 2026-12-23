/**
 * How the page talks to the server. Paths, inputs and outputs are listed in wire/api.ts.
 * @module
 */
import type { Input, Output, Path } from "../wire/api.ts";

/** Tells the server which tab an edit came from. */
export const ME = Math.random().toString(36).slice(2);

const send = async (path: string, type: string, body: BodyInit): Promise<unknown> => {
  const r = await fetch(`/api/${path}`, { method: "POST", headers: { "content-type": type }, body });
  const answer = (await r.json()) as { error?: string };
  if (!r.ok) throw new Error(answer.error);
  return answer;
};
/**
 * Make a request.
 *
 * @throws Error with the server's message when it refuses, or a TypeError when it cannot be reached.
 */
export const post = <P extends Path>(path: P, input: Input<P>) =>
  send(path, "application/json", JSON.stringify(input)) as Promise<Output<P>>;
/** Keeps a recording, picture or video with the board. Returns the name it got. */
export const upload = async (blob: Blob) =>
  ((await send("media", blob.type || "application/octet-stream", blob)) as { file: string }).file;
