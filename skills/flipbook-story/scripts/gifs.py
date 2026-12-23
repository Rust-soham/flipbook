#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow"]
# ///
"""gifs.py find sheet.png "query" ...     contact sheet of candidates, with ids
gifs.py get media/ name=id/slug ...        download the ones you picked (under 7 MB)"""
import concurrent.futures as cf, io, os, re, sys, urllib.request
from PIL import Image, ImageDraw
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=25).read()
def find(q):
    page, out = get("https://tenor.com/search/" + re.sub(r"\W+", "-", q) + "-gifs").decode("utf8", "ignore"), {}
    for i, s in re.findall(r"https://media1?\.tenor\.com/(?:m/)?([\w-]{10,14})AAAA\w/([\w-]+)\.gif", page): out.setdefault(i, s)
    return list(out.items())[:6]
def thumb(x):
    try:
        im = Image.open(io.BytesIO(get(f"https://media.tenor.com/{x[0]}AAAAM/{x[1]}.gif"))); im.seek(getattr(im, "n_frames", 1) // 2); return im.convert("RGB").resize((230, 150))
    except Exception: return None
def fetch(a):
    name, x = a.split("=", 1); i, s = x.split("/")
    for size in "CdM":  # large, medium, small
        try: b = get(f"https://media.tenor.com/{i}AAAA{size}/{s}.gif")
        except Exception: continue
        if len(b) < 7e6 or size == "M":
            open(os.path.join(sys.argv[2], name + ".gif"), "wb").write(b); im = Image.open(io.BytesIO(b)); n = im.n_frames
            return f"{name}.gif {im.size[0]}x{im.size[1]} {n} frames {len(b) >> 10} KB" + ("  <- does not move, pick another" if n < 2 else "")
    return f"{name}: FAILED"
if len(sys.argv) < 4 or sys.argv[1] not in ("find", "get"): sys.exit(__doc__)
with cf.ThreadPoolExecutor(6) as pool:
    if sys.argv[1] == "get":
        os.makedirs(sys.argv[2], exist_ok=True); print(*pool.map(fetch, sys.argv[3:]), sep="\n")
    else:
        qs = sys.argv[3:]; sheet = Image.new("RGB", (1380, 175 * len(qs)), "#222"); d = ImageDraw.Draw(sheet)
        for r, (q, hits) in enumerate(zip(qs, pool.map(find, qs))):
            d.text((4, r * 175 + 4), q, fill="white"); print(q)
            for c, (x, im) in enumerate(zip(hits, map(thumb, hits))):
                print(f"  {c + 1}. {x[0]}/{x[1]}"); im and sheet.paste(im, (c * 230, r * 175 + 20))
        sheet.save(sys.argv[2])
