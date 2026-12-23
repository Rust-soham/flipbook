#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.10,<3.14"
# dependencies = ["kokoro-onnx==0.6.1", "onnxruntime", "numpy", "soundfile", "imageio-ffmpeg"]
# ///
"""voice.py DIR [voice]    DIR/script.txt -> DIR/voice/voice.webm + timing.json (every word with its second)
Runs on the CPU, about 5-10 s per line. Lines that did not change are reused. Models (210 MB) go to ~/.cache/flipbook-voice."""
import hashlib, itertools, json, os, re, subprocess, sys, urllib.request
import imageio_ffmpeg, numpy as np, onnxruntime as ort, soundfile as sf
if len(sys.argv) < 2: sys.exit(__doc__)
DIR, VOICE, RATE, SPEED = sys.argv[1], (sys.argv[2:] or ["am_michael"])[0], 24000, 0.97
GAP, SCENE, LEAD, TAIL = 0.5, 0.75, 0.8, 2.5  # seconds: between lines, extra at a new canvas, before, after
OUT, HOME = os.path.join(DIR, "voice"), os.path.expanduser("~/.cache/flipbook-voice")
KOKORO, W2V = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/", "https://huggingface.co/Xenova/wav2vec2-base-960h/resolve/main/"
def model(name, url):
    f = os.path.join(HOME, name)
    if not os.path.exists(f):
        print("downloading", name, flush=True); os.makedirs(HOME, exist_ok=True); urllib.request.urlretrieve(url, f + ".part"); os.replace(f + ".part", f)
    return f
def session(f):
    o = ort.SessionOptions(); o.intra_op_num_threads = 2; o.inter_op_num_threads = 1; o.enable_cpu_mem_arena = False
    return ort.InferenceSession(f, o, providers=["CPUExecutionProvider"])

# ---- what is said: numbers, money and years in words. {shown|spoken} in script.txt overrides it ----
ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()
def num(n):
    n = int(n)
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + (" " + ONES[n % 10] if n % 10 else "")
    for size, name in ((10**9, "billion"), (10**6, "million"), (1000, "thousand"), (100, "hundred")):
        if n >= size: return f"{num(n // size)} {name}" + (" " + num(n % size) if n % size else "")
