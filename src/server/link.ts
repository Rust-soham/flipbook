/**
 * Turns a web address into a card: title, author, picture, and the player or widget to show in its place.
 * @module
 */
import type { IncomingHttpHeaders } from "node:http";
import { codeOf, messageOf } from "../domain/problem.ts";
import { fetchSafe, httpUrl, type Fetch, type FetchOptions, type Reply } from "./fetch-safe.ts";
import { MEDIA, WIDE, bare, decode2, provider, type LinkKind } from "./providers.ts";

/* ---- reading HTML ---- */
type Attrs = Record<string, string>;
/** A tag, the text between two tags, or the untouched inside of a script or style. */
type Token = { text?: string; raw?: string; tag?: string; close?: boolean; attrs?: Attrs };

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  sbquo: "‚",
  ldquo: "“",
  rdquo: "”",
  bdquo: "„",
  middot: "·",
  bull: "•",
  copy: "©",
  reg: "®",
  trade: "™",
  euro: "€",
  pound: "£",
  yen: "¥",
  cent: "¢",
  sect: "§",
  deg: "°",
  plusmn: "±",
  times: "×",
  divide: "÷",
  laquo: "«",
  raquo: "»",
  szlig: "ß",
  aelig: "æ",
  oslash: "ø",
  larr: "←",
  rarr: "→",
  thinsp: " ",
  ensp: " ",
  emsp: " ",
  shy: "",
  zwj: "",
  zwnj: "",
};
const MARKS: Record<string, string> = {
  grave: "\u0300",
  acute: "\u0301",
  circ: "\u0302",
  tilde: "\u0303",
  uml: "\u0308",
  ring: "\u030a",
  cedil: "\u0327",
  caron: "\u030c",
};
const entities = (s: string) =>
  s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] === "#") {
      const n = /x/i.test(e[1]) ? parseInt(e.slice(2), 16) : +e.slice(1);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    }
    const mark = /^([a-z])(grave|acute|circ|tilde|uml|ring|cedil|caron)$/i.exec(e);
    return NAMED[e] ?? (mark ? (mark[1] + MARKS[mark[2].toLowerCase()]).normalize() : all);
  });

const clean = (v: unknown, max = 300) => {
  if (typeof v !== "string") return null;
  const s = entities(v).replace(/\s+/g, " ").trim();
  return s ? (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s) : null;
};

