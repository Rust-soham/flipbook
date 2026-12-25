/**
 * What agents are told about the drawing language in script.ts.
 * @module
 */
/** The description of the run_code tool. */
export const GUIDE = `Plain JavaScript; these are globals. Nothing changes on the board unless the whole script succeeds. Loops, functions and arrays are fine.
STRUCTURE
canvas(name, {folder, replace}) new diagram (folder is made if needed; a list is a folder in a folder: ["Course", "Chapter 1"]; replace:true redoes your canvas of that name). open(name) continue an existing one; open(name, n) edit its step n in place. step(sentence, {seconds}) next step: a copy of the last one, so only say what changes. The sentence is the caption.
DRAW (each returns an item)
box(text, opts) circle() diamond() text(text, opts) draw([[x,y]...], opts) freehand pen line (width 4). mark(item, "underline"|"circle"|"cross"|"box") hand-drawn emphasis.
opts: id, fill, color, size (s 16, m 20, l 28, xl 44 or number), w, h (default: fits the text), dashed, wrap (characters per line), opacity, tilt (degrees; also for text, pictures and embeds). Colours: yellow (what matters now) blue green pink violet grey panel muted red white pen (a red marker, best for notes over pictures), or hex. Leave color out for normal ink.
Ids come from the text ("KV cache" -> kv-cache), so later scripts can say get("kv-cache").
picture(url, {w: 480, h, tilt: -4}) a photo, screenshot or GIF (Tenor, Giphy or a file link), as large as fits in w and h. It is part of the drawing: draw, mark and write right over it. GIFs move while playing. Tell a story with them: a real photo, a red pen on it, a GIF as the punchline.
embed(url, {w: 480, h}) a video file link, or a live YouTube, Vimeo, Telegram, TikTok, X... player. It sits above drawn shapes, so never draw on top of it.
stamp("Simple Characters/Wizard", {h: 300}) a ready-made drawing from the public Excalidraw library: people, places, icons, logos. One name searches every pack, and a wrong name lists close ones. It moves, fades and is placed as one item: get("wizard"). Simple Characters has Confused, Thinking, Not Sure, Annoyed, Wave, Jump, Idea, Presenting, Explorer, Evil Dude, Superhero, Dragon, Fire, Map, Tower.
PLACE: at:[x,y] top-left, or right/left/below/above: item, with gap (60) and align ("start"|"center"|"end"). Anything unplaced goes under what is already there. Never compute coordinates you can express this way.
LAYOUT (items in, item out; nest freely; place options apply to the result)
row([...], {gap, align}) column([...]) grid([...], columns, {gap}) tree(["Root", "leaf", ["Branch", "leaf"]], {dir:"down"|"right"}) with lines; result.nodes by id. frame(items, {title, fill}) panel behind items. title(text) big heading above everything.
CONNECT: arrow(a, b, {label, dashed, color, over: 60 | under: 60 (route around), both}). line(a, b). Arrows follow when items move.
CHANGE (animates, because it differs from the step before)
move(item, {place options or dx, dy, bend: 80 (curve; negative goes the other way), seconds}) set(item, {text, fill, color, size, w, h, opacity}) remove(...items) highlight(...items) fades everything else; highlight() brings it back.
TIME: things happen one after another. together(() => {...}) at once. wait(seconds). at(seconds) what follows starts that long after the step began, to match a voice; step(sentence, {within: 3}) speeds the end up so that it is done in time.
POINTER: pointer() puts a hand on screen for the rest of this canvas: a pencil that writes the words and draws the lines, an arrow that drags pictures in. It does one thing at a time. point(item, "under"|"around", {seconds}) or point([[x,y]...]) points at something with a fading light, without leaving a mark. Use it whenever you talk about something that is already there.
CAMERA: focus(...items) zoom to them from this step on; focus() back to the whole canvas; focus({at: [x, y], w, h}) any area. One big board with a wandering camera often tells a story better than many small ones.
READ: get(id) items() canvases. An item has .x .y .w .h .id .text
EXAMPLE
canvas("KV cache", {folder: "Transformers"}); title("KV cache")
step("The prompt fills the cache."); const c = row(["The","cat"].map(t => box(t, {fill:"yellow"})), {gap: 16}); const m = box("Transformer", {fill:"violet", below: c}); arrow(c, m)
step("The model guesses the next token."); const g = box("sat", {right: m}); arrow(m, g)
step("It joins the cache."); together(() => { set(get("the"), {fill:"blue"}); set(get("cat"), {fill:"blue"}) }); move(g, {right: get("cat"), gap: 16, bend: 60}); focus(c, g)`;
