/**
 * The public Excalidraw library (libraries.excalidraw.com, MIT): finds a drawing by name and keeps a copy of each pack used.
 * @module
 */
import fs from "node:fs/promises";
import path from "node:path";
import { Problem } from "../domain/problem.ts";
import { random } from "../domain/shapes.ts";
import { stampFrom, type Stamp } from "../domain/stamp.ts";
import { type Fetch, fetchSafe } from "./fetch-safe.ts";

const SITE = "https://libraries.excalidraw.com/",
  WEEK = 7 * 24 * 3600_000,
  MAX = 12 * 1024 * 1024;
interface Pack {
  name: string;
  source: string;
  itemNames?: string[];
  authors?: { name?: string }[];
}
interface File {
  libraryItems?: { name?: string; elements: unknown }[];
  library?: unknown[];
}
const plain = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Drawings by name, with the packs they come from kept in a folder. */
export class Library {
  #folder: string;
  #fetch: Fetch;
  constructor(folder: string, fetch: Fetch = fetchSafe) {
    this.#folder = folder;
    this.#fetch = fetch;
  }
  /** A file from the site, or our copy of it. */
  async #file<T>(from: string, maxAge = Infinity): Promise<T> {
    const file = path.join(this.#folder, from.replaceAll("/", "__")),
      age = await fs.stat(file).then(
        (s) => Date.now() - s.mtimeMs,
        () => null,
      );
    const saved = async () => JSON.parse(await fs.readFile(file, "utf8")) as T;
    if (age !== null && age < maxAge) return saved();
    try {
      const r = await this.#fetch(SITE + from, { max: MAX, timeout: 20_000 });
      if (r.status !== 200 || r.cut) throw new Error(`status ${r.status}`);
      const data = JSON.parse(r.body.toString("utf8")) as T;
      await fs.mkdir(this.#folder, { recursive: true });
      await fs.writeFile(file, r.body);
      return data;
    } catch {
      if (age !== null) return saved();
      throw new Problem("The Excalidraw library could not be reached.", 502);
    }
  }
  /** `wanted` is "Pack/Drawing", "Pack/3" for the third one, or just a drawing's name. */
  async find(wanted: string): Promise<{ stamp: Stamp; credit: string }> {
    const packs = await this.#file<Pack[]>("libraries.json", WEEK),
      cut = wanted.indexOf("/"),
      [inPack, item] = cut < 0 ? ["", wanted] : [wanted.slice(0, cut), wanted.slice(cut + 1)];
    const pack = inPack
      ? packs.find((p) => plain(p.name) === plain(inPack))
      : packs.find((p) => p.itemNames?.some((n) => plain(n) === plain(item)));
    if (!pack || !/^[\w.-]+\/[\w.-]+\.excalidrawlib$/.test(pack.source))
      throw new Problem(`The library has no "${wanted}". ${suggest(packs, wanted)}`);
    const file = await this.#file<File>(`libraries/${pack.source}`),
      items = file.libraryItems ?? (file.library ?? []).map((elements) => ({ name: undefined, elements })),
      names = items.map((x, i) => x.name || pack.itemNames?.[i] || String(i + 1)),
      at = names.findIndex((n) => plain(n) === plain(item)),
      i = at >= 0 ? at : /^\d+$/.test(item) ? Number(item) - 1 : -1;
    if (!items[i]) throw new Problem(`"${pack.name}" has no "${item}". It has: ${names.join(", ")}`);
    const by = pack.authors
      ?.map((a) => a.name)
      .filter(Boolean)
      .join(", ");
    return {
      stamp: stampFrom(`${pack.name}/${names[i]}`, items[i].elements, random),
      credit: by ? `${pack.name} by ${by}` : pack.name,
    };
  }
}
const suggest = (packs: Pack[], wanted: string) => {
  const words = plain(wanted)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2),
    hit = (s: string) => words.some((w) => plain(s).includes(w));
  const drawings = packs.flatMap((p) => (p.itemNames ?? []).filter(hit).map((n) => `${p.name}/${n}`)),
    named = packs.filter((p) => hit(p.name)).map((p) => `${p.name}/1`);
  const found = [...new Set([...drawings, ...named])].slice(0, 30);
  return found.length
    ? `Close: ${found.join(", ")}`
    : `Try another word. For people, see "Simple Characters" or "Stick people".`;
};
