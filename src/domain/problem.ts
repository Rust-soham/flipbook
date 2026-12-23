/** An error whose message is meant for the person or agent who asked. `status` is what the server answers with. */
export class Problem extends Error {
  readonly status: number;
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
export const codeOf = (e: unknown): string | undefined =>
  e instanceof Error && "code" in e && typeof e.code === "string" ? e.code : undefined;
