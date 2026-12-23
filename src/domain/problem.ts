/**
 * Errors with a message for the person or agent who asked, and how to read any thrown value.
 * @module
 */
/** An error whose message is meant for the person or agent who asked. */
export class Problem extends Error {
  /** The HTTP status the server answers with. */
  readonly status: number;
  /** A short name for programs, such as "EBLOCKED". */
  readonly code: string | undefined;
  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.name = "Problem";
    this.status = status;
    this.code = code;
  }
}
/** Usable where a value is expected: `find(id) ?? fail("No such step.")`. */
export const fail = (message: string, status = 400): never => {
  throw new Problem(message, status);
};
/** What to tell someone about a thrown value of any kind. */
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** The code of a thrown value, if it has one: ours, or one of Node's like "ENOENT". */
export const codeOf = (e: unknown): string | undefined =>
  e instanceof Error && "code" in e && typeof e.code === "string" ? e.code : undefined;
