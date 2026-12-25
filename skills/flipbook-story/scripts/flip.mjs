#!/usr/bin/env node
// flip.mjs build DIR            script.txt + deck.js + media/ (+ voice/) -> canvases on the board
// flip.mjs look DIR             DIR/look/1.png, 2.png ...: each canvas, all its steps on one sheet (board open in a browser)
// flip.mjs look DIR LINE SEC    DIR/look/line.png: one line of the script, SEC seconds after its step starts (default: its end)
// FLIPBOOK_URL says where the board is; default http://localhost:3220
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
const U = process.env.FLIPBOOK_URL || `http://127.0.0.1:${process.env.PORT || 3220}`, here = import.meta.dirname, [cmd, a, b, c] = process.argv.slice(2);
const call = async (p, body, raw) => {
  const r = await fetch(`${U}/api/${p}`, body === undefined ? {} : { method: "POST", headers: raw ? {} : { "content-type": "application/json" }, body: raw ? body : JSON.stringify(body) }).catch(() => { throw new Error(`No board at ${U}. Start it with "npm start" in the Flipbook folder.`); });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
};
const build = async (dir) => {
  const at = (...p) => path.join(dir, ...p), has = (p) => fs.existsSync(at(p));
  const says = fs.readFileSync(at("script.txt"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && l[0] !== "#").map((l) => l.replace(/\{([^|}]*)\|[^}]*\}/g, "$1"));
  const take = has("voice/timing.json") && JSON.parse(fs.readFileSync(at("voice/timing.json")));
  if (take && take.lines.map((l) => l.say).join("\n") !== says.join("\n")) throw new Error("script.txt changed since the voice was made. Run voice.py again, or delete voice/.");
  let T = 0.8;
  const lines = take ? take.lines : says.map((say) => { T += 0.5; const start = T, words = say.split(/\s+/).map((w) => { const s = T; T += 0.14 + w.length * 0.045; return { w, start: s }; }); return { say, start, end: T, words }; });
  // A step starts a little before its first word, so the hand has time to get there.
  let prev = 0;
  const L = lines.map((l) => { const base = Math.max(prev && prev + 0.06, l.start - 0.55); prev = l.end; return { say: l.say, base, words: l.words.map((x) => ({ w: x.w, start: +(x.start - base).toFixed(3) })) }; });
  L.forEach((l, i) => { l.room = L[i + 1] ? +(L[i + 1].base - l.base).toFixed(3) : 60; });
  // Upload each file once per board.
  const seen = has(".uploads.json") ? JSON.parse(fs.readFileSync(at(".uploads.json"))) : {};
  const upload = async (f) => { const bytes = fs.readFileSync(f), key = `${U} ${createHash("sha1").update(bytes).digest("hex")}`; seen[key] ??= (await call("media", bytes, true).catch((e) => { throw new Error(`${f}: ${e.message}`); })).file; return seen[key]; };
  const files = {};
  for (const f of has("media") ? fs.readdirSync(at("media")).filter((f) => f[0] !== ".") : []) files[f] = `/api/media/${await upload(at("media", f))}`;
  const voice = take && (await upload(at("voice/voice.webm")));
  fs.writeFileSync(at(".uploads.json"), JSON.stringify(seen));
  const code = `const LINES = ${JSON.stringify(L)}, FILES = ${JSON.stringify(files)};\n${fs.readFileSync(path.join(here, "prelude.js"), "utf8")}\n${fs.readFileSync(at("deck.js"), "utf8")}\nif (line !== LINES.length - 1) throw new Error(\`deck.js draws \${line + 1} of \${LINES.length} lines\`);`;
  const r = await call("agent/run", { code, note: `drew ${path.basename(path.resolve(dir))}` }), doc = await call("board");
  const steps = r.steps.map((s) => doc.steps.find((x) => x.id === s.id)), scenes = [...new Set(steps.map((s) => s.scene))], folder = doc.scenes.find((s) => s.id === scenes[0]).folder;
  if (steps.length !== L.length) throw new Error("Use beat() for every step; do not call step() yourself.");
  fs.writeFileSync(at(".built.json"), JSON.stringify({ scenes, steps: steps.map((s) => ({ id: s.id, scene: s.scene, dur: s.dur })) }));
  if (take) await call("take", { key: scenes.length > 1 ? (folder ?? scenes[0]) : scenes[0], take: { file: voice, dur: Math.round(take.dur * 1000), marks: steps.map((s, i) => ({ step: s.id, at: Math.round(L[i].base * 1000) })) } });
  if (take && scenes.length > 1 && !folder) console.log("WARNING: put the canvases in one folder, or the voice only covers the first.");
  console.log(`${steps.length} steps on ${scenes.length} canvases${take ? `, voice ${Math.round(take.dur)} s` : ", no voice"}. Watch: ${scenes.length > 1 ? "Play folder" : "Play"}`);
  for (const p of r.log ?? []) console.log(p);
  for (const p of r.problems) console.log("CHECK", p);
  steps.forEach((s, i) => s.dur / 1000 > L[i].room + 0.05 && console.log(`CHECK line ${i + 1} draws ${(s.dur / 1000 - L[i].room).toFixed(1)} s too long: ${L[i].say}`));
};
const look = async (dir, n, sec) => {
  const f = path.join(dir, ".built.json"), out = path.join(dir, "look");
  if (!fs.existsSync(f)) throw new Error(`Build ${dir} first.`);
  const { scenes, steps } = JSON.parse(fs.readFileSync(f)), one = steps[n - 1];
  if (n && !one) throw new Error(`There are ${steps.length} lines, not ${n}.`);
  fs.mkdirSync(out, { recursive: true });
  for (const [i, q] of (one ? [{ stepId: one.id, t: Math.min(1, (sec ?? 1e6) / (one.dur / 1000 || 1)) }] : scenes.map((canvas) => ({ canvas }))).entries()) {
    const png = path.join(out, `${one ? "line" : i + 1}.png`);
    fs.writeFileSync(png, Buffer.from((await call("agent/look", q)).png.replace(/^data:.*?,/, ""), "base64")); console.log(png);
  }
};
try {
  if (cmd === "build" && a) await build(a);
  else if (cmd === "look" && a) await look(a, b, c);
  else console.log(fs.readFileSync(import.meta.filename, "utf8").split("\n").slice(1, 5).join("\n"));
} catch (e) { console.error("ERROR", e.message); process.exitCode = 1; }
