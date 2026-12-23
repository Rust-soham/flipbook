/**
 * GIFs, videos and embeds. Files are kept next to the board so they still play offline; sites stay live in a frame.
 * @module
 */
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { finished } from "node:stream/promises";
import { codeOf, Problem } from "../domain/problem.ts";
import type { Media, Picture } from "../domain/model.ts";
import { fetchSafe, type Fetch } from "./fetch-safe.ts";
import { readLink } from "./link.ts";
import { provider } from "./providers.ts";

const TYPES: Record<string, string> = {
  webm: "video/webm",
  mp4: "video/mp4",
  mp3: "audio/mpeg",
  gif: "image/gif",
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
};
const MB = 1e6;
const LIMIT = { upload: 1500 * MB, download: 80 * MB, cover: 8 * MB };
const UNKNOWN = "That is not a GIF, picture or video Flipbook can play. Use GIF, MP4 or WebM.";
const newName = () => randomBytes(6).toString("hex");

/** What a file is. This trusts the bytes, not the label. */
export const sniff = (b: Buffer) => {
  const s = b.subarray(0, 16).toString("latin1");
  if (/^GIF8[79]a/.test(s)) return "gif";
  if (s.startsWith("\x89PNG")) return "png";
  if (s.startsWith("\xff\xd8\xff")) return "jpg";
  if (s.startsWith("\x1a\x45\xdf\xa3")) return "webm";
  if (s.startsWith("RIFF") && s.slice(8, 12) === "WEBP") return "webp";
  if (s.slice(4, 8) === "ftyp") return /avif|avis/.test(s.slice(8, 12)) ? "avif" : "mp4";
  return null;
};

/** Width and height, for the formats that say so in their first bytes. */
export const sizeOf = (b: Buffer): [number, number] | null => {
  const type = sniff(b);
  if (type === "gif") return [b.readUInt16LE(6), b.readUInt16LE(8)];
  if (type === "png") return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (type === "webp") {
    const kind = b.toString("latin1", 12, 16);
    if (kind === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
    if (kind === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    const bits = b.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
  }
  if (type !== "jpg") return null;
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
    const marker = b[i + 1],
      frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (frame) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  }
  return null;
};

/** Save bytes we already have. Returns the file name. */
export const keep = (dir: string, bytes: Buffer) => {
  const type = sniff(bytes);
  if (!type) throw new Problem(UNKNOWN);
  fs.mkdirSync(dir, { recursive: true });
  const file = `${newName()}.${type}`;
  fs.writeFileSync(path.join(dir, file), bytes);
  return file;
};

/** Save an upload as it arrives, so a long video never sits in memory. */
export const receive = async (req: AsyncIterable<Buffer>, dir: string, max = LIMIT.upload) => {
  fs.mkdirSync(dir, { recursive: true });
  const name = newName(),
    part = path.join(dir, `.${name}.part`),
    out = fs.createWriteStream(part),
    done = finished(out);
  done.catch(() => {}); // reported below, by whichever await meets it first
  let size = 0,
    head: Buffer | null = null;
  try {
    for await (const chunk of req) {
      head ??= chunk;
      size += chunk.length;
      if (size > max) throw new Problem("That file is too big. The limit is 1.5 GB.", 413);
      if (!out.write(chunk)) await Promise.race([once(out, "drain"), done]);
    }
    out.end();
    await done;
    const type = head && sniff(head);
    if (!type) throw new Problem(UNKNOWN);
    fs.renameSync(part, path.join(dir, `${name}.${type}`));
    return `${name}.${type}`;
  } catch (e) {
    out.destroy();
    fs.rmSync(part, { force: true });
    if (codeOf(e) === "ENOSPC") throw new Problem("The disk is full, so the file was not saved.", 507);
    throw e;
  }
};

/** Serve a saved file, with byte ranges so videos can seek. False when there is no such file. */
export const serve = (req: IncomingMessage, res: ServerResponse, dir: string, name: string) => {
  const file = path.join(dir, path.basename(name)),
    type = TYPES[path.extname(file).slice(1)];
  if (!type || !fs.existsSync(file)) return false;
  const { size } = fs.statSync(file);
  const headers = {
    "content-type": type,
    "accept-ranges": "bytes",
    "x-content-type-options": "nosniff",
    "cache-control": "private, max-age=31536000, immutable",
  };
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "") ?? [];
  if (!first && !last) {
    res.writeHead(200, { ...headers, "content-length": size });
    fs.createReadStream(file).pipe(res);
    return true;
  }
  const start = first ? Number(first) : Math.max(0, size - Number(last)),
    end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  if (start > end) {
    res.writeHead(416, { "content-range": `bytes */${size}` }).end();
    return true;
  }
  res.writeHead(206, {
    ...headers,
    "content-length": end - start + 1,
    "content-range": `bytes ${start}-${end}/${size}`,
  });
  fs.createReadStream(file, { start, end }).pipe(res);
  return true;
};

