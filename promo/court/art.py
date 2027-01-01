"""The characters as the third film shows them, cut out and nothing added: <out>/<id>-<face>.webp (bust, eight faces), <out>/q-<id>-<pose>.webp (small figures), <out>/<id>.webp (whole).
usage: python promo/court/art.py <folder with the downloads of web/scripts/build-companions.py> <folder made by promo/cast_art.py> <out>
The pictures are other people's work, CC BY-NC-SA 4.0: see web/public/companions/LICENSE.md. A film that shows them is under the same terms."""
import sys
from concurrent.futures import ProcessPoolExecutor
from importlib import import_module
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'web' / 'scripts'))
make = import_module('build-companions')
SMALL = 'idle happy surprised puffed pat bye fest_spring asking running proud listening'.split()
OWN = {'gemini': ['fest_lantern', 'dizzy', 'reading'], 'deepseek': ['feast', 'slack', 'sulk'], 'grok': ['factcheck', 'sass'], 'glm': ['pricetag', 'oops'], 'qwen': ['gift'], 'kimi': ['conduct'], 'gpt': ['annoyed', 'reading'], 'claude': ['reading']}


def faded(cut: Image.Image) -> Image.Image:
    """A bust runs out of its picture at the sides: there it fades instead of ending in a straight line."""
    alpha = np.asarray(cut.getchannel('A')).astype(np.float32)
    ramp = np.clip(np.arange(cut.width) / (cut.width * .15), 0, 1)
    ramp = ramp * ramp * (3 - 2 * ramp)
    for side, edge in ((ramp, alpha[:, :6]), (ramp[::-1], alpha[:, -6:])):
        touched = np.flatnonzero(edge.max(1) > 120)
        if len(touched):
            down = np.clip((np.arange(len(alpha)) - touched[0] + 300) / 300, 0, 1)[:, None]
            alpha *= 1 - down * (1 - side[None])
    cut.putalpha(Image.fromarray(alpha.round().astype(np.uint8)))
    return cut


def panels(sheet: Image.Image):
    """Where the eight pictures lie; the same search as in build-companions.py."""
    outside = (np.asarray(sheet) == (250, 250, 253)).all(2)

    def runs(line, least):
        edges = np.flatnonzero(np.diff(np.r_[0, line.astype(int), 0]))
        return [(int(a), int(b)) for a, b in zip(edges[::2], edges[1::2]) if b - a >= least]
    for left, right in runs(outside[int(outside.shape[0] * .3):int(outside.shape[0] * .8)].mean(0) < .5, 400):
        yield left, right, *max(runs(outside[:, left + 4:right - 4].mean(1) < .5, 400), key=lambda run: run[1] - run[0])


def busts(job) -> str:
    who, store, out = job
    sheet = Image.open(store / 'faces' / f'{who}.png').convert('RGB')
    for name, (left, right, top, bottom) in zip(make.FACES, panels(sheet)):
        cut = make.cut_out(sheet.crop((left + 1, top + 1, right - 1, bottom)), 249, 0 if who == 'gpt' else 60, 1.2, ((0, .3, 0, 1),), .42 if who == 'grok' else .27, .6 if who == 'gpt' else 1)
        down, wide = make.FACE_CUT.get(who, (1.12, 1))
        side = round(cut.width * (1 - wide) / 2)
        cut = cut.crop((side, 0, cut.width - side, min(cut.height, round(cut.width * down))))
        cut = cut.crop(cut.getchannel('A').point(lambda value: 255 if value > 20 else 0).getbbox())
        cut = cut.resize((round(cut.width * 1.5), round(cut.height * 1.5)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2.2, 60, 2))
        faded(cut).save(out / f'{who}-{name}.webp', 'WEBP', quality=92, method=4)
    return who


def rest(job) -> str:
    who, store, cast, out = job
    whole = Image.open(cast / f'{who}.webp').convert('RGBA')
    whole = whole.resize((round(whole.width * 1900 / whole.height), 1900), Image.LANCZOS)
    whole.save(out / f'{who}.webp', 'WEBP', quality=92, method=4)
    for pose in SMALL + OWN.get(who, []):
        filed = store / 'small' / who / f'{pose}{"-2" if pose in make.SECOND.get(who, ()) else ""}.webp'
        Image.open(filed).convert('RGBA').save(out / f'q-{who}-{pose}.webp', 'WEBP', quality=92, method=4)
    return who


if __name__ == '__main__':
    store, cast, out = map(Path, sys.argv[1:4])
    out.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(8) as pool:
        print(*pool.map(rest, [(who, store, cast, out) for who in make.WHO]), *pool.map(busts, [(who, store, out) for who in make.WHO]))