def year(n): return "two thousand" + (" " + num(n % 100) if n % 100 else "") if 2000 <= n < 2010 else num(n // 100) + " " + ("hundred" if n % 100 == 0 else num(n % 100) if n % 100 > 9 else "oh " + num(n % 100))
BIG = r"(hundred|thousand|million|billion|trillion)"
def spoken(words):
    out = []
    for i, w in enumerate(words):
        before, after = words[i - 1] if i else "", words[i + 1] if i + 1 < len(words) else ""
        m, money = re.match(r"^(\$?)(\d+(?:,\d{3})*)(\.\d+)?(%?)(\W*)$", w), re.match(BIG + r"\b(.*)$", w)
        if m:
            n = m[2].replace(",", ""); whole = m[2] == n and len(n) == 4 and not m[1] and not m[3] and not m[4] and 1100 <= int(n) < 2100
            s = year(int(n)) if whole else num(n) + (" point " + " ".join(ONES[int(c)] for c in m[3][1:]) if m[3] else "")
            s += " percent" if m[4] else ""; s += " dollars" if m[1] and not re.match(BIG, after) else ""; out.append(s + m[5])
        elif money and before.startswith("$"): out.append(money[1] + " dollars" + money[2])
        elif re.match(r"^([^AEIOUYa-z\W\d]{2,5}|AI|UI|API|AGI|IPO|CEO|ETF|USA?|UK|EU)\W*$", w): out.append(" ".join(re.sub(r"\W", "", w)).replace("A ", "ay ") + re.sub(r"\w", "", w))
        else: out.append(w)
    return out
def parse(l):  # -> the words on screen, and the words said for each
    shown, said = [], []
    for part in re.findall(r"\{[^}]*\}\S*|\S+", l):
        m = re.match(r"\{([^|}]*)\|([^}]*)\}(\S*)$", part)
        if m:
            ws = m[1].split(); ws[-1] += m[3]; shown += ws; said += [m[2] + m[3]] + [""] * (len(ws) - 1)
        else: shown.append(part); said.append(None)
    auto = spoken(shown); return shown, [a if s is None else s for a, s in zip(auto, said)]

# ---- when each word is said: CTC forced alignment ----
def align(net, vocab, a, words):
    chunks = [re.sub(r" +", "|", re.sub("[^A-Z' ]", "", w.upper()).strip()) for w in words]; text = "|".join(c for c in chunks if c)
    x = np.interp(np.arange(0, len(a), RATE / 16000), np.arange(len(a)), a); x = ((x - x.mean()) / (x.std() + 1e-7))[None].astype("float32"); z = net.run(None, {"input_values": x})[0][0]
    heard = "".join({v: k for k, v in vocab.items()}[i] for i, _ in itertools.groupby(z.argmax(1)) if i > 3).replace("|", " ").strip()
    ids = np.zeros(2 * len(text) + 1, int); ids[1::2] = [vocab[c] for c in text]
    score = np.full(len(ids), -np.inf); score[0] = 0; jump = (ids != np.roll(ids, 2)) & (ids != 0); jump[:2] = False; back = []
    for f in z:
        c = np.stack([score, np.r_[-np.inf, score[:-1]], np.where(jump, np.roll(score, 2), -np.inf)]); back.append(c.argmax(0)); score = c.max(0) + f[ids]
    k = len(ids) - 2 + int(score[-2:].argmax()); way = []
    for b in back[::-1]: way.append(k); k -= b[k]
    way = np.array(way[::-1]); spans = []; i = 0
    for c in chunks:
        if not c: spans.append(list(spans[-1]) if spans else [0, 0]); continue
        hit = np.flatnonzero((way >= 2 * i + 1) & (way < 2 * (i + len(c)))); spans.append([max(0, 0.02 * hit[0] - 0.06), 0.02 * hit[-1] + 0.08]); i += len(c) + 1
    return spans, heard

os.makedirs(OUT, exist_ok=True); lines, fresh = [], False
for l in map(str.strip, open(os.path.join(DIR, "script.txt"), encoding="utf8")):
    if l.startswith("#"): fresh = True
    elif l:
        shown, said = parse(l); text = " ".join(filter(None, said))
        lines.append(dict(shown=shown, said=said, text=text, fresh=fresh, f=os.path.join(OUT, hashlib.md5(f"{VOICE} {SPEED} {text}".encode()).hexdigest()[:10]))); fresh = False
todo = [l for l in lines if not os.path.exists(l["f"] + ".wav")]
if todo:
    from kokoro_onnx import Kokoro
    tts = Kokoro.from_session(session(model("kokoro-v1.0.int8.onnx", KOKORO + "kokoro-v1.0.int8.onnx")), model("voices-v1.0.bin", KOKORO + "voices-v1.0.bin"))
    for n, l in enumerate(todo):
        a, _ = tts.create(l["text"], voice=VOICE, speed=SPEED, lang="en-us", trim=False); loud = np.flatnonzero(abs(a) > 0.004)
        a = a[max(0, loud[0] - 960) : loud[-1] + 1680]; a[:480] *= np.linspace(0, 1, 480); a[-720:] *= np.linspace(1, 0, 720)
        sf.write(l["f"] + ".part.wav", a * 0.092 / np.mean(a * a) ** 0.5, RATE, subtype="FLOAT"); os.replace(l["f"] + ".part.wav", l["f"] + ".wav"); print(f"said {n + 1}/{len(todo)}", flush=True)
    del tts
todo = [l for l in lines if not os.path.exists(l["f"] + ".json")]
if todo:
    net, vocab = session(model("wav2vec2.onnx", W2V + "onnx/model_quantized.onnx")), json.load(open(model("vocab.json", W2V + "vocab.json")))
    for l in todo:
        words, heard = align(net, vocab, sf.read(l["f"] + ".wav")[0], l["said"]); json.dump(dict(words=words, heard=heard), open(l["f"] + ".json", "w"))
track, t, timing = [np.zeros(int(LEAD * RATE))], int(LEAD * RATE), []
for l in lines:
    if l["fresh"] and timing: track.append(np.zeros(int(SCENE * RATE))); t += int(SCENE * RATE)
    a, k = sf.read(l["f"] + ".wav")[0], json.load(open(l["f"] + ".json")); s = t / RATE
    timing.append(dict(say=" ".join(l["shown"]), start=s, end=s + len(a) / RATE, words=[dict(w=w, start=round(s + x, 3), end=round(s + y, 3)) for w, (x, y) in zip(l["shown"], k["words"])]))
    print(f'{s:6.1f}  {l["text"]}\n   heard {k["heard"].lower()}'); track += [a, np.zeros(int(GAP * RATE))]; t += len(a) + int(GAP * RATE)
track.append(np.zeros(int(TAIL * RATE))); raw, out = os.path.join(OUT, "raw.wav"), os.path.join(OUT, "voice.webm"); sf.write(raw, np.concatenate(track), RATE, subtype="FLOAT")
def ff(*a): return subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-y", *a], check=True, stderr=subprocess.PIPE, text=True).stderr
def loudness(f): return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", ff("-i", f, "-af", "ebur128", "-f", "null", "-"))[-1])
gain = -16 - loudness(raw)
for _ in range(2):
    ff("-i", raw, "-af", f"aresample=48000,volume={gain}dB,alimiter=limit=0.765:attack=5:release=65:level=false:latency=true", "-c:a", "libopus", "-b:a", "96k", out); gain += -16 - loudness(out)
os.remove(raw); json.dump(dict(dur=sum(map(len, track)) / RATE, lines=timing), open(os.path.join(OUT, "timing.json"), "w"))
print(f"{out}: {sum(map(len, track)) / RATE:.0f} s, {loudness(out):.1f} LUFS")