/** A picture or GIF to draw with: from a link, or a file that is already next to the board. */
export const pictureFrom = async (link: string, dir: string, get?: Fetch): Promise<Picture> => {
  const own = /^\/api\/media\/([\w-]+\.\w+)$/.exec(link)?.[1],
    { kind, src } = own ? { kind: "image", src: link } : await resolve(link, dir, get),
    file = path.basename(src);
  if (kind !== "image")
    throw new Problem("That is not a picture or a GIF. Use embed() for videos and sites.");
  let bytes: Buffer;
  try {
    bytes = fs.readFileSync(path.join(dir, file));
  } catch {
    throw new Problem("There is no such file next to the board.", 404);
  }
  const size = sizeOf(bytes);
  if (!size) throw new Problem("Use a PNG, JPEG, WebP or GIF.");
  return { file, type: TYPES[path.extname(file).slice(1)], w: size[0], h: size[1] };
};

/** What to put on the board for a link. `get` is swapped out in tests. */
export const resolve = async (link: string, dir: string, get: Fetch = fetchSafe): Promise<Media> => {
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    throw new Problem("That is not a link.");
  }
  if (/^(t|telegram)\.me$/.test(u.hostname) && u.pathname.startsWith("/c/"))
    throw new Problem(
      "That Telegram post is in a private channel, and Telegram only lets public posts be embedded. Save the video from Telegram and drop the file here.",
    );

  const download = async (url: string, max: number) => {
    const r = await get(url, { max, timeout: 45_000 });
    if (r.status >= 400) throw new Problem(`${u.hostname} answered ${r.status}.`, 502);
    if (r.cut)
      throw new Problem(
        `That file is over ${Math.round(max / MB)} MB. Download it and drop the file on the board.`,
        413,
      );
    return r.body;
  };
  /** A file of our own, from a direct link. */
  const saved = async (url: string, about: Pick<Media, "site" | "title">): Promise<Media> => {
    const bytes = await download(url, LIMIT.download),
      size = sizeOf(bytes),
      file = keep(dir, bytes);
    return {
      src: `/api/media/${file}`,
      kind: /\.(mp4|webm)$/.test(file) ? "video" : "image",
      url: u.href,
      ...about,
      ...(size?.[1] && { aspect: size[0] / size[1], w: size[0] }),
    };
  };
  /** A cover picture is nice to have, so trouble getting one is not an error. */
  const cover = async (url: string | null | undefined) => {
    if (!url) return null;
    try {
      return `/api/media/${keep(dir, await download(url, LIMIT.cover))}`;
    } catch {
      return null;
    }
  };

  const site = provider(u.href);
  if (site?.file) return saved(site.file, { site: site.site });
  if (site && !site.embed && !site.oembed && (site.kind === "image" || site.kind === "video"))
    return saved(u.href, { site: site.site });
  if (/(^|\.)tenor\.com$/.test(u.hostname)) {
    const card = await readLink(u.href, { fetch: get });
    if (card.image) return saved(card.image, { site: "Tenor", title: card.title });
  }
  if (site?.site === "Telegram" && site.embed) {
    const html = (await get(site.embed, { max: 2 * MB })).body.toString("utf8");
    if (html.includes("tgme_widget_message_error"))
      throw new Problem("Telegram says that post does not exist, or its channel is private.", 404);
    const picture =
      /tgme_widget_message_video_thumb"[^>]*url\('([^']+)'/.exec(html)?.[1] ??
      /tgme_widget_message_photo_wrap[^>]*url\('([^']+)'/.exec(html)?.[1];
    const owner = /tgme_widget_message_owner_name[^>]*>(?:<span[^>]*>)?([^<]+)/.exec(html)?.[1];
    return {
      url: u.href,
      kind: "frame",
      site: "Telegram",
      src: site.embed,
      aspect: site.aspect,
      fit: true,
      title: owner ?? "Telegram",
      poster: await cover(picture),
    };
  }
  const page = await readLink(u.href, { fetch: get }).catch((e: unknown) => {
    if (codeOf(e) === "EBLOCKED" && !site?.embed) throw e;
    return null;
  });
  // Short links only show what they are once followed.
  const src = site?.embed ? (page?.embed ?? site.embed) : site ? null : page?.embed;
  if (!src)
    throw new Problem(
      "That site cannot play inside the board. Try YouTube, Vimeo, Telegram, TikTok, X, Instagram, Spotify, Giphy or Tenor, or drop in a GIF or video file.",
    );
  return {
    url: site ? u.href : (page?.url ?? u.href),
    kind: "frame",
    site: site?.site ?? page?.site ?? undefined,
    src,
    aspect: site?.aspect ?? page?.aspect ?? 4 / 5,
    title: page?.title ?? site?.site,
    poster: await cover(site?.image ?? page?.image),
  };
};
