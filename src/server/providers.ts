/**
 * Sites whose links mean something: which player or post a web address stands for, worked out from the address alone.
 * @module
 */
/** What a link leads to. */
export type LinkKind = "video" | "audio" | "image" | "post" | "embed" | "file" | "page";
/** What an address says about itself, before anything is fetched. */
export interface Card {
  kind: LinkKind;
  site: string;
  /** The site's own player or widget, for an iframe. */
  embed: string | null;
  aspect: number | null;
  /** Start time, in seconds. */
  at: number | null;
  /** Where the site describes the link in JSON. */
  oembed: string | null;
  image?: string;
  /** The picture itself, when the address is a page about it. */
  file?: string;
}
/** Gets the address, its path parts and its start time. Nothing back means "not one of mine". */
type Reader = (u: URL, s: string[], at: number | null) => Card | undefined;

const seconds = (v: string | null | undefined) => {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(v ?? "");
  return m && m[0] ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : null;
};
const oe = (base: string, url: string) =>
  `${base}${base.includes("?") ? "&" : "?"}url=${encodeURIComponent(url)}`;
const card = (kind: LinkKind, site: string, embed: string | null = null, more: Partial<Card> = {}): Card => ({
  kind,
  site,
  embed,
  aspect: null,
  at: null,
  oembed: null,
  ...more,
});
/** The usual shape of a video. */
export const WIDE = 16 / 9,
  /** The shape of a video made for phones. */
  TALL = 9 / 16;
/** What a file is, by the end of its name. */
export const MEDIA: Record<string, LinkKind> = {
  mp4: "video",
  webm: "video",
  mov: "video",
  mp3: "audio",
  wav: "audio",
  m4a: "audio",
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  avif: "image",
  pdf: "file",
};
const ID = /^[\w-]+$/,
  NUM = /^\d+$/;

