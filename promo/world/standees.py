"""Outlines for the acrylic stands of cast.py: the picture, a white rim around it, and a clear rim around that.
python promo/world/standees.py <folder made by promo/cast_art.py> <out>      writes <name>.png and standees.json
The pictures are fan art under CC BY-NC-SA 4.0: web/public/companions/LICENSE.md."""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
SMALL = {'deepseek': 'feast', 'claude': 'happy-2', 'gpt': 'proud', 'qwen': 'gift', 'kimi': 'conduct', 'glm': 'pricetag', 'gemini': 'happy', 'grok': 'factcheck'}
MORE = {'deepseek-puffed': 'deepseek-puffed', 'gpt-talks': 'gpt-idle', 'grok-talks': 'grok-sass', 'deepseek-talks': 'deepseek-proud'}      # for the talks on the phone
TALL, ROOM = 420, 46                                              # the outline is found on a small copy; ROOM is empty space around it

def grown(mask, r):
    """A mask made larger by r on all sides, with its corners rounded off."""
    for _ in range(r // 2): mask = mask.filter(ImageFilter.MaxFilter(5))
    return mask.filter(ImageFilter.GaussianBlur(5)).point(lambda v: 255 if v > 118 else 0)
def solid(mask):
    """No holes: what the outside cannot reach belongs to the figure."""
    flood = mask.copy(); ImageDraw.floodfill(flood, (0, 0), 128); return flood.point(lambda v: 0 if v == 128 else 255)
def trace(mask):
    """The outer edge of the largest piece, walked once around (Moore's neighbours)."""
    a = np.pad(np.asarray(mask) > 127, 1); best = []; seen = np.zeros_like(a); ring = [(0, -1), (-1, -1), (-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1)]
    for y, x in zip(*np.nonzero(a & ~np.roll(a, 1, 1))):
        if seen[y, x]: continue
        path, here, back = [(y, x)], (y, x), 0
        for _ in range(20000):
            for k in range(8):
                d = (back + 1 + k) % 8; n = (here[0] + ring[d][0], here[1] + ring[d][1])
                if a[n]: back = (d + 4) % 8; here = n; break
            else: break
            seen[here] = True
            if here == (y, x): break
            path.append(here)
        if len(path) > len(best): best = path
    p = np.array(best, float)[:, ::-1] - 1; n = max(60, len(p) // 5); s = np.linspace(0, len(p), n, endpoint=False)
    wide = np.r_[p[-6:], p, p[:6]]; smooth = np.stack([np.convolve(wide[:, i], np.ones(7) / 7, 'same')[6:-6] for i in (0, 1)], 1); return smooth[s.astype(int)]
found = {}
for who, pose in [*SMALL.items(), (None, None)]:
    for name, file in ((who, f'{who}.webp'), (who + '-small', f'{who}-{pose}.webp')) if who else [(name, file + '.webp') for name, file in MORE.items()]:
        art = Image.open(SRC / file).convert('RGBA'); art = art.crop(art.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()); art.save(OUT / f'{name}.png'); k = TALL / art.height
        small = art.resize((round(art.width * k), TALL), Image.LANCZOS); field = Image.new('L', (small.width + 2 * ROOM, TALL + 2 * ROOM)); field.paste(small.getchannel('A').point(lambda v: 255 if v > 60 else 0), (ROOM, ROOM)); field = solid(field)
        lines = {}
        for rim, r in (('white', 10), ('clear', 22)):
            shape = solid(grown(field, r))
            if rim == 'clear':                                      # a tongue below, which stands in the base
                d = ImageDraw.Draw(shape); foot = field.width / 2; d.rectangle((foot - small.width * .22, TALL + ROOM - 30, foot + small.width * .22, TALL + ROOM + 26), fill=255)
            p = trace(shape); lines[rim] = [[round((x - ROOM - small.width / 2) / TALL, 5), round((TALL + ROOM - y) / TALL, 5)] for x, y in p]
        found[name] = {'wide': small.width / TALL, **lines}; print(name, art.size, {k: len(v) for k, v in lines.items()})
(OUT / 'standees.json').write_text(json.dumps(found))
if len(sys.argv) > 3:                                               # a look at all of them
    sheet = Image.new('RGB', (len(found) * 230, 330), (70, 80, 100)); d = ImageDraw.Draw(sheet)
    for i, (name, f) in enumerate(found.items()):
        for rim, c in (('clear', (150, 190, 220)), ('white', (255, 255, 255))): d.polygon([(i * 230 + 115 + x * 270, 300 - y * 270) for x, y in f[rim]], fill=c)
        a = Image.open(OUT / f'{name}.png').resize((max(1, round(f['wide'] * 270)), 270)); sheet.paste(a, (round(i * 230 + 115 - f['wide'] * 135), 30), a)
    sheet.save(sys.argv[3])
