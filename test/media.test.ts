import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Reply } from "../src/server/fetch-safe.ts";
import { pictureFrom, resolve, sniff, sizeOf, keep } from "../src/server/media.ts";
import { provider } from "../src/server/providers.ts";
import { build } from "../src/server/script.ts";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fb-"));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const gif = Buffer.concat([Buffer.from("GIF89a"), Buffer.from([64, 1, 200, 0]), Buffer.alloc(20)]),
  page = (h: string, status = 200): Reply => ({
    status,
    headers: {},
    cut: false,
    type: "text/html",
    url: "https://t.me/x",
    body: Buffer.from(h),
  });
test("files are judged by their bytes", () => {
  assert.equal(sniff(gif), "gif");
  assert.deepEqual(sizeOf(gif), [320, 200]);
  assert.equal(sniff(Buffer.from("<html><script>")), null);
  assert.throws(() => keep(dir, Buffer.from("<svg onload=x>")), /not a GIF/);
});
test("Telegram links become its own post widget", async () => {
  for (const u of ["https://t.me/durov/43", "https://t.me/s/durov/43", "https://telegram.me/durov/43"])
    assert.equal(provider(u)?.embed, "https://t.me/durov/43?embed=1&dark=1");
  assert.equal(provider("https://t.me/durov"), null);
  await assert.rejects(resolve("https://t.me/c/123/4", dir), /private channel/);
  const m = await resolve("https://t.me/durov/43", dir, async (u) =>
    u.includes("embed=1")
      ? page(
          `<a class="tgme_widget_message_owner_name" href="#"><span dir="auto">Pavel</span></a><i class="tgme_widget_message_video_thumb" style="background-image:url('https://cdn/x.jpg')"></i>`,
        )
      : { ...page(""), body: gif },
  );
  assert.equal(m.title, "Pavel");
  assert.match(m.poster ?? "", /^\/api\/media\/\w+\.gif$/);
  assert.equal(m.fit, true);
  await assert.rejects(
    resolve("https://t.me/durov/9", dir, async () => page('<div class="tgme_widget_message_error">')),
    /does not exist/,
  );
});
test("a GIF link is saved, with its shape", async () => {
  const m = await resolve("https://giphy.com/gifs/cat-JIX9t2j0ZTN9S", dir, async () => ({
    ...page(""),
    body: gif,
  }));
  assert.equal(m.kind, "image");
  assert.equal(m.aspect, 1.6);
  await assert.rejects(
    resolve("https://a.com/x.gif", dir, async () => page("<html>")),
    /not a GIF/,
  );
});
test("links into this computer are refused", async () => {
  for (const u of [
    "http://127.0.0.1:3220/x.gif",
    "http://localhost/x.gif",
    "http://192.168.1.1/a.mp4",
    "file:///etc/passwd",
    "javascript:alert(1)",
  ])
    await assert.rejects(resolve(u, dir));
});
test("scripts can place embeds next to things", () => {
  const { api, finish } = build({ folders: [], scenes: [], steps: [], files: {} });
  api.canvas("m");
  const e = api.embed("https://www.youtube.com/watch?v=aircAruvnKk", { w: 480 }),
    t = api.text("below", { below: e });
  assert.equal(e.h, 270);
  assert.ok(t.y > e.y + 270);
  const drawn = finish().flatMap((o) => (o.op === "step" ? o.step.elements : [])),
    media = drawn.find((x) => x.type === "embeddable")?.customData?.embed;
  assert.ok(media && "pending" in media);
});
test("a picture for the drawing comes from our own folder too, and must be a picture", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flip-")),
    png = Buffer.concat([
      Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
      Buffer.alloc(8),
      Buffer.from([0, 0, 1, 0, 0, 0, 0, 128]),
    ]);
  const file = keep(dir, png);
  assert.deepEqual(await pictureFrom(`/api/media/${file}`, dir), { file, type: "image/png", w: 256, h: 128 });
  await assert.rejects(pictureFrom("/api/media/none.png", dir), /no such file/);
  await assert.rejects(pictureFrom("/api/media/../../x.png", dir), /not a link/);
  fs.rmSync(dir, { recursive: true });
});
