---
name: flipbook-story
description: Make an animated, voiced explainer on a Flipbook board (Excalidraw), where an on-screen hand draws diagrams and marks up pictures and GIFs in time with the narration. Use when the user wants a topic explained as a Flipbook story, animated whiteboard slides, a storyboard, or a hand-drawn explainer video.
---

# Flipbook story

You write two files: what is said (`script.txt`) and what is drawn (`deck.js`). The scripts here do the timing, voice and upload.
Each line of the script is one step on the board and one `beat()` in the deck. Flipbook animates the difference between steps.

## Start

```bash
S=~/.agents/skills/flipbook-story      # this folder; set it again in every new shell
curl -s -o /dev/null -w '%{http_code}\n' ${FLIPBOOK_URL:-http://localhost:3220}   # 200 = running, never restart it
cp -r $S/examples/short my-story       # a complete small story: read both files, then replace them
```

Not running or not installed: `git clone https://github.com/Rust-soham/excalidraw-flipbook && cd excalidraw-flipbook && npm install && npm start` (Node 22.18+). The Python scripts need [uv](https://docs.astral.sh/uv/).

**Read `src/server/guide.ts` in the Flipbook folder before drawing** ([online](https://raw.githubusercontent.com/Rust-soham/excalidraw-flipbook/main/src/server/guide.ts)). It is the whole drawing language, on one page. `scripts/prelude.js` adds `beat on pic ink ring swoop clear`.

## Make it

1. **Storyboard in words.** For each line, write what is said and the one thing that visibly happens. Fix the story here, where it is cheap.
2. **Pictures.** Put photos, screenshots and charts in `my-story/media/` (gif, png, jpg, webp, webm, mp4). For GIFs, open the sheet and choose by eye:
   ```bash
   uv run $S/scripts/gifs.py find sheet.png "falling chart" "shocked trader"
   uv run $S/scripts/gifs.py get my-story/media crash=ID/slug
   ```
3. **Voice** (optional). It runs on this computer; the first run downloads 210 MB. Then every word has a time:
   ```bash
   uv run $S/scripts/voice.py my-story
   ```
4. **Draw**, then fix every `CHECK` line it prints. Run it again after any change:
   ```bash
   node $S/scripts/flip.mjs build my-story
   ```
5. **Look** at every canvas (the board must be open in a browser), then play it through once:
   ```bash
   node $S/scripts/flip.mjs look my-story          # my-story/look/1.png, 2.png ... one sheet per canvas
   node $S/scripts/flip.mjs look my-story 3 1.5    # line 3, 1.5 s in (ignores the camera)
   ```

## Story

- Open with a concrete puzzle or picture, not a definition. Carry one example, with the same numbers, all the way through.
- Per canvas: situation, change, consequence. Introduce a person or term before it matters.
- Slides: one canvas per idea, all in one `folder`. Story: one big canvas with a wandering `focus()`.
- Make the diagram act the idea out: the coin moves, the tank drains, the line crosses the limit. Movement that carries no information is noise.
- Give every canvas its own picture. Reusing one motif everywhere gets dull.
- A GIF is a punchline: it comes last, with a pause after it. No jokes in sad scenes.

## Script

- One thought per line, in short spoken sentences. Lines are also the captions. `# Name` starts a new canvas.
- Numbers, money and years are read out correctly. For anything else, `{shown|spoken}`: `{AI|ay eye}`, `{Hyperliquid|hyper liquid}`.
- Read across word boundaries: "called them cells" is heard as "themselves".
- Without a voice, allow about 7 seconds per step.

## Drawing

- Start each canvas with `canvas(name, {folder, replace: true}); pointer();`, and set the camera in its first beat: `focus({at: [-45, -5], w: 1690, h: 798})`. Keep content inside 1600 x 740; the caption goes below.
- Body text 34-44, titles about 76. Two or three short lines at most.
- `on("word")` draws when that word is said. Draw the thing on its own word, and finish before the next line.
- Keep one id per thing for its whole life. Use `move` and `set`, not remove and redraw. Put simultaneous changes in `together()`.
- `point()` at what is already there; `ink`, `ring` and `swoop` (red pen) mark what matters. `pic("a.png", x, y, w).p(u, v)` gives a spot on the picture to aim at.
- `clear("title")` between ideas on the same canvas.

## Traps

- One thing gets one animation per line. Made and moved in the same line, it is simply there at the end. Make it a line earlier, or split the line.
- `set` with a new `w` or `h` grows around the centre. Add `move` if an edge must stay put.
- When a box's text changes, change its fill or size too. Older Flipbooks otherwise show the new words too early.
- `embed()` sits above all drawings, so never draw on it. `pic()` and `picture()` can be drawn on.
- Some GIFs do not move. `gifs.py get` warns you.
- `replace: true` redoes the canvas of that name. Use your own folder and canvas names; never touch the user's drawings.

## Before you say it is done

- Look at every canvas again after the **last** build: cropped, overlapping, invisible or missing things. Check the middle of the busiest lines too.
- Check names, dates and numbers against sources. Tell the user the sources, and which facts come from memory.
- Word times are good to about 0.1 s. You cannot hear the voice, so ask the user to listen for misread words.
- Film GIFs are for private viewing. Keep them out of anything published.
- Say plainly what you did not check.