const SITES: [string[], Reader][] = [
  [
    ["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "youtu.be"],
    (u, s, at) => {
      const short = u.hostname.endsWith("youtu.be"),
        list = u.searchParams.get("list");
      const id = short
        ? s[0]
        : s[0] === "watch"
          ? u.searchParams.get("v")
          : ["shorts", "live", "embed", "v"].includes(s[0])
            ? s[1]
            : null;
      const oembed = oe("https://www.youtube.com/oembed?format=json", u.href);
      if (/^[\w-]{11}$/.test(id ?? ""))
        return card(
          "video",
          "YouTube",
          `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&rel=0${at ? `&start=${at}` : ""}`,
          {
            aspect: s[0] === "shorts" ? TALL : WIDE,
            at,
            oembed,
            image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          },
        );
      if ((s[0] === "playlist" || id === "videoseries") && ID.test(list ?? ""))
        return card(
          "video",
          "YouTube",
          `https://www.youtube-nocookie.com/embed/videoseries?list=${list}&enablejsapi=1&rel=0`,
          { aspect: WIDE, oembed },
        );
    },
  ],
  [
    ["vimeo.com", "player.vimeo.com"],
    (u, s, at) => {
      const i = s.findIndex((x) => NUM.test(x));
      if (i < 0) return;
      const hash = u.searchParams.get("h") ?? (/^[\da-f]{6,}$/.test(s[i + 1] ?? "") ? s[i + 1] : null);
      return card(
        "video",
        "Vimeo",
        `https://player.vimeo.com/video/${s[i]}${hash && ID.test(hash) ? `?h=${hash}` : ""}${at ? `#t=${at}s` : ""}`,
        { aspect: WIDE, at, oembed: oe("https://vimeo.com/api/oembed.json", u.href) },
      );
    },
  ],
  [
    ["twitch.tv", "m.twitch.tv", "clips.twitch.tv"],
    (u, s, at) => {
      const player = (q: string, more: Partial<Card> = {}) =>
        card("video", "Twitch", `https://player.twitch.tv/?${q}&parent={host}&autoplay=false`, {
          aspect: WIDE,
          ...more,
        });
      const clip = u.hostname === "clips.twitch.tv" ? s[0] : s[1] === "clip" ? s[2] : null;
      if (clip && ID.test(clip))
        return card(
          "video",
          "Twitch",
          `https://clips.twitch.tv/embed?clip=${clip}&parent={host}&autoplay=false`,
          { aspect: WIDE },
        );
      if (s[0] === "videos" && NUM.test(s[1] ?? "")) {
        const c = player(`video=v${s[1]}`, { at });
        if (at) c.embed += `&time=${Math.floor(at / 3600)}h${Math.floor(at / 60) % 60}m${at % 60}s`;
        return c;
      }
      if (
        s.length === 1 &&
        /^\w{3,25}$/.test(s[0]) &&
        !["directory", "downloads", "jobs", "settings", "search", "videos"].includes(s[0])
      )
        return player(`channel=${s[0]}`);
    },
  ],
  [
    ["t.me", "telegram.me", "telegram.dog"],
    (u, s) => {
      // Telegram's own post widget. "/s/" is the web preview of the same channel; "/c/" is a private one, which has no public page.
      const [name, id] = s[0] === "s" ? s.slice(1) : s;
      if (/^[a-z]\w{3,31}$/i.test(name ?? "") && NUM.test(id ?? ""))
        return card(
          "post",
          "Telegram",
          `https://t.me/${name}/${id}?embed=1&dark=1${u.searchParams.has("single") ? "&single" : ""}`,
          { aspect: 4 / 5 },
        );
    },
  ],
  [
    ["giphy.com", "media.giphy.com", "i.giphy.com"],
    (u, s) => {
      const id =
        u.hostname === "giphy.com"
          ? ["gifs", "stickers", "embed"].includes(s[0])
            ? s[1]?.split("-").at(-1)
            : null
          : s[0] === "media"
            ? s.at(-2)
            : s[0]?.replace(/\.\w+$/, "");
      if (/^[a-z0-9]{8,}$/i.test(id ?? ""))
        return card("image", "Giphy", null, { file: `https://i.giphy.com/media/${id}/giphy.gif` });
    },
  ],
  [
    ["loom.com"],
    (u, s) => {
      if (["share", "embed"].includes(s[0]) && ID.test(s[1] ?? ""))
        return card("video", "Loom", `https://www.loom.com/embed/${s[1]}`, {
          aspect: WIDE,
          oembed: oe("https://www.loom.com/v1/oembed", u.href),
        });
    },
  ],
  [
    ["dailymotion.com", "dai.ly"],
    (u, s, at) => {
      const id = u.hostname === "dai.ly" ? s[0] : s[0] === "video" ? s[1]?.split("_")[0] : null;
      if (id && ID.test(id))
        return card(
          "video",
          "Dailymotion",
          `https://geo.dailymotion.com/player.html?video=${id}${at ? `&startTime=${at}` : ""}`,
          { aspect: WIDE, at, oembed: oe("https://www.dailymotion.com/services/oembed?format=json", u.href) },
        );
    },
  ],
  [
    ["tiktok.com"],
    (u, s) => {
      if (s[0]?.startsWith("@") && s[1] === "video" && NUM.test(s[2] ?? ""))
        return card("video", "TikTok", `https://www.tiktok.com/player/v1/${s[2]}`, {
          aspect: TALL,
          oembed: oe("https://www.tiktok.com/oembed", u.href),
        });
    },
  ],
  [
    ["streamable.com"],
    (u, s) => {
      if (s.length === 1 && /^[a-z0-9]{4,12}$/.test(s[0]))
        return card("video", "Streamable", `https://streamable.com/e/${s[0]}`, {
          aspect: WIDE,
          oembed: oe("https://api.streamable.com/oembed.json", u.href),
        });
    },
  ],
  [
    ["open.spotify.com"],
    (u, s) => {
      const [type, id] = s[0]?.startsWith("intl-") ? s.slice(1) : s;
      if (["track", "album", "playlist", "episode", "show", "artist"].includes(type) && ID.test(id ?? ""))
        return card("audio", "Spotify", `https://open.spotify.com/embed/${type}/${id}`, {
          aspect: 400 / (type === "track" || type === "episode" ? 152 : 352),
          oembed: oe("https://open.spotify.com/oembed", u.href),
        });
    },
  ],
  [
    ["soundcloud.com", "m.soundcloud.com"],
    (u, s) => {
      if (s.length < 2 || ["discover", "search", "you", "pages"].includes(s[0])) return;
      const clean = `https://soundcloud.com${u.pathname}`;
      return card(
        "audio",
        "SoundCloud",
        `https://w.soundcloud.com/player/?url=${encodeURIComponent(clean)}`,
        {
          aspect: 400 / (s[1] === "sets" ? 352 : 166),
          oembed: oe("https://soundcloud.com/oembed?format=json", clean),
        },
      );
    },
  ],
  [
    ["x.com", "twitter.com", "mobile.twitter.com", "mobile.x.com"],
    (u, s) => {
      const id = s[s.indexOf("status") + 1];
      if (s.includes("status") && NUM.test(id ?? ""))
        return card("post", "X", `https://platform.twitter.com/embed/Tweet.html?id=${id}&theme=dark`, {
          oembed: oe(
            "https://publish.twitter.com/oembed?omit_script=1&dnt=true",
            `https://twitter.com${u.pathname}`,
          ),
        });
    },
  ],
  [
    ["bsky.app"],
    (u, s) => {
      if (s[0] !== "profile" || s[2] !== "post" || !ID.test(s[3] ?? "")) return;
      // The embed needs the account's DID; a handle gets one later from oEmbed.
      return card(
        "post",
        "Bluesky",
        /^did:[a-z]+:[\w.-]+$/.test(s[1])
          ? `https://embed.bsky.app/embed/${s[1]}/app.bsky.feed.post/${s[3]}`
          : null,
        { oembed: oe("https://embed.bsky.app/oembed", u.href) },
      );
    },
  ],
  [
    ["reddit.com", "old.reddit.com", "new.reddit.com"],
    (u, s) => {
      if (["r", "user"].includes(s[0]) && s[2] === "comments" && ID.test(s[3] ?? ""))
        return card(
          "post",
          "Reddit",
          `https://embed.reddit.com${u.pathname.replace(/\/?$/, "/")}?embed=true&theme=dark`,
          { oembed: oe("https://www.reddit.com/oembed", u.href) },
        );
    },
  ],
  [
    ["instagram.com"],
    (u, s) => {
      if (["p", "reel", "tv"].includes(s[0]) && ID.test(s[1] ?? ""))
        return card("post", "Instagram", `https://www.instagram.com/${s[0]}/${s[1]}/embed`);
    },
  ],
  [
    ["docs.google.com"],
    (u, s) => {
      const names: Record<string, string> = {
        document: "Google Docs",
        spreadsheets: "Google Sheets",
        presentation: "Google Slides",
      };
      if (Object.hasOwn(names, s[0]) && s[1] === "d" && s[2] !== "e" && ID.test(s[2] ?? ""))
        return card("embed", names[s[0]], `https://docs.google.com/${s[0]}/d/${s[2]}/preview`, {
          aspect: s[0] === "presentation" ? WIDE : 4 / 3,
        });
    },
  ],
  [
    ["drive.google.com"],
    (u, s) => {
      if (s[0] === "file" && s[1] === "d" && ID.test(s[2] ?? ""))
        return card("embed", "Google Drive", `https://drive.google.com/file/d/${s[2]}/preview`, {
          aspect: 4 / 3,
        });
    },
  ],
  [
    ["google.com", "maps.google.com"],
    (u, s) => {
      if (u.hostname !== "maps.google.com" && s[0] !== "maps") return;
      const map = (embed: string) => card("embed", "Google Maps", embed, { aspect: 4 / 3 });
      if (s[1] === "embed") return map(`https://www.google.com${u.pathname}${u.search}`);
      const spot = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?)z)?/.exec(u.pathname);
      const q =
        s[1] === "place" || s[1] === "search"
          ? decode2(s[2] ?? "").replaceAll("+", " ")
          : (u.searchParams.get("q") ?? u.searchParams.get("query") ?? (spot && `${spot[1]},${spot[2]}`));
      if (q)
        return map(
          `https://www.google.com/maps?q=${encodeURIComponent(q)}${spot?.[3] ? `&z=${Math.round(+spot[3])}` : ""}&output=embed`,
        );
    },
  ],
  [
    ["figma.com"],
    (u, s) => {
      if (!["file", "design", "proto", "board", "slides", "deck"].includes(s[0]) || !ID.test(s[1] ?? ""))
        return;
      const node = u.searchParams.get("node-id");
      return card(
        "embed",
        "Figma",
        `https://embed.figma.com/${s[0] === "file" ? "design" : s[0]}/${s[1]}?embed-host=flipbook${node ? `&node-id=${encodeURIComponent(node)}` : ""}`,
        { aspect: 4 / 3, oembed: oe("https://www.figma.com/api/oembed", u.href) },
      );
    },
  ],
  [
    ["codepen.io"],
    (u, s) => {
      if (["pen", "full", "details"].includes(s[1]) && ID.test(s[0]) && ID.test(s[2] ?? ""))
        return card(
          "embed",
          "CodePen",
          `https://codepen.io/${s[0]}/embed/${s[2]}?default-tab=result&theme-id=dark`,
          { aspect: 4 / 3, oembed: oe("https://codepen.io/api/oembed?format=json", u.href) },
        );
    },
  ],
  [
    ["gist.github.com"],
    (u, s) => {
      if (s.length) return card("page", "GitHub Gist");
    },
  ],
];

/** Undo percent-encoding, or leave the text alone when it is broken. */
export const decode2 = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
/** The host without "www.". */
export const bare = (u: URL) => u.hostname.replace(/^www\./, "");

/** What an address says about itself. null when it says nothing special. Fetches nothing. */
export function provider(url: string): Card | null {
  const u = URL.parse(url);
  if (!u) return null;
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const host = bare(u),
    s = u.pathname.split("/").filter(Boolean);
  const at = seconds(
    u.searchParams.get("t") ?? u.searchParams.get("start") ?? /^#t=(\w+)$/.exec(u.hash)?.[1],
  );
  const site = SITES.find(([hosts]) => hosts.includes(host));
  const found = site?.[1](u, s, at);
  if (found) return found;
  const ext = /\.(\w+)$/.exec(u.pathname)?.[1].toLowerCase() ?? "";
  return Object.hasOwn(MEDIA, ext) ? card(MEDIA[ext], host) : null;
}