const RAW = new Set(["script", "style", "textarea", "title", "xmp"]);
/** A forgiving, linear tag scanner: enough for metadata and reading text, with no dependency. */
function* scan(html: string): Generator<Token> {
  const name = /(\/?)([a-z][^\s/>"'<]*)/iy,
    edge = /[<>]/g,
    attr = /[\s/]*([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/y;
  let i = 0,
    from = 0;
  while ((i = html.indexOf("<", i)) >= 0) {
    if (html.startsWith("<!--", i)) {
      if (i > from) yield { text: html.slice(from, i) };
      const end = html.indexOf("-->", i + 4);
      i = from = end < 0 ? html.length : end + 3;
      continue;
    }
    name.lastIndex = i + 1;
    const m = name.exec(html);
    if (!m) {
      i++;
      continue;
    }
    if (i > from) yield { text: html.slice(from, i) };
    const tag = m[2].toLowerCase(),
      attrs: Attrs = Object.create(null);
    let at = name.lastIndex,
      a: RegExpExecArray | null;
    for (attr.lastIndex = at; (a = attr.exec(html)); at = attr.lastIndex)
      attrs[a[1].toLowerCase()] ??= a[2] ?? a[3] ?? a[4] ?? "";
    // One search for either bracket: looking for ">" alone would rescan a broken page for every tag.
    edge.lastIndex = at;
    const e = edge.exec(html);
    i = from = !e ? html.length : e[0] === ">" ? e.index + 1 : e.index;
    yield { tag, close: !!m[1], attrs };
    if (!m[1] && RAW.has(tag)) {
      const end = new RegExp(`</${tag}`, "gi");
      end.lastIndex = i;
      const stop = end.exec(html)?.index ?? html.length;
      yield { raw: html.slice(i, stop) };
      i = from = stop;
    }
  }
  if (from < html.length) yield { text: html.slice(from) };
}

/** Loosely shaped JSON from somebody else's page: read with care, never trusted. */
type Json = Record<string, any>;
type Meta = Record<"title" | "desc" | "site" | "author" | "date" | "image", unknown> & { links: Attrs[] };

const metadata = (html: string): Meta => {
  const meta: Attrs = Object.create(null),
    ld: any[] = [],
    links: Attrs[] = [];
  let title: string | null = null,
    open: Token | null = null;
  for (const t of scan(html)) {
    if (t.raw != null) {
      if (open?.tag === "title") title ??= t.raw;
      if (open?.tag === "script" && open.attrs?.type?.toLowerCase() === "application/ld+json") {
        try {
          ld.push(JSON.parse(t.raw));
        } catch {
          /* broken JSON-LD is common */
        }
      }
    }
    if (!t.tag || t.close) continue;
    open = t;
    const attrs = t.attrs ?? {};
    const key = (attrs.property ?? attrs.name ?? attrs.itemprop)?.toLowerCase();
    if (t.tag === "meta" && key && attrs.content) meta[key] ??= attrs.content;
    if (t.tag === "link") links.push(attrs);
  }
  const nodes: Json[] = ld
    .flat()
    .flatMap((n) => n?.["@graph"] ?? n)
    .filter((n) => n && typeof n === "object");
  const main =
    nodes.find((n) => n.headline) ??
    nodes.find((n) => /Article|Posting|VideoObject|WebPage|Product|Recipe|Event/.test(String(n["@type"]))) ??
    {};
  const one = (v: any) => (Array.isArray(v) ? v[0] : v);
  const author = one(main.author),
    image = one(main.image) ?? one(main.thumbnailUrl);
  return {
    links,
    title: meta["og:title"] ?? meta["twitter:title"] ?? main.headline ?? title ?? main.name,
    desc: meta["og:description"] ?? meta["twitter:description"] ?? meta.description ?? main.description,
    site: meta["og:site_name"] ?? meta["application-name"],
    author: (typeof author === "string" ? author : author?.name) ?? meta.author ?? meta["article:author"],
    date:
      meta["article:published_time"] ??
      main.datePublished ??
      main.uploadDate ??
      meta.datepublished ??
      meta.date,
    image:
      meta["og:image:secure_url"] ??
      meta["og:image"] ??
      meta["og:image:url"] ??
      meta["twitter:image"] ??
      meta["twitter:image:src"] ??
      image?.url ??
      image,
  };
};

const BLOCK = new Set(
  "address article blockquote caption dd details dialog div dl dt fieldset figcaption figure h1 h2 h3 h4 h5 h6 hr li main ol p pre section summary table tbody td th thead tr ul".split(
    " ",
  ),
);
const VOID = new Set("area base br col embed hr img input link meta source track wbr".split(" "));
const CHROME = [
  "script",
  "style",
  "nav",
  "header",
  "footer",
  "aside",
  "form",
  "noscript",
  "template",
  "svg",
  "button",
  "select",
  "iframe",
  "title",
];

const readable = (html: string, dropped = CHROME): string => {
  const skip = new Set(dropped),
    stack: { tag: string; hidden: boolean; main: boolean; article: boolean }[] = [],
    body: string[] = [],
    main: string[] = [],
    articles: string[][] = [];
  let article: string[] = [];
  const put = (s: string) => {
    if (stack.at(-1)?.hidden) return;
    body.push(s);
    if (stack.at(-1)?.main) main.push(s);
    if (stack.at(-1)?.article) article.push(s);
  };
  for (const t of scan(html)) {
    if (t.text != null) put(entities(t.text).replace(/\s+/g, " "));
    if (!t.tag) continue;
    if (t.tag === "br") put("\n");
    else if (BLOCK.has(t.tag)) put("\n\n");
    if (VOID.has(t.tag)) continue;
    if (t.close) {
      const i = stack.findLastIndex((e) => e.tag === t.tag);
      if (i >= 0) stack.length = i;
      if (BLOCK.has(t.tag)) put("\n\n");
    } else if (stack.length < 500) {
      const up = stack.at(-1),
        a = t.attrs ?? {};
      if (t.tag === "article" && !up?.article) articles.push((article = []));
      stack.push({
        tag: t.tag,
        hidden:
          !!up?.hidden ||
          skip.has(t.tag) ||
          "hidden" in a ||
          a["aria-hidden"] === "true" ||
          /\bmw-editsection\b/.test(a.class ?? ""),
        main: !!up?.main || t.tag === "main" || a.role === "main",
        article: !!up?.article || t.tag === "article",
      });
    }
  }
  const join = (parts: string[]) =>
    parts
      .join("")
      .replace(/[^\S\n]+/g, " ")
      .replace(/ ?\n ?/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  const m = join(main),
    a = articles.map(join).reduce((x, y) => (y.length > x.length ? y : x), "");
  // A page of teasers has many small articles; then <main> is the better reading.
  const text = a.length > 200 && a.length >= m.length / 2 ? a : m.length > 200 ? m : join(body);
  // Some sites wrap the whole page in one <form>.
  if (text.length < 200 && dropped.includes("form")) {
    const again = readable(
      html,
      dropped.filter((d) => d !== "form"),
    );
    if (again.length > text.length) return again;
  }
  return text.slice(0, 60000).trimEnd();
};

/** The words of a post, from the blockquote that oEmbed hands out. */
const quoted = (html: unknown): { quote: string | null; date: string | null } => {
  const words: string[] = [],
    dates: string[] = [];
  let p = false,
    a = false;
  for (const t of scan(String(html ?? ""))) {
    if (t.tag === "p") {
      p = !t.close;
      if (t.close) words.push("\n");
    } else if (t.tag === "a") a = !t.close;
    else if (t.tag === "br" && p) words.push("\n");
    else if (t.text != null) {
      if (p) words.push(t.text);
      else if (a) dates.push(t.text);
    }
  }
  const quote = entities(words.join(""))
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();
  return { quote: quote || null, date: dates.at(-1) ?? null };
};

const day = (v: unknown) => {
  if (typeof v !== "string") return null;
  const iso = /^\s*(\d{4}-\d{2}-\d{2})/.exec(v);
  if (iso) return iso[1];
  const d = new Date(v.trim());
  return /\d{4}/.test(v) && !Number.isNaN(+d)
    ? [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-")
    : null;
};

/** May a page on http://localhost put this one in a frame? */
const framable = (headers: IncomingHttpHeaders) => {
  if (headers["x-frame-options"] != null) return false;
  // Several policies arrive comma-joined, and every one of them must agree.
  return String(headers["content-security-policy"] ?? "")
    .split(",")
    .every((policy) => {
      const rule = policy
        .split(";")
        .map((d) => d.trim().split(/\s+/))
        .find((d) => d[0].toLowerCase() === "frame-ancestors");
      return (
        !rule ||
        rule
          .slice(1)
          .some((src) => ["*", "http:", "http://localhost:*", "http://*:*"].includes(src.toLowerCase()))
      );
    });
};

const decodeBody = (res: Reply) => {
  const label =
    /charset=["']?([\w-]+)/i.exec(res.headers["content-type"] ?? "")?.[1] ??
    /<meta[^<>]+charset=["']?([\w-]+)/i.exec(res.body.subarray(0, 4096).toString("latin1"))?.[1];
  try {
    return new TextDecoder(label ?? "utf-8").decode(res.body);
  } catch {
    return res.body.toString("utf8");
  }
};

const REASONS: Record<string, string> = {
  ENOTFOUND: "no such site",
  EAI_AGAIN: "could not look the site up",
  ECONNREFUSED: "the site refused the connection",
  ECONNRESET: "the connection dropped",
  ETIMEDOUT: "the site took too long",
  ENETUNREACH: "no network",
  EHOSTUNREACH: "the site cannot be reached",
};
const reason = (e: unknown) => {
  const code = codeOf(e) ?? "",
    message = messageOf(e);
  if (REASONS[code]) return REASONS[code];
  if (/cert|SSL|TLS/i.test(`${code} ${message}`)) return "the site's certificate is not trusted";
  return message === "too many redirects" ? message : "the page could not be read";
};

const titleFrom = (u: URL) => {
  const seg = decode2(u.pathname.split("/").filter(Boolean).at(-1) ?? "")
    .replace(/\.\w{1,5}$/, "")
    .replace(/[-_+]+/g, " ")
    .trim();
  // Ids and route words say nothing to a reader.
  return /[a-z]{3}/i.test(seg) &&
    !/^(watch|index|status|view|edit|preview|playlist|embed)$/i.test(seg) &&
    !(/\d/.test(seg) && !seg.includes(" "))
    ? clean(seg)
    : bare(u);
};

const webUrl = (v: unknown, base?: URL) => {
  if (typeof v !== "string" || !v.trim()) return null;
  try {
    const u = new URL(entities(v.trim()), base);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
};

/** All that is known about a link. */
export interface Link {
  url: string;
  kind: LinkKind;
  site: string | null;
  title: string | null;
  image: string | null;
  embed: string | null;
  aspect: number | null;
  desc: string | null;
  /** The page allows being shown in a frame. */
  frameable: boolean;
  /** The readable text of an article. */
  text: string | null;
  /** The words of a post. */
  quote: string | null;
  author: string | null;
  date: string | null;
  at: number | null;
  /** What went wrong, for a note on the card. */
  error?: string;
}

/**
 * Find out what a link is, from its address, the site's own description of it, and its page.
 *
 * @returns The card. When the site did not answer, `error` says so and the rest is what the address gave away.
 * @throws Problem when the address is not allowed.
 */
export async function readLink(url: string, opts: FetchOptions & { fetch?: Fetch } = {}) {
  const u = httpUrl(url),
    get = opts.fetch ?? fetchSafe;
  let p = provider(u.href),
    error: string | null = null,
    page: Reply | null = null,
    meta: Meta | null = null,
    data: Json | null = null,
    final = u;

  // A failure is a note on the card; a forbidden address is the one thing that must surface.
  const attempt = async (target: string, more: FetchOptions = {}): Promise<Reply | null> => {
    try {
      const res = await get(target, { ...opts, ...more });
      if (res.status >= 400) {
        error ??= `the site answered ${res.status}`;
        return null;
      }
      return res;
    } catch (e) {
      if (codeOf(e) === "EBLOCKED") throw e;
      error ??= reason(e);
      return null;
    }
  };
  const oembed = async (endpoint: string): Promise<Json | null> => {
    const res = await attempt(endpoint);
    try {
      const d = res && JSON.parse(res.body.toString("utf8"));
      return d && typeof d === "object" ? d : null;
    } catch {
      error ??= "the site sent an unreadable answer";
      return null;
    }
  };

  const media = p && !p.embed && !p.oembed && Object.values(MEDIA).includes(p.kind) && p.site === bare(u);
  // Posts get all they need from oEmbed, and their pages are empty shells.
  const needPage = !(p?.kind === "post" && p.oembed);
  [data, page] = await Promise.all([
    p?.oembed ? oembed(p.oembed) : null,
    needPage ? attempt(u.href, media ? { max: 4096 } : {}) : null,
  ]);
  if (p?.kind === "post" && p.oembed && !data) page = await attempt(u.href);

  if (page) {
    final = new URL(page.url);
    if (final.hostname === "accounts.google.com") {
      error ??= "this needs a sign-in";
      page = null;
      final = u;
    }
  }
  // Short links only show what they are once followed.
  if (!p && final.href !== u.href) {
    p = provider(final.href);
    if (p?.oembed) data = await oembed(p.oembed);
  }

  const html = page && /^(text\/html|application\/xhtml\+xml)$/.test(page.type) ? decodeBody(page) : null;
  if (html) meta = metadata(html);
  // A media-looking path that turns out to be a web page is a page.
  if (html && media) p = null;

  // Mastodon lives on any host, so it is recognised by what its page offers.
  let mastodon = false;
  if (!p && meta && /^\/@[\w.@-]+\/\d+\/?$/.test(final.pathname)) {
    const link = meta.links.find((l) => l.type === "application/json+oembed" && l.href);
    const endpoint = webUrl(link?.href, final);
    if (endpoint) {
      data = await oembed(endpoint);
      mastodon = !!data;
    }
  }

  // Sites that wall off robots still send a generic page; do not let it describe a video oEmbed has named.
  if (
    meta &&
    data?.title &&
    !mastodon &&
    !clean(meta.title, 1000)?.includes(clean(data.title, 40)?.replace(/…$/, "") ?? "")
  )
    meta = null;
  if (data || meta) error = null;

  const kind = mastodon
    ? "post"
    : (p?.kind ??
      (page && !html
        ? /^image\//.test(page.type)
          ? "image"
          : /^video\//.test(page.type)
            ? "video"
            : /^audio\//.test(page.type)
              ? "audio"
              : "file"
        : "page"));
  const words = kind === "post" ? quoted(data?.html) : { quote: null, date: null };
  if (kind === "post") words.quote ??= clean(p?.site === "Reddit" ? data?.title : meta?.desc, 2000);
  const author = clean(data?.author_name ?? meta?.author);
  const title =
    clean(data?.title) ??
    (kind === "post" && words.quote
      ? clean(author ? `${author}: ${words.quote}` : words.quote)
      : clean(meta?.title)) ??
    titleFrom(u);
  let embed = p?.embed ?? null;
  if (!embed && p?.site === "Bluesky") {
    const m = /data-bluesky-uri="at:\/\/(did:[a-z]+:[\w.-]+)\/app\.bsky\.feed\.post\/([\w-]+)"/.exec(
      data?.html ?? "",
    );
    if (m) embed = `https://embed.bsky.app/embed/${m[1]}/app.bsky.feed.post/${m[2]}`;
  }
  const ordinary = !embed && kind !== "post";

  const out: Link = {
    url: (p && final.href !== u.href && provider(u.href) === null ? final : u).href,
    kind,
    site: clean(data?.provider_name ?? meta?.site, 80) ?? (error ? bare(u) : (p?.site ?? bare(final))),
    title,
    desc: clean(data?.description ?? (kind === "post" ? null : meta?.desc), 600),
    image:
      p?.image ??
      webUrl(data?.thumbnail_url ?? meta?.image, final) ??
      (kind === "image" && !error ? final.href : null),
    embed,
    aspect: p?.aspect ?? (kind === "video" ? WIDE : null),
    frameable: ordinary && !!page && framable(page.headers),
    text: ordinary && kind === "page" && html ? readable(html) || null : null,
    quote: words.quote,
    author,
    date: day(data?.upload_date ?? meta?.date ?? words.date),
    at: p?.at ?? null,
  };
  if (error) out.error = error;
  return out;
}
